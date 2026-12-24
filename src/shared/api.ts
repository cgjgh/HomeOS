import type {
  AppInfo,
  AppSettings,
  IpcResult,
  SettingsLoadResult,
  SettingsUpdateResult,
  UpdateAppSettingsInput
} from './schemas'
import type {
  ServicesLoadResult,
  ServicesSaveInput,
  ServicesSaveResult,
  ServicesValidationResult
} from './servicesSchemas'
import type {
  TlsTrustHostInput,
  TrustedHostEntry,
  ViewBounds,
  ViewNavAction,
  ViewPoolStatus,
  ViewShowInput,
  ViewState
} from './viewsSchemas'
import type { ViewBlurEvent, ViewFocusEvent } from './keyboardSchemas'
import type {
  LockScreenPublicState,
  UnlockResult,
  UpdateLockSettingsInput
} from './lockSchemas'

export interface HomeOsApi {
  getAppInfo: () => Promise<IpcResult<AppInfo>>
  loadSettings: () => Promise<IpcResult<SettingsLoadResult>>
  updateSettings: (patch: UpdateAppSettingsInput) => Promise<IpcResult<SettingsUpdateResult>>
  resetSettings: () => Promise<IpcResult<AppSettings>>
  loadServices: () => Promise<IpcResult<ServicesLoadResult>>
  saveServices: (input: ServicesSaveInput) => Promise<IpcResult<ServicesSaveResult>>
  validateServicesYaml: (rawYaml: string) => Promise<IpcResult<ServicesValidationResult>>
  resetServices: () => Promise<IpcResult<ServicesSaveResult>>
  showView: (input: ViewShowInput) => Promise<IpcResult<ViewState>>
  hideViews: () => Promise<IpcResult<ViewPoolStatus>>
  setViewBounds: (bounds: ViewBounds) => Promise<IpcResult<void>>
  setViewOverlayHidden: (hidden: boolean) => Promise<IpcResult<ViewPoolStatus>>
  navigateView: (serviceId: string, action: ViewNavAction) => Promise<IpcResult<ViewState | null>>
  destroyView: (serviceId: string) => Promise<IpcResult<ViewPoolStatus>>
  getViewState: (serviceId: string) => Promise<IpcResult<ViewState | null>>
  getViewPoolStatus: () => Promise<IpcResult<ViewPoolStatus>>
  onViewStateChanged: (callback: (state: ViewState) => void) => () => void
  listTrustedHosts: () => Promise<IpcResult<TrustedHostEntry[]>>
  trustTlsHost: (input: TlsTrustHostInput) => Promise<IpcResult<TrustedHostEntry[]>>
  revokeTlsHost: (host: string) => Promise<IpcResult<TrustedHostEntry[]>>
  sendKeyToView: (serviceId: string, key: string) => Promise<IpcResult<boolean>>
  onViewInputFocus: (callback: (event: ViewFocusEvent) => void) => () => void
  onViewInputBlur: (callback: (event: ViewBlurEvent) => void) => () => void
  getLockState: () => Promise<IpcResult<LockScreenPublicState>>
  updateLockSettings: (input: UpdateLockSettingsInput) => Promise<IpcResult<LockScreenPublicState>>
  lockNow: () => Promise<IpcResult<LockScreenPublicState>>
  unlock: (password: string) => Promise<IpcResult<UnlockResult>>
  reportUserActivity: () => void
  onLockStateChanged: (callback: (state: LockScreenPublicState) => void) => () => void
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
