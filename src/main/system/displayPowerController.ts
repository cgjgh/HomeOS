import * as path from 'node:path'
import {
  DEFAULT_DISPLAY_POWER_CONFIG,
  DisplayPowerConfigSchema,
  isWithinNightSchedule,
  type DisplayPowerConfig,
  type DisplayPowerPublicState,
  type DisplayPowerStage,
  type NightScheduleAction,
  type UpdateDisplayPowerConfigInput
} from '@shared/displayPowerSchemas'
import { ConfigStore } from '../config/configStore'
import type { AutoBrightnessController } from './autoBrightnessController'
import type { SystemAdapter } from './types'

export interface DisplayPowerControllerOptions {
  userDataDir: string
  systemAdapter: Pick<SystemAdapter, 'getHardwareState' | 'setBrightness' | 'blankScreen' | 'wakeScreen'>
  autoBrightnessController?: Pick<AutoBrightnessController, 'isEnabled' | 'setPaused'>
  getSystemIdleTimeSeconds?: () => number
  useSystemIdleTime?: boolean
  now?: () => number
  pollIntervalMs?: number
  shouldBackup?: () => boolean
  onStateChanged?: (state: DisplayPowerPublicState) => void
  onLog?: (level: 'info' | 'warn', message: string) => void
}

const MANUAL_ACTIVITY_GRACE_MS = 1200

function nightActionToStage(action: NightScheduleAction): Exclude<DisplayPowerStage, 'active'> {
  if (action === 'dim') return 'dimmed'
  if (action === 'screensaver') return 'screensaver'
  return 'blanked'
}

function computeSoftwareDimOpacity(brightnessPercent: number): number {
  const clamped = Math.max(1, Math.min(80, brightnessPercent))
  const opacity = 0.75 - ((clamped - 1) / 79) * 0.6
  return Math.max(0.15, Math.min(0.75, Math.round(opacity * 100) / 100))
}

export class DisplayPowerController {
  private readonly store: ConfigStore<DisplayPowerConfig>
  private readonly systemAdapter: DisplayPowerControllerOptions['systemAdapter']
  private readonly autoBrightnessController?: DisplayPowerControllerOptions['autoBrightnessController']
  private readonly getSystemIdleTimeSeconds?: () => number
  private readonly useSystemIdleTime: boolean
  private readonly now: () => number
  private readonly pollIntervalMs: number
  private readonly shouldBackup: () => boolean
  private readonly onStateChanged?: (state: DisplayPowerPublicState) => void
  private readonly onLog?: (level: 'info' | 'warn', message: string) => void

  private config: DisplayPowerConfig = { ...DEFAULT_DISPLAY_POWER_CONFIG }
  private stage: DisplayPowerStage = 'active'
  private inNightSchedule = false
  private wasInNightSchedule = false
  private nightWakeOverride = false
  private manualStage: 'screensaver' | 'blanked' | null = null
  private manualStageStartedAt = 0
  private lastActivityAt: number
  private restoreBrightnessPercent: number | null = null
  private appliedDimPercent: number | null = null
  private softwareDimOpacity = 0
  private timer: ReturnType<typeof setInterval> | null = null
  private evaluating = false
  private pendingEval = false

  constructor(options: DisplayPowerControllerOptions) {
    this.store = new ConfigStore<DisplayPowerConfig>({
      filePath: path.join(options.userDataDir, 'config', 'display-power.json'),
      format: 'json',
      schema: DisplayPowerConfigSchema,
      defaults: DEFAULT_DISPLAY_POWER_CONFIG,
      maxBackups: 10
    })
    this.systemAdapter = options.systemAdapter
    this.autoBrightnessController = options.autoBrightnessController
    this.getSystemIdleTimeSeconds = options.getSystemIdleTimeSeconds
    this.useSystemIdleTime = options.useSystemIdleTime ?? false
    this.now = options.now ?? (() => Date.now())
    this.pollIntervalMs = options.pollIntervalMs ?? 1000
    this.shouldBackup = options.shouldBackup ?? (() => true)
    this.onStateChanged = options.onStateChanged
    this.onLog = options.onLog
    this.lastActivityAt = this.now()
  }

  public load(): DisplayPowerPublicState {
    const loaded = this.store.load()
    this.config = loaded.data
    const nowMs = this.now()
    this.lastActivityAt = nowMs
    this.inNightSchedule = this.computeInNightSchedule(nowMs)
    this.wasInNightSchedule = this.inNightSchedule
    this.startTimer()
    if (this.inNightSchedule) {
      void this.evaluate()
    }
    return this.getPublicState()
  }

  public getConfig(): DisplayPowerConfig {
    return { ...this.config }
  }

  public replaceConfig(config: DisplayPowerConfig): DisplayPowerPublicState {
    const saved = this.store.save(DisplayPowerConfigSchema.parse(config), {
      backup: this.shouldBackup()
    })
    this.config = saved
    const nowMs = this.now()
    this.inNightSchedule = this.computeInNightSchedule(nowMs)
    this.wasInNightSchedule = this.inNightSchedule
    this.nightWakeOverride = false
    this.manualStage = null
    void this.evaluate()
    return this.emitState()
  }

  public getPublicState(): DisplayPowerPublicState {
    return {
      ...this.config,
      stage: this.stage,
      inNightSchedule: this.inNightSchedule,
      nightWakeOverride: this.nightWakeOverride,
      softwareDimOpacity: this.softwareDimOpacity,
      restoreBrightnessPercent: this.restoreBrightnessPercent
    }
  }

  public async updateConfig(
    input: UpdateDisplayPowerConfigInput
  ): Promise<DisplayPowerPublicState> {
    const merged = DisplayPowerConfigSchema.parse({
      ...this.config,
      ...input
    })
    this.config = this.store.save(merged, { backup: this.shouldBackup() })
    const nowMs = this.now()
    const nextInNight = this.computeInNightSchedule(nowMs)
    this.inNightSchedule = nextInNight
    this.wasInNightSchedule = nextInNight

    if (!nextInNight) {
      this.nightWakeOverride = false
    }

    if (!this.config.enabled && !this.config.nightScheduleEnabled && this.manualStage === null) {
      if (this.stage !== 'active') {
        await this.transitionToActive(false)
      }
      return this.emitState()
    }

    await this.evaluate()
    return this.emitState()
  }

  public reportActivity(): void {
    const nowMs = this.now()
    if (
      this.manualStage !== null &&
      nowMs - this.manualStageStartedAt < MANUAL_ACTIVITY_GRACE_MS
    ) {
      return
    }
    this.lastActivityAt = nowMs
    if (this.stage === 'dimmed') {
      void this.wake()
    }
  }

  public notifyManualBrightnessSet(): void {
    this.restoreBrightnessPercent = null
    this.appliedDimPercent = null
    if (this.stage === 'dimmed') {
      this.stage = 'active'
      this.softwareDimOpacity = 0
      this.lastActivityAt = this.now()
      this.emitState()
    }
  }

  public markExternalBlank(): void {
    this.manualStage = 'blanked'
    this.manualStageStartedAt = this.now()
    this.autoBrightnessController?.setPaused(true)
    this.stage = 'blanked'
    this.softwareDimOpacity = 0
    this.emitState()
  }

  public async startScreensaver(): Promise<DisplayPowerPublicState> {
    const nowMs = this.now()
    this.manualStage = 'screensaver'
    this.manualStageStartedAt = nowMs
    const dimTarget = this.inNightSchedule
      ? this.config.nightBrightnessPercent
      : this.config.dimBrightnessPercent
    await this.transitionToStage('screensaver', dimTarget)
    return this.emitState()
  }

  public async blankNow(): Promise<DisplayPowerPublicState> {
    const nowMs = this.now()
    this.manualStage = 'blanked'
    this.manualStageStartedAt = nowMs
    await this.transitionToStage('blanked', this.config.nightBrightnessPercent)
    return this.emitState()
  }

  public async wake(): Promise<DisplayPowerPublicState> {
    const nowMs = this.now()
    this.manualStage = null
    this.lastActivityAt = nowMs
    const currentlyInNight = this.computeInNightSchedule(nowMs)
    this.inNightSchedule = currentlyInNight
    if (currentlyInNight) {
      this.nightWakeOverride = true
    }
    await this.transitionToActive(false)
    return this.emitState()
  }

  public async evaluate(): Promise<void> {
    if (this.evaluating) {
      this.pendingEval = true
      return
    }
    this.evaluating = true
    try {
      do {
        this.pendingEval = false
        await this.evaluateOnce()
      } while (this.pendingEval)
    } finally {
      this.evaluating = false
    }
  }

  public dispose(): void {
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  private startTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer)
    }
    this.timer = setInterval(() => {
      void this.evaluate()
    }, this.pollIntervalMs)
    this.timer.unref?.()
  }

  private computeInNightSchedule(nowMs: number): boolean {
    if (!this.config.nightScheduleEnabled) return false
    return isWithinNightSchedule(
      new Date(nowMs),
      this.config.nightStartTime,
      this.config.nightEndTime
    )
  }

  private getEffectiveIdleMs(nowMs: number): { idleMs: number; sysIdleMs: number | null } {
    const localIdleMs = Math.max(0, nowMs - this.lastActivityAt)
    if (!this.useSystemIdleTime || !this.getSystemIdleTimeSeconds) {
      return { idleMs: localIdleMs, sysIdleMs: null }
    }
    try {
      const sysSeconds = this.getSystemIdleTimeSeconds()
      if (Number.isFinite(sysSeconds) && sysSeconds >= 0) {
        const sysIdleMs = sysSeconds * 1000
        return { idleMs: Math.min(localIdleMs, sysIdleMs), sysIdleMs }
      }
    } catch {
      // Fall back to local idle tracking
    }
    return { idleMs: localIdleMs, sysIdleMs: null }
  }

  private getNightReapplyMs(): number {
    if (this.config.enabled) {
      const candidates = [
        this.config.dimAfterMs,
        this.config.screensaverAfterMs,
        this.config.blankAfterMs
      ].filter((value) => value > 0)
      if (candidates.length > 0) {
        return Math.min(...candidates)
      }
    }
    return 60_000
  }

  private async evaluateOnce(): Promise<void> {
    const nowMs = this.now()
    const inNight = this.computeInNightSchedule(nowMs)
    const nightChanged = inNight !== this.wasInNightSchedule
    this.inNightSchedule = inNight
    this.wasInNightSchedule = inNight

    if (nightChanged) {
      this.nightWakeOverride = false
      this.manualStage = null
      if (inNight) {
        const nightStage = nightActionToStage(this.config.nightAction)
        this.onLog?.('info', `[display-power] Entering night schedule -> ${nightStage}`)
        await this.transitionToStage(nightStage, this.config.nightBrightnessPercent)
        this.emitState()
        return
      }
      this.onLog?.('info', '[display-power] Exiting night schedule -> active')
      this.lastActivityAt = nowMs
      await this.transitionToActive(true)
      this.emitState()
      return
    }

    if (this.manualStage !== null) {
      return
    }

    const { idleMs, sysIdleMs } = this.getEffectiveIdleMs(nowMs)
    if (this.stage === 'dimmed' && sysIdleMs !== null && sysIdleMs < 2000 && !inNight) {
      this.lastActivityAt = nowMs
      await this.transitionToActive(false)
      this.emitState()
      return
    }

    let targetStage: DisplayPowerStage = 'active'
    let targetDimPercent = this.config.dimBrightnessPercent

    if (inNight) {
      if (this.nightWakeOverride) {
        if (idleMs >= this.getNightReapplyMs()) {
          this.nightWakeOverride = false
          targetStage = nightActionToStage(this.config.nightAction)
          targetDimPercent = this.config.nightBrightnessPercent
        } else {
          targetStage = 'active'
        }
      } else {
        targetStage = nightActionToStage(this.config.nightAction)
        targetDimPercent = this.config.nightBrightnessPercent
      }
    } else if (this.config.enabled) {
      if (this.config.blankAfterMs > 0 && idleMs >= this.config.blankAfterMs) {
        targetStage = 'blanked'
      } else if (
        this.config.screensaverAfterMs > 0 &&
        idleMs >= this.config.screensaverAfterMs
      ) {
        targetStage = 'screensaver'
      } else if (this.config.dimAfterMs > 0 && idleMs >= this.config.dimAfterMs) {
        targetStage = 'dimmed'
      }
    }

    const dimLevelChanged =
      targetStage === 'dimmed' &&
      this.stage === 'dimmed' &&
      this.appliedDimPercent !== targetDimPercent

    if (targetStage !== this.stage || dimLevelChanged) {
      if (targetStage === 'active') {
        await this.transitionToActive(false)
      } else {
        await this.transitionToStage(targetStage, targetDimPercent)
      }
      this.emitState()
    }
  }

  private async captureBrightnessIfNeeded(): Promise<boolean> {
    try {
      const hw = await this.systemAdapter.getHardwareState()
      if (hw.brightness.supported) {
        if (this.restoreBrightnessPercent === null && hw.brightness.percent !== null) {
          this.restoreBrightnessPercent = hw.brightness.percent
        }
        return true
      }
      return false
    } catch (error) {
      this.onLog?.(
        'warn',
        `[display-power] Failed reading hardware brightness: ${error instanceof Error ? error.message : String(error)}`
      )
      return false
    }
  }

  private async transitionToStage(
    targetStage: Exclude<DisplayPowerStage, 'active'>,
    dimPercent: number
  ): Promise<void> {
    const prevStage = this.stage
    const hwSupported = await this.captureBrightnessIfNeeded()
    this.autoBrightnessController?.setPaused(true)

    if (targetStage === 'dimmed') {
      if (prevStage === 'blanked') {
        await this.safeWakeScreen()
      }
      if (hwSupported) {
        await this.safeSetBrightness(dimPercent)
        this.softwareDimOpacity = 0
      } else {
        this.softwareDimOpacity = computeSoftwareDimOpacity(dimPercent)
      }
      this.appliedDimPercent = dimPercent
      this.stage = 'dimmed'
      return
    }

    if (targetStage === 'screensaver') {
      if (prevStage === 'blanked') {
        await this.safeWakeScreen()
      }
      if (hwSupported) {
        await this.safeSetBrightness(dimPercent)
      }
      this.appliedDimPercent = dimPercent
      this.softwareDimOpacity = 0
      this.stage = 'screensaver'
      return
    }

    // blanked
    this.appliedDimPercent = null
    this.softwareDimOpacity = 0
    this.stage = 'blanked'
    try {
      await this.systemAdapter.blankScreen()
    } catch (error) {
      this.onLog?.(
        'warn',
        `[display-power] Failed blanking screen: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  private async transitionToActive(forceWakeScreen: boolean): Promise<void> {
    const prevStage = this.stage
    const restorePercent = this.restoreBrightnessPercent
    this.stage = 'active'
    this.softwareDimOpacity = 0
    this.appliedDimPercent = null
    this.restoreBrightnessPercent = null

    if (prevStage === 'blanked' || forceWakeScreen) {
      await this.safeWakeScreen()
    }

    if (this.autoBrightnessController?.isEnabled()) {
      this.autoBrightnessController.setPaused(false)
    } else if (restorePercent !== null) {
      await this.safeSetBrightness(restorePercent)
    }
  }

  private async safeSetBrightness(percent: number): Promise<void> {
    try {
      await this.systemAdapter.setBrightness(percent)
    } catch (error) {
      this.onLog?.(
        'warn',
        `[display-power] Failed setting brightness: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  private async safeWakeScreen(): Promise<void> {
    try {
      await this.systemAdapter.wakeScreen()
    } catch (error) {
      this.onLog?.(
        'warn',
        `[display-power] Failed waking screen: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  private emitState(): DisplayPowerPublicState {
    const state = this.getPublicState()
    this.onStateChanged?.(state)
    return state
  }
}
