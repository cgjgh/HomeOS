import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS } from '@shared/channels'
import type { HomeOsApi } from '@shared/api'
import type { UpdateAppSettingsInput } from '@shared/schemas'
import type { ServicesSaveInput } from '@shared/servicesSchemas'
import type {
  TlsTrustHostInput,
  ViewBounds,
  ViewNavAction,
  ViewShowInput,
  ViewState
} from '@shared/viewsSchemas'
import type { ViewBlurEvent, ViewFocusEvent } from '@shared/keyboardSchemas'
import type { LockScreenPublicState, UpdateLockSettingsInput } from '@shared/lockSchemas'
import type {
  ApplyIpConfigInput,
  ConnectWifiInput,
  PowerAction
} from '@shared/systemSchemas'
import type { UpdaterState } from '@shared/updaterSchemas'
import type {
  UpdateWallpaperSlotInput,
  WallpaperPublicState,
  WallpaperTarget
} from '@shared/wallpaperSchemas'
import type {
  UpdateWeatherConfigInput,
  WeatherPublicState
} from '@shared/weatherSchemas'
import type {
  CreateRemoteTokenInput,
  RemoteAccessPublicState,
  RemoteDataChangedEvent,
  RemoteNavigateEvent,
  RemoteToastPayload,
  UpdateRemoteAccessConfigInput
} from '@shared/remoteSchemas'
import type { MqttPublicState, UpdateMqttConfigInput } from '@shared/mqttSchemas'
import type {
  DisplayPowerPublicState,
  UpdateDisplayPowerConfigInput
} from '@shared/displayPowerSchemas'

const homeOsApi: HomeOsApi = {
  getAppInfo: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_INFO),
  loadSettings: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_LOAD),
  updateSettings: (patch: UpdateAppSettingsInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, patch),
  resetSettings: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_RESET),
  loadServices: () => ipcRenderer.invoke(IPC_CHANNELS.SERVICES_LOAD),
  saveServices: (input: ServicesSaveInput) => ipcRenderer.invoke(IPC_CHANNELS.SERVICES_SAVE, input),
  validateServicesYaml: (rawYaml: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SERVICES_VALIDATE_YAML, { rawYaml }),
  resetServices: () => ipcRenderer.invoke(IPC_CHANNELS.SERVICES_RESET),
  importServicesFile: (filePath?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SERVICES_IMPORT_FILE, filePath ? { filePath } : undefined),
  checkServicesHealth: () => ipcRenderer.invoke(IPC_CHANNELS.SERVICES_CHECK_HEALTH),
  showView: (input: ViewShowInput) => ipcRenderer.invoke(IPC_CHANNELS.VIEWS_SHOW, input),
  hideViews: () => ipcRenderer.invoke(IPC_CHANNELS.VIEWS_HIDE),
  setViewBounds: (bounds: ViewBounds) => ipcRenderer.invoke(IPC_CHANNELS.VIEWS_SET_BOUNDS, bounds),
  setViewOverlayHidden: (hidden: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.VIEWS_SET_OVERLAY_HIDDEN, { hidden }),
  navigateView: (serviceId: string, action: ViewNavAction) =>
    ipcRenderer.invoke(IPC_CHANNELS.VIEWS_NAVIGATE_ACTION, { serviceId, action }),
  setViewZoom: (serviceId: string, zoomFactor: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.VIEWS_SET_ZOOM, { serviceId, zoomFactor }),
  clearViewSession: (serviceId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.VIEWS_CLEAR_SESSION, { serviceId }),
  destroyView: (serviceId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.VIEWS_DESTROY, { serviceId }),
  getViewState: (serviceId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.VIEWS_GET_STATE, { serviceId }),
  getViewPoolStatus: () => ipcRenderer.invoke(IPC_CHANNELS.VIEWS_GET_POOL_STATUS),
  onViewStateChanged: (callback: (state: ViewState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: ViewState): void => {
      callback(state)
    }
    ipcRenderer.on(IPC_CHANNELS.VIEWS_STATE_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.VIEWS_STATE_CHANGED, listener)
    }
  },
  listTrustedHosts: () => ipcRenderer.invoke(IPC_CHANNELS.TLS_LIST_TRUSTED),
  trustTlsHost: (input: TlsTrustHostInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.TLS_TRUST_HOST, input),
  revokeTlsHost: (host: string) => ipcRenderer.invoke(IPC_CHANNELS.TLS_REVOKE_HOST, { host }),
  sendKeyToView: (serviceId: string, key: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.KEYBOARD_SEND_KEY_TO_VIEW, { serviceId, key }),
  onViewInputFocus: (callback: (event: ViewFocusEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: ViewFocusEvent): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.KEYBOARD_VIEW_FOCUS, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.KEYBOARD_VIEW_FOCUS, listener)
    }
  },
  onViewInputBlur: (callback: (event: ViewBlurEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: ViewBlurEvent): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.KEYBOARD_VIEW_BLUR, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.KEYBOARD_VIEW_BLUR, listener)
    }
  },
  getLockState: () => ipcRenderer.invoke(IPC_CHANNELS.LOCK_GET_STATE),
  updateLockSettings: (input: UpdateLockSettingsInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.LOCK_UPDATE_SETTINGS, input),
  lockNow: () => ipcRenderer.invoke(IPC_CHANNELS.LOCK_LOCK_NOW),
  unlock: (password: string) => ipcRenderer.invoke(IPC_CHANNELS.LOCK_UNLOCK, { password }),
  verifyLockPassword: (password: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.LOCK_VERIFY_PASSWORD, { password }),
  lockAdmin: () => ipcRenderer.invoke(IPC_CHANNELS.LOCK_LOCK_ADMIN),
  reportUserActivity: () => ipcRenderer.send(IPC_CHANNELS.LOCK_REPORT_ACTIVITY),
  onLockStateChanged: (callback: (state: LockScreenPublicState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: LockScreenPublicState): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.LOCK_STATE_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.LOCK_STATE_CHANGED, listener)
    }
  },
  getSystemStats: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_GET_STATS),
  listNetworkInterfaces: () => ipcRenderer.invoke(IPC_CHANNELS.NETWORK_LIST_INTERFACES),
  scanWifi: (iface?: string) => ipcRenderer.invoke(IPC_CHANNELS.NETWORK_SCAN_WIFI, iface ? { iface } : undefined),
  connectWifi: (input: ConnectWifiInput) => ipcRenderer.invoke(IPC_CHANNELS.NETWORK_CONNECT_WIFI, input),
  disconnectWifi: (iface: string) => ipcRenderer.invoke(IPC_CHANNELS.NETWORK_DISCONNECT_WIFI, { iface }),
  applyIpConfig: (input: ApplyIpConfigInput) => ipcRenderer.invoke(IPC_CHANNELS.NETWORK_APPLY_IP_CONFIG, input),
  powerAction: (action: PowerAction) => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_POWER_ACTION, { action }),
  getHardwareState: () => ipcRenderer.invoke(IPC_CHANNELS.HARDWARE_GET_STATE),
  setBrightness: (percent: number) => ipcRenderer.invoke(IPC_CHANNELS.HARDWARE_SET_BRIGHTNESS, { percent }),
  blankScreen: () => ipcRenderer.invoke(IPC_CHANNELS.HARDWARE_BLANK_SCREEN),
  setVolume: (percent: number) => ipcRenderer.invoke(IPC_CHANNELS.HARDWARE_SET_VOLUME, { percent }),
  setMuted: (muted: boolean) => ipcRenderer.invoke(IPC_CHANNELS.HARDWARE_SET_MUTED, { muted }),
  getDisplayPowerState: () => ipcRenderer.invoke(IPC_CHANNELS.DISPLAY_POWER_GET_STATE),
  updateDisplayPowerConfig: (input: UpdateDisplayPowerConfigInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.DISPLAY_POWER_UPDATE_CONFIG, input),
  wakeDisplay: () => ipcRenderer.invoke(IPC_CHANNELS.DISPLAY_POWER_WAKE),
  startScreensaver: () => ipcRenderer.invoke(IPC_CHANNELS.DISPLAY_POWER_START_SCREENSAVER),
  onDisplayPowerStateChanged: (callback: (state: DisplayPowerPublicState) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: DisplayPowerPublicState
    ): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.DISPLAY_POWER_STATE_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.DISPLAY_POWER_STATE_CHANGED, listener)
    }
  },
  exportConfigBundle: (filePath?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_EXPORT_BUNDLE, filePath ? { filePath } : undefined),
  importConfigBundle: (filePath?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_IMPORT_BUNDLE, filePath ? { filePath } : undefined),
  getDiagnosticsReport: () => ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_GET_REPORT),
  exportDiagnostics: (filePath?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_EXPORT, filePath ? { filePath } : undefined),
  getUpdaterState: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_GET_STATE),
  checkForUpdates: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_CHECK),
  downloadUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_DOWNLOAD),
  installUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_INSTALL),
  onUpdaterStateChanged: (callback: (state: UpdaterState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: UpdaterState): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.UPDATER_STATE_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.UPDATER_STATE_CHANGED, listener)
    }
  },
  getWallpaperState: () => ipcRenderer.invoke(IPC_CHANNELS.WALLPAPER_GET_STATE),
  updateWallpaperSlot: (input: UpdateWallpaperSlotInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.WALLPAPER_UPDATE_SLOT, input),
  importWallpaperImage: (target?: WallpaperTarget, filePath?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.WALLPAPER_IMPORT_IMAGE, {
      ...(target ? { target } : {}),
      ...(filePath ? { filePath } : {})
    }),
  deleteWallpaperImage: (id: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.WALLPAPER_DELETE_IMAGE, { id }),
  refreshOnlineWallpaper: (target: WallpaperTarget) =>
    ipcRenderer.invoke(IPC_CHANNELS.WALLPAPER_REFRESH_ONLINE, { target }),
  onWallpaperStateChanged: (callback: (state: WallpaperPublicState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: WallpaperPublicState): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.WALLPAPER_STATE_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.WALLPAPER_STATE_CHANGED, listener)
    }
  },
  getWeatherState: () => ipcRenderer.invoke(IPC_CHANNELS.WEATHER_GET_STATE),
  updateWeatherConfig: (input: UpdateWeatherConfigInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.WEATHER_UPDATE_CONFIG, input),
  refreshWeather: () => ipcRenderer.invoke(IPC_CHANNELS.WEATHER_REFRESH),
  searchWeatherLocations: (query: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.WEATHER_SEARCH_LOCATIONS, { query }),
  detectWeatherLocation: () => ipcRenderer.invoke(IPC_CHANNELS.WEATHER_DETECT_LOCATION),
  onWeatherStateChanged: (callback: (state: WeatherPublicState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: WeatherPublicState): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.WEATHER_STATE_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.WEATHER_STATE_CHANGED, listener)
    }
  },
  getRemoteAccessState: () => ipcRenderer.invoke(IPC_CHANNELS.REMOTE_GET_STATE),
  updateRemoteAccessConfig: (input: UpdateRemoteAccessConfigInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.REMOTE_UPDATE_CONFIG, input),
  startRemotePairing: () => ipcRenderer.invoke(IPC_CHANNELS.REMOTE_START_PAIRING),
  cancelRemotePairing: () => ipcRenderer.invoke(IPC_CHANNELS.REMOTE_CANCEL_PAIRING),
  revokeRemoteSession: (id: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.REMOTE_REVOKE_SESSION, { id }),
  revokeAllRemoteSessions: () => ipcRenderer.invoke(IPC_CHANNELS.REMOTE_REVOKE_ALL_SESSIONS),
  createRemoteApiToken: (input: CreateRemoteTokenInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.REMOTE_CREATE_TOKEN, input),
  revokeRemoteApiToken: (id: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.REMOTE_REVOKE_TOKEN, { id }),
  onRemoteAccessStateChanged: (callback: (state: RemoteAccessPublicState) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: RemoteAccessPublicState
    ): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.REMOTE_STATE_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.REMOTE_STATE_CHANGED, listener)
    }
  },
  onRemoteNavigate: (callback: (event: RemoteNavigateEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: RemoteNavigateEvent): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.REMOTE_NAVIGATE, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.REMOTE_NAVIGATE, listener)
    }
  },
  onRemoteToast: (callback: (toast: RemoteToastPayload) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: RemoteToastPayload): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.REMOTE_TOAST, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.REMOTE_TOAST, listener)
    }
  },
  onRemoteDataChanged: (callback: (event: RemoteDataChangedEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: RemoteDataChangedEvent): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.REMOTE_DATA_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.REMOTE_DATA_CHANGED, listener)
    }
  },
  getMqttState: () => ipcRenderer.invoke(IPC_CHANNELS.MQTT_GET_STATE),
  updateMqttConfig: (input: UpdateMqttConfigInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.MQTT_UPDATE_CONFIG, input),
  publishMqttNow: () => ipcRenderer.invoke(IPC_CHANNELS.MQTT_PUBLISH_NOW),
  onMqttStateChanged: (callback: (state: MqttPublicState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: MqttPublicState): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.MQTT_STATE_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.MQTT_STATE_CHANGED, listener)
    }
  },
  reload: () => ipcRenderer.invoke(IPC_CHANNELS.APP_RELOAD),
  forceReload: () => ipcRenderer.invoke(IPC_CHANNELS.APP_FORCE_RELOAD),
  relaunch: () => ipcRenderer.invoke(IPC_CHANNELS.APP_RELAUNCH),
  quit: () => ipcRenderer.invoke(IPC_CHANNELS.APP_QUIT),
  toggleFullscreen: () => ipcRenderer.invoke(IPC_CHANNELS.APP_TOGGLE_FULLSCREEN),
  getFullscreen: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_FULLSCREEN),
  onFullscreenChanged: (callback: (isFullscreen: boolean) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, isFullscreen: boolean): void => {
      callback(isFullscreen)
    }
    ipcRenderer.on(IPC_CHANNELS.APP_FULLSCREEN_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.APP_FULLSCREEN_CHANGED, listener)
    }
  },
  minimizeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.APP_WINDOW_MINIMIZE),
  toggleMaximizeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.APP_WINDOW_TOGGLE_MAXIMIZE),
  getWindowMaximized: () => ipcRenderer.invoke(IPC_CHANNELS.APP_WINDOW_GET_MAXIMIZED),
  onWindowMaximizedChanged: (callback: (isMaximized: boolean) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, isMaximized: boolean): void => {
      callback(isMaximized)
    }
    ipcRenderer.on(IPC_CHANNELS.APP_WINDOW_MAXIMIZED_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.APP_WINDOW_MAXIMIZED_CHANGED, listener)
    }
  }
}

contextBridge.exposeInMainWorld('homeos', homeOsApi)
