import type {
  AppInfo,
  AppSettings,
  IpcResult,
  SettingsLoadResult,
  SettingsUpdateResult,
  UpdateAppSettingsInput
} from './schemas'

export interface HomeOsApi {
  getAppInfo: () => Promise<IpcResult<AppInfo>>
  loadSettings: () => Promise<IpcResult<SettingsLoadResult>>
  updateSettings: (patch: UpdateAppSettingsInput) => Promise<IpcResult<SettingsUpdateResult>>
  resetSettings: () => Promise<IpcResult<AppSettings>>
  reload: () => Promise<IpcResult<void>>
  forceReload: () => Promise<IpcResult<void>>
  relaunch: () => Promise<IpcResult<void>>
  quit: () => Promise<IpcResult<void>>
  toggleFullscreen: () => Promise<IpcResult<boolean>>
  getFullscreen: () => Promise<IpcResult<boolean>>
  onFullscreenChanged: (callback: (isFullscreen: boolean) => void) => () => void
}

declare global {
  interface Window {
    homeos?: HomeOsApi
  }
}
