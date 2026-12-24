import type { UpdaterState } from '@shared/updaterSchemas'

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
  checkForUpdates(): Promise<unknown>
  downloadUpdate(): Promise<unknown>
  quitAndInstall(): void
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
  backend?: UpdaterBackend
  onStateChanged?: (state: UpdaterState) => void
}

function normalizeReleaseNotes(
  notes: UpdaterUpdateInfo['releaseNotes']
): string | undefined {
  if (!notes) return undefined
  if (typeof notes === 'string') return notes
  return notes
    .map((entry) => entry.note ?? '')
    .filter(Boolean)
    .join('\n')
}

export class UpdaterController {
  private readonly isPackaged: boolean
  private readonly backend?: UpdaterBackend
  private readonly onStateChanged?: (state: UpdaterState) => void
  private state: UpdaterState

  constructor(options: UpdaterControllerOptions) {
    this.isPackaged = options.isPackaged
    this.backend = options.backend
    this.onStateChanged = options.onStateChanged

    this.state = {
      status: options.isPackaged && options.backend ? 'idle' : 'unsupported',
      currentVersion: options.currentVersion
    }

    if (this.isPackaged && this.backend) {
      this.backend.autoDownload = false
      this.backend.autoInstallOnAppQuit = true
      this.bindEvents(this.backend)
    }
  }

  public getState(): UpdaterState {
    return { ...this.state }
  }

  public async checkForUpdates(): Promise<UpdaterState> {
    if (!this.isPackaged || !this.backend) {
      return this.setState({
        status: 'unsupported',
        currentVersion: this.state.currentVersion,
        error: undefined
      })
    }

    this.setState({
      status: 'checking',
      currentVersion: this.state.currentVersion,
      error: undefined
    })

    try {
      await this.backend.checkForUpdates()
    } catch (error) {
      this.setState({
        status: 'error',
        currentVersion: this.state.currentVersion,
        error: error instanceof Error ? error.message : 'Failed to check for updates.'
      })
    }

    return this.getState()
  }

  public async downloadUpdate(): Promise<UpdaterState> {
    if (!this.isPackaged || !this.backend) {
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
      this.setState({
        status: 'error',
        currentVersion: this.state.currentVersion,
        error: error instanceof Error ? error.message : 'Failed to download update.'
      })
    }

    return this.getState()
  }

  public installUpdate(): void {
    if (!this.isPackaged || !this.backend) return
    if (this.state.status !== 'downloaded') return
    this.backend.quitAndInstall()
  }

  private bindEvents(backend: UpdaterBackend): void {
    backend.on('checking-for-update', () => {
      this.setState({
        status: 'checking',
        currentVersion: this.state.currentVersion,
        error: undefined
      })
    })

    backend.on('update-available', (info) => {
      this.setState({
        status: 'available',
        currentVersion: this.state.currentVersion,
        availableVersion: info.version,
        releaseNotes: normalizeReleaseNotes(info.releaseNotes)
      })
    })

    backend.on('update-not-available', () => {
      this.setState({
        status: 'not-available',
        currentVersion: this.state.currentVersion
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
      this.setState({
        status: 'downloaded',
        currentVersion: this.state.currentVersion,
        availableVersion: info.version,
        downloadPercent: 100,
        releaseNotes: normalizeReleaseNotes(info.releaseNotes)
      })
    })

    backend.on('error', (error) => {
      this.setState({
        status: 'error',
        currentVersion: this.state.currentVersion,
        error: error?.message || 'Update error.'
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
