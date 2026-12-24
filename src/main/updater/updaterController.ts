import type { UpdaterState } from '@shared/updaterSchemas'

export const DEFAULT_RELEASE_URL = 'https://github.com/cgjgh/HomeOS/releases/latest'

export interface UpdaterUpdateInfo {
  version: string
  releaseNotes?: string | Array<{ note?: string | null }> | null
}

export interface UpdaterProgressInfo {
  percent: number
}

export interface UpdaterBackend {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  allowPrerelease?: boolean
  requestHeaders?: Record<string, string>
  checkForUpdates(): Promise<unknown>
  downloadUpdate(): Promise<unknown>
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void
  on(event: 'checking-for-update', listener: () => void): void
  on(event: 'update-available', listener: (info: UpdaterUpdateInfo) => void): void
  on(event: 'update-not-available', listener: (info: UpdaterUpdateInfo) => void): void
  on(event: 'download-progress', listener: (progress: UpdaterProgressInfo) => void): void
  on(event: 'update-downloaded', listener: (info: UpdaterUpdateInfo) => void): void
  on(event: 'error', listener: (error: Error) => void): void
}

export interface UpdaterControllerOptions {
  currentVersion: string
  isPackaged: boolean
  platform?: NodeJS.Platform
  isAppImage?: boolean
  allowPrerelease?: boolean
  updateToken?: string
  releaseUrl?: string
  backend?: UpdaterBackend
  onStateChanged?: (state: UpdaterState) => void
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void
}

export function stripHtmlReleaseNotes(input: string): string {
  const withBreaks = input
    .replace(/<li\b[^>]*>/gi, '- ')
    .replace(/<(?:br\s*\/?|\/p|\/div|\/li|\/h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')

  const decoded = withBreaks
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16)
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : ''
    })
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10)
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : ''
    })
    .replace(/&amp;/gi, '&')

  return decoded
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function normalizeReleaseNotes(
  notes: UpdaterUpdateInfo['releaseNotes']
): string | undefined {
  if (!notes) return undefined
  const raw =
    typeof notes === 'string'
      ? notes
      : notes
          .map((entry) => entry.note ?? '')
          .filter(Boolean)
          .join('\n')
  const cleaned = stripHtmlReleaseNotes(raw)
  return cleaned || undefined
}

export class UpdaterController {
  private readonly isPackaged: boolean
  private readonly canAutoInstall: boolean
  private readonly releaseUrl: string
  private readonly backend?: UpdaterBackend
  private readonly onStateChanged?: (state: UpdaterState) => void
  private readonly onLog?: (level: 'info' | 'warn' | 'error', message: string) => void
  private state: UpdaterState
  private initialTimer: ReturnType<typeof setTimeout> | null = null
  private periodicTimer: ReturnType<typeof setInterval> | null = null

  constructor(options: UpdaterControllerOptions) {
    this.isPackaged = options.isPackaged
    this.backend = options.backend
    this.onStateChanged = options.onStateChanged
    this.onLog = options.onLog
    this.releaseUrl = options.releaseUrl ?? DEFAULT_RELEASE_URL

    const platform = options.platform ?? process.platform
    const isAppImage = options.isAppImage ?? Boolean(process.env.APPIMAGE)
    this.canAutoInstall =
      this.isPackaged && Boolean(this.backend) && (platform !== 'linux' || isAppImage)

    this.state = {
      status: options.isPackaged && options.backend ? 'idle' : 'unsupported',
      currentVersion: options.currentVersion,
      canAutoInstall: this.canAutoInstall,
      releaseUrl: this.releaseUrl
    }

    if (this.isPackaged && this.backend) {
      this.backend.autoDownload = false
      this.backend.autoInstallOnAppQuit = this.canAutoInstall
      if (options.allowPrerelease !== undefined) {
        this.backend.allowPrerelease = options.allowPrerelease
      }
      if (options.updateToken) {
        this.backend.requestHeaders = {
          ...(this.backend.requestHeaders ?? {}),
          Authorization: `token ${options.updateToken}`
        }
      }
      this.bindEvents(this.backend)
    }
  }

  public getState(): UpdaterState {
    return { ...this.state }
  }

  public setAllowPrerelease(allow: boolean): void {
    if (this.backend) {
      this.backend.allowPrerelease = allow
    }
  }

  public startPeriodicChecks(
    intervalMs: number = 4 * 60 * 60 * 1000,
    initialDelayMs: number = 15_000
  ): void {
    this.stopPeriodicChecks()
    if (!this.isPackaged || !this.backend) return

    this.initialTimer = setTimeout(() => {
      this.initialTimer = null
      void this.checkForUpdates()
    }, initialDelayMs)

    this.periodicTimer = setInterval(() => {
      void this.checkForUpdates()
    }, intervalMs)
  }

  public stopPeriodicChecks(): void {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer)
      this.initialTimer = null
    }
    if (this.periodicTimer) {
      clearInterval(this.periodicTimer)
      this.periodicTimer = null
    }
  }

  public dispose(): void {
    this.stopPeriodicChecks()
  }

  public async checkForUpdates(): Promise<UpdaterState> {
    if (!this.isPackaged || !this.backend) {
      return this.setState({
        status: 'unsupported',
        currentVersion: this.state.currentVersion,
        canAutoInstall: false,
        releaseUrl: this.releaseUrl,
        lastCheckedAt: this.state.lastCheckedAt,
        error: undefined
      })
    }

    this.setState({
      ...this.state,
      status: 'checking',
      error: undefined
    })

    try {
      await this.backend.checkForUpdates()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to check for updates.'
      this.onLog?.('warn', `Update check failed: ${message}`)
      this.setState({
        status: 'error',
        currentVersion: this.state.currentVersion,
        canAutoInstall: this.canAutoInstall,
        releaseUrl: this.releaseUrl,
        lastCheckedAt: Date.now(),
        error: message
      })
    }

    return this.getState()
  }

  public async downloadUpdate(): Promise<UpdaterState> {
    if (!this.isPackaged || !this.backend || !this.canAutoInstall) {
      return this.getState()
    }

    this.setState({
      ...this.state,
      status: 'downloading',
      downloadPercent: 0,
      error: undefined
    })

    try {
      await this.backend.downloadUpdate()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to download update.'
      this.onLog?.('error', `Update download failed: ${message}`)
      this.setState({
        status: 'error',
        currentVersion: this.state.currentVersion,
        canAutoInstall: this.canAutoInstall,
        releaseUrl: this.releaseUrl,
        lastCheckedAt: this.state.lastCheckedAt,
        error: message
      })
    }

    return this.getState()
  }

  public installUpdate(): void {
    if (!this.isPackaged || !this.backend || !this.canAutoInstall) return
    if (this.state.status !== 'downloaded') return
    this.onLog?.('info', `Installing downloaded update ${this.state.availableVersion ?? ''}`)
    this.backend.quitAndInstall(false, true)
  }

  private bindEvents(backend: UpdaterBackend): void {
    backend.on('checking-for-update', () => {
      this.setState({
        ...this.state,
        status: 'checking',
        error: undefined
      })
    })

    backend.on('update-available', (info) => {
      this.onLog?.('info', `Update available: v${info.version}`)
      this.setState({
        status: 'available',
        currentVersion: this.state.currentVersion,
        canAutoInstall: this.canAutoInstall,
        releaseUrl: this.releaseUrl,
        availableVersion: info.version,
        releaseNotes: normalizeReleaseNotes(info.releaseNotes),
        lastCheckedAt: Date.now()
      })
    })

    backend.on('update-not-available', () => {
      this.setState({
        status: 'not-available',
        currentVersion: this.state.currentVersion,
        canAutoInstall: this.canAutoInstall,
        releaseUrl: this.releaseUrl,
        lastCheckedAt: Date.now()
      })
    })

    backend.on('download-progress', (progress) => {
      const pct = Number.isFinite(progress.percent)
        ? Math.max(0, Math.min(100, Math.round(progress.percent)))
        : 0
      this.setState({
        ...this.state,
        status: 'downloading',
        downloadPercent: pct
      })
    })

    backend.on('update-downloaded', (info) => {
      this.onLog?.('info', `Update downloaded: v${info.version}`)
      this.setState({
        status: 'downloaded',
        currentVersion: this.state.currentVersion,
        canAutoInstall: this.canAutoInstall,
        releaseUrl: this.releaseUrl,
        availableVersion: info.version,
        downloadPercent: 100,
        releaseNotes: normalizeReleaseNotes(info.releaseNotes),
        lastCheckedAt: this.state.lastCheckedAt ?? Date.now()
      })
    })

    backend.on('error', (error) => {
      const message = error?.message || 'Update error.'
      this.onLog?.('warn', `Updater error: ${message}`)
      this.setState({
        status: 'error',
        currentVersion: this.state.currentVersion,
        canAutoInstall: this.canAutoInstall,
        releaseUrl: this.releaseUrl,
        lastCheckedAt: this.state.lastCheckedAt,
        error: message
      })
    })
  }

  private setState(next: UpdaterState): UpdaterState {
    this.state = next
    this.onStateChanged?.({ ...next })
    return this.getState()
  }
}

export function createElectronUpdaterBackend(): UpdaterBackend | undefined {
  try {
    // Load lazily only when packaged to avoid any dev/test side effects
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { autoUpdater } = require('electron-updater') as { autoUpdater: UpdaterBackend }
    return autoUpdater
  } catch {
    return undefined
  }
}
