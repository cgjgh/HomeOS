import { join } from 'node:path'
import {
  DEFAULT_LOCK_SCREEN_CONFIG,
  LockScreenConfigSchema,
  type LockScreenConfig,
  type LockScreenPublicState,
  type UnlockResult,
  type UpdateLockSettingsInput
} from '@shared/lockSchemas'
import { ConfigStore } from '../config/configStore'
import { IpcAppError } from '../ipc/ipcRouter'
import { hashPassword, verifyPassword } from './passwordHash'

const DEFAULT_BACKOFF_SCHEDULE_MS = [5_000, 15_000, 30_000] as const
const LOCKOUT_THRESHOLD = 3

export interface LockScreenControllerOptions {
  filePath: string
  maxBackups?: number
  now?: () => number
  getSystemIdleTimeSeconds?: () => number
  useSystemIdleTime?: boolean
  backoffScheduleMs?: readonly number[]
  shouldBackup?: () => boolean
  onStateChanged?: (state: LockScreenPublicState) => void
}

export class LockScreenController {
  private readonly store: ConfigStore<LockScreenConfig>
  private readonly now: () => number
  private readonly getSystemIdleTimeSeconds: () => number
  private readonly useSystemIdleTime: boolean
  private readonly backoffScheduleMs: readonly number[]
  private readonly shouldBackup: () => boolean
  private readonly onStateChanged?: (state: LockScreenPublicState) => void

  private config: LockScreenConfig = { ...DEFAULT_LOCK_SCREEN_CONFIG }
  private isLocked = false
  private failedAttempts = 0
  private lockoutUntil: number | null = null
  private lastActivityAt: number
  private idleInterval: ReturnType<typeof setInterval> | null = null

  constructor(options: LockScreenControllerOptions) {
    this.store = new ConfigStore<LockScreenConfig>({
      filePath: options.filePath,
      format: 'json',
      schema: LockScreenConfigSchema,
      defaults: DEFAULT_LOCK_SCREEN_CONFIG,
      maxBackups: options.maxBackups ?? 10
    })
    this.now = options.now ?? (() => Date.now())
    this.getSystemIdleTimeSeconds = options.getSystemIdleTimeSeconds ?? (() => 0)
    this.useSystemIdleTime = options.useSystemIdleTime ?? true
    this.backoffScheduleMs = options.backoffScheduleMs ?? DEFAULT_BACKOFF_SCHEDULE_MS
    this.shouldBackup = options.shouldBackup ?? (() => true)
    this.onStateChanged = options.onStateChanged
    this.lastActivityAt = this.now()
  }

  public load(): LockScreenPublicState {
    const loaded = this.store.load()
    this.config = loaded.data
    this.lastActivityAt = this.now()
    this.restartIdleMonitor()
    return this.getPublicState()
  }

  public getPublicState(): LockScreenPublicState {
    return {
      isEnabled: this.config.isEnabled,
      hasPassword: Boolean(this.config.passwordHash),
      isLocked: this.isLocked,
      timeoutMs: this.config.timeoutMs,
      lockOnSuspend: this.config.lockOnSuspend,
      protectAdminActions: this.config.protectAdminActions,
      pinPadMode: this.config.pinPadMode,
      failedAttempts: this.failedAttempts,
      lockoutUntil: this.lockoutUntil
    }
  }

  public updateSettings(input: UpdateLockSettingsInput): LockScreenPublicState {
    const hasExistingPassword = Boolean(this.config.passwordHash)
    const wantsPasswordChange = input.newPassword !== undefined
    const wantsClearPassword = input.clearPassword === true
    const wantsDisable = this.config.isEnabled && input.isEnabled === false
    const wantsDisableAdminProtect =
      this.config.protectAdminActions && input.protectAdminActions === false

    if (
      hasExistingPassword &&
      (wantsPasswordChange || wantsClearPassword || wantsDisable || wantsDisableAdminProtect)
    ) {
      if (!verifyPassword(input.currentPassword ?? '', this.config.passwordHash)) {
        throw new IpcAppError('AUTH_ERROR', 'Current password is incorrect.')
      }
    }

    let nextPasswordHash = this.config.passwordHash
    let nextIsEnabled = input.isEnabled ?? this.config.isEnabled
    let nextProtectAdminActions = input.protectAdminActions ?? this.config.protectAdminActions

    if (wantsClearPassword) {
      nextPasswordHash = null
      nextIsEnabled = false
      nextProtectAdminActions = false
      this.isLocked = false
      this.failedAttempts = 0
      this.lockoutUntil = null
    } else if (wantsPasswordChange && input.newPassword) {
      nextPasswordHash = hashPassword(input.newPassword)
      this.failedAttempts = 0
      this.lockoutUntil = null
    }

    if (nextIsEnabled && !nextPasswordHash) {
      throw new IpcAppError(
        'VALIDATION_ERROR',
        'A password is required to enable the lock screen.'
      )
    }

    if (nextProtectAdminActions && !nextPasswordHash) {
      throw new IpcAppError(
        'VALIDATION_ERROR',
        'A password is required to protect admin actions.'
      )
    }

    const nextConfig: LockScreenConfig = {
      isEnabled: nextIsEnabled,
      timeoutMs: input.timeoutMs ?? this.config.timeoutMs,
      lockOnSuspend: input.lockOnSuspend ?? this.config.lockOnSuspend,
      protectAdminActions: nextProtectAdminActions,
      pinPadMode: input.pinPadMode ?? this.config.pinPadMode,
      passwordHash: nextPasswordHash
    }

    this.config = this.store.save(nextConfig, { backup: this.shouldBackup() })
    this.lastActivityAt = this.now()
    this.restartIdleMonitor()
    return this.emitState()
  }

  public lockNow(): LockScreenPublicState {
    if (!this.config.passwordHash) {
      throw new IpcAppError('VALIDATION_ERROR', 'Set a lock screen password before locking.')
    }
    this.isLocked = true
    this.stopIdleMonitor()
    return this.emitState()
  }

  public unlock(password: string): UnlockResult {
    return this.checkPasswordWithBackoff(password, { unlockOnSuccess: true })
  }

  public verifyPassword(password: string): UnlockResult {
    return this.checkPasswordWithBackoff(password, { unlockOnSuccess: false })
  }

  private checkPasswordWithBackoff(
    password: string,
    options: { unlockOnSuccess: boolean }
  ): UnlockResult {
    const currentTime = this.now()

    if (this.lockoutUntil !== null && currentTime < this.lockoutUntil) {
      const retryAfterMs = this.lockoutUntil - currentTime
      return {
        unlocked: false,
        state: this.getPublicState(),
        error: `Too many failed attempts. Try again in ${Math.ceil(retryAfterMs / 1000)}s.`,
        retryAfterMs
      }
    }

    if (verifyPassword(password, this.config.passwordHash)) {
      if (options.unlockOnSuccess) {
        this.isLocked = false
      }
      this.failedAttempts = 0
      this.lockoutUntil = null
      this.lastActivityAt = currentTime
      if (options.unlockOnSuccess) {
        this.restartIdleMonitor()
      }
      return {
        unlocked: true,
        state: this.emitState()
      }
    }

    this.failedAttempts += 1
    let retryAfterMs: number | undefined

    if (this.failedAttempts >= LOCKOUT_THRESHOLD && this.backoffScheduleMs.length > 0) {
      const idx = Math.min(this.failedAttempts - LOCKOUT_THRESHOLD, this.backoffScheduleMs.length - 1)
      retryAfterMs = this.backoffScheduleMs[idx]
      this.lockoutUntil = currentTime + retryAfterMs
    } else {
      this.lockoutUntil = null
    }

    const state = this.emitState()
    return {
      unlocked: false,
      state,
      error: retryAfterMs
        ? `Too many failed attempts. Try again in ${Math.ceil(retryAfterMs / 1000)}s.`
        : 'Incorrect password. Please try again.',
      retryAfterMs
    }
  }

  public reportActivity(): void {
    this.lastActivityAt = this.now()
  }

  public handleSystemSuspend(): void {
    if (this.config.isEnabled && this.config.passwordHash && this.config.lockOnSuspend && !this.isLocked) {
      this.isLocked = true
      this.stopIdleMonitor()
      this.emitState()
    }
  }

  public checkIdle(): boolean {
    if (!this.config.isEnabled || !this.config.passwordHash || this.isLocked) {
      return false
    }

    const appIdleMs = Math.max(0, this.now() - this.lastActivityAt)
    const effectiveIdleMs = this.useSystemIdleTime
      ? Math.min(appIdleMs, Math.max(0, this.getSystemIdleTimeSeconds() * 1000))
      : appIdleMs

    if (effectiveIdleMs >= this.config.timeoutMs) {
      this.isLocked = true
      this.stopIdleMonitor()
      this.emitState()
      return true
    }

    return false
  }

  public restartIdleMonitor(): void {
    this.stopIdleMonitor()
    if (!this.config.isEnabled || !this.config.passwordHash || this.isLocked) {
      return
    }
    const pollMs = Math.min(1000, Math.max(200, Math.floor(this.config.timeoutMs / 4)))
    this.idleInterval = setInterval(() => {
      this.checkIdle()
    }, pollMs)
  }

  public stopIdleMonitor(): void {
    if (this.idleInterval) {
      clearInterval(this.idleInterval)
      this.idleInterval = null
    }
  }

  public dispose(): void {
    this.stopIdleMonitor()
  }

  private emitState(): LockScreenPublicState {
    const state = this.getPublicState()
    this.onStateChanged?.(state)
    return state
  }
}

export function createLockScreenController(
  userDataDir: string,
  options: Omit<LockScreenControllerOptions, 'filePath'> = {}
): LockScreenController {
  return new LockScreenController({
    ...options,
    filePath: join(userDataDir, 'config', 'lock-screen.json')
  })
}
