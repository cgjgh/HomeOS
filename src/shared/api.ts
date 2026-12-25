import type {
  AppInfo,
  AppSettings,
  IpcResult,
  SettingsLoadResult,
  SettingsUpdateResult,
  UpdateAppSettingsInput
} from './schemas'
import type {
  ServiceHealthMap,
  ServicesImportFileResult,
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
import type {
  ApplyIpConfigInput,
  BlankScreenResult,
  ConnectWifiInput,
  HardwareControlsState,
  NetworkInterfaceInfo,
  PowerAction,
  PowerActionResult,
  SystemStats,
  WifiNetworkInfo
} from './systemSchemas'
import type { UpdaterState } from './updaterSchemas'
import type {
  ConfigBundleExportResult,
  ConfigBundleImportResult,
  DiagnosticsExportResult,
  DiagnosticsReport
} from './diagnosticsSchemas'
import type {
  ImportWallpaperImageResult,
  UpdateWallpaperSlotInput,
  WallpaperPublicState,
  WallpaperTarget
} from './wallpaperSchemas'
import type {
  UpdateWeatherConfigInput,
  WeatherLocation,
  WeatherPublicState
} from './weatherSchemas'
import type {
  CreatedRemoteApiTokenResult,
  CreateRemoteTokenInput,
  RemoteAccessPublicState,
  RemoteDataChangedEvent,
  RemoteNavigateEvent,
  RemoteToastPayload,
  UpdateRemoteAccessConfigInput
} from './remoteSchemas'
import type { MqttPublicState, UpdateMqttConfigInput } from './mqttSchemas'
import type {
  DisplayPowerPublicState,
  UpdateDisplayPowerConfigInput
} from './displayPowerSchemas'

export interface HomeOsApi {
  getAppInfo: () => Promise<IpcResult<AppInfo>>
  loadSettings: () => Promise<IpcResult<SettingsLoadResult>>
  updateSettings: (patch: UpdateAppSettingsInput) => Promise<IpcResult<SettingsUpdateResult>>
  resetSettings: () => Promise<IpcResult<AppSettings>>
  loadServices: () => Promise<IpcResult<ServicesLoadResult>>
  saveServices: (input: ServicesSaveInput) => Promise<IpcResult<ServicesSaveResult>>
  validateServicesYaml: (rawYaml: string) => Promise<IpcResult<ServicesValidationResult>>
  resetServices: () => Promise<IpcResult<ServicesSaveResult>>
  importServicesFile: (filePath?: string) => Promise<IpcResult<ServicesImportFileResult>>
  checkServicesHealth: () => Promise<IpcResult<ServiceHealthMap>>
  showView: (input: ViewShowInput) => Promise<IpcResult<ViewState>>
  hideViews: () => Promise<IpcResult<ViewPoolStatus>>
  setViewBounds: (bounds: ViewBounds) => Promise<IpcResult<void>>
  setViewOverlayHidden: (hidden: boolean) => Promise<IpcResult<ViewPoolStatus>>
  navigateView: (serviceId: string, action: ViewNavAction) => Promise<IpcResult<ViewState | null>>
  setViewZoom: (serviceId: string, zoomFactor: number) => Promise<IpcResult<ViewState | null>>
  clearViewSession: (serviceId: string) => Promise<IpcResult<ViewState | null>>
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
  verifyLockPassword: (password: string) => Promise<IpcResult<UnlockResult>>
  lockAdmin: () => Promise<IpcResult<LockScreenPublicState>>
  reportUserActivity: () => void
  onLockStateChanged: (callback: (state: LockScreenPublicState) => void) => () => void
  getSystemStats: () => Promise<IpcResult<SystemStats>>
  listNetworkInterfaces: () => Promise<IpcResult<NetworkInterfaceInfo[]>>
  scanWifi: (iface?: string) => Promise<IpcResult<WifiNetworkInfo[]>>
  connectWifi: (input: ConnectWifiInput) => Promise<IpcResult<void>>
  disconnectWifi: (iface: string) => Promise<IpcResult<void>>
  applyIpConfig: (input: ApplyIpConfigInput) => Promise<IpcResult<void>>
  powerAction: (action: PowerAction) => Promise<IpcResult<PowerActionResult>>
  getHardwareState: () => Promise<IpcResult<HardwareControlsState>>
  setBrightness: (percent: number) => Promise<IpcResult<HardwareControlsState>>
  blankScreen: () => Promise<IpcResult<BlankScreenResult>>
  setVolume: (percent: number) => Promise<IpcResult<HardwareControlsState>>
  setMuted: (muted: boolean) => Promise<IpcResult<HardwareControlsState>>
  getDisplayPowerState: () => Promise<IpcResult<DisplayPowerPublicState>>
  updateDisplayPowerConfig: (
    input: UpdateDisplayPowerConfigInput
  ) => Promise<IpcResult<DisplayPowerPublicState>>
  wakeDisplay: () => Promise<IpcResult<DisplayPowerPublicState>>
  startScreensaver: () => Promise<IpcResult<DisplayPowerPublicState>>
  onDisplayPowerStateChanged: (callback: (state: DisplayPowerPublicState) => void) => () => void
  exportConfigBundle: (filePath?: string) => Promise<IpcResult<ConfigBundleExportResult>>
  importConfigBundle: (filePath?: string) => Promise<IpcResult<ConfigBundleImportResult>>
  getDiagnosticsReport: () => Promise<IpcResult<DiagnosticsReport>>
  exportDiagnostics: (filePath?: string) => Promise<IpcResult<DiagnosticsExportResult>>
  getUpdaterState: () => Promise<IpcResult<UpdaterState>>
  checkForUpdates: () => Promise<IpcResult<UpdaterState>>
  downloadUpdate: () => Promise<IpcResult<UpdaterState>>
  installUpdate: () => Promise<IpcResult<void>>
  onUpdaterStateChanged: (callback: (state: UpdaterState) => void) => () => void
  getWallpaperState: () => Promise<IpcResult<WallpaperPublicState>>
  updateWallpaperSlot: (input: UpdateWallpaperSlotInput) => Promise<IpcResult<WallpaperPublicState>>
  importWallpaperImage: (
    target?: WallpaperTarget,
    filePath?: string
  ) => Promise<IpcResult<ImportWallpaperImageResult>>
  deleteWallpaperImage: (id: string) => Promise<IpcResult<WallpaperPublicState>>
  refreshOnlineWallpaper: (target: WallpaperTarget) => Promise<IpcResult<WallpaperPublicState>>
  onWallpaperStateChanged: (callback: (state: WallpaperPublicState) => void) => () => void
  getWeatherState: () => Promise<IpcResult<WeatherPublicState>>
  updateWeatherConfig: (input: UpdateWeatherConfigInput) => Promise<IpcResult<WeatherPublicState>>
  refreshWeather: () => Promise<IpcResult<WeatherPublicState>>
  searchWeatherLocations: (query: string) => Promise<IpcResult<WeatherLocation[]>>
  detectWeatherLocation: () => Promise<IpcResult<WeatherLocation>>
  onWeatherStateChanged: (callback: (state: WeatherPublicState) => void) => () => void
  getRemoteAccessState: () => Promise<IpcResult<RemoteAccessPublicState>>
  updateRemoteAccessConfig: (
    input: UpdateRemoteAccessConfigInput
  ) => Promise<IpcResult<RemoteAccessPublicState>>
  startRemotePairing: () => Promise<IpcResult<RemoteAccessPublicState>>
  cancelRemotePairing: () => Promise<IpcResult<RemoteAccessPublicState>>
  revokeRemoteSession: (id: string) => Promise<IpcResult<RemoteAccessPublicState>>
  revokeAllRemoteSessions: () => Promise<IpcResult<RemoteAccessPublicState>>
  createRemoteApiToken: (
    input: CreateRemoteTokenInput
  ) => Promise<IpcResult<CreatedRemoteApiTokenResult>>
  revokeRemoteApiToken: (id: string) => Promise<IpcResult<RemoteAccessPublicState>>
  onRemoteAccessStateChanged: (callback: (state: RemoteAccessPublicState) => void) => () => void
  onRemoteNavigate: (callback: (event: RemoteNavigateEvent) => void) => () => void
  onRemoteToast: (callback: (toast: RemoteToastPayload) => void) => () => void
  onRemoteDataChanged: (callback: (event: RemoteDataChangedEvent) => void) => () => void
  getMqttState: () => Promise<IpcResult<MqttPublicState>>
  updateMqttConfig: (input: UpdateMqttConfigInput) => Promise<IpcResult<MqttPublicState>>
  publishMqttNow: () => Promise<IpcResult<MqttPublicState>>
  onMqttStateChanged: (callback: (state: MqttPublicState) => void) => () => void
  reload: () => Promise<IpcResult<void>>
  forceReload: () => Promise<IpcResult<void>>
  relaunch: () => Promise<IpcResult<void>>
  quit: () => Promise<IpcResult<void>>
  toggleFullscreen: () => Promise<IpcResult<boolean>>
  getFullscreen: () => Promise<IpcResult<boolean>>
  onFullscreenChanged: (callback: (isFullscreen: boolean) => void) => () => void
  minimizeWindow: () => Promise<IpcResult<void>>
  toggleMaximizeWindow: () => Promise<IpcResult<boolean>>
  getWindowMaximized: () => Promise<IpcResult<boolean>>
  onWindowMaximizedChanged: (callback: (isMaximized: boolean) => void) => () => void
}

declare global {
  interface Window {
    homeos?: HomeOsApi
  }
}
