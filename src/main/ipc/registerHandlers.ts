import type { App, BrowserWindow, IpcMain } from 'electron'
import { IPC_CHANNELS } from '@shared/channels'
import {
  UpdateAppSettingsInputSchema,
  type AppInfo,
  type AppSettings,
  type SettingsLoadResult,
  type SettingsUpdateResult
} from '@shared/schemas'
import {
  computeServicesStats,
  ServicesSaveInputSchema,
  ServicesValidateYamlInputSchema,
  type ServicesConfig,
  type ServicesLoadResult,
  type ServicesSaveInput,
  type ServicesSaveResult,
  type ServicesValidationResult
} from '@shared/servicesSchemas'
import {
  TlsRevokeHostInputSchema,
  TlsTrustHostInputSchema,
  ViewNavigateInputSchema,
  ViewOverlayInputSchema,
  ViewServiceIdInputSchema,
  ViewSetBoundsInputSchema,
  ViewShowInputSchema,
  type TlsRevokeHostInput,
  type TlsTrustHostInput,
  type TrustedHostEntry,
  type ViewBounds,
  type ViewNavigateInput,
  type ViewPoolStatus,
  type ViewShowInput,
  type ViewState
} from '@shared/viewsSchemas'
import {
  SendKeyToViewInputSchema,
  type SendKeyToViewInput
} from '@shared/keyboardSchemas'
import {
  UnlockInputSchema,
  UpdateLockSettingsInputSchema,
  type LockScreenPublicState,
  type UnlockInput,
  type UnlockResult,
  type UpdateLockSettingsInput
} from '@shared/lockSchemas'
import {
  ApplyIpConfigInputSchema,
  ConnectWifiInputSchema,
  DisconnectWifiInputSchema,
  PowerActionInputSchema,
  ScanWifiInputSchema,
  type ApplyIpConfigInput,
  type ConnectWifiInput,
  type NetworkInterfaceInfo,
  type PowerActionInput,
  type PowerActionResult,
  type ScanWifiInput,
  type SystemStats,
  type WifiNetworkInfo
} from '@shared/systemSchemas'
import type { UpdaterState } from '@shared/updaterSchemas'
import type { ConfigStore } from '../config/configStore'
import type { LockScreenController } from '../security/lockScreenController'
import type { TlsTrustStore } from '../security/tlsTrustStore'
import { serializeServicesYaml, validateServicesYaml } from '../services/servicesValidator'
import type { SystemAdapter } from '../system/types'
import type { UpdaterController } from '../updater/updaterController'
import type { ViewManager } from '../views/viewManager'
import type { WindowEffectsController } from '../window/windowEffects'
import { computeRestartRequirements, IpcAppError, registerIpcHandler } from './ipcRouter'

export interface RegisterHandlersDeps {
  app: App
  ipcMain: IpcMain
  settingsStore: ConfigStore<AppSettings>
  servicesStore: ConfigStore<ServicesConfig>
  tlsTrustStore: TlsTrustStore
  lockScreenController: LockScreenController
  systemAdapter: SystemAdapter
  updaterController: UpdaterController
  viewManager: ViewManager
  effects: WindowEffectsController
  getMainWindow: () => BrowserWindow | null
  getBootSettings: () => AppSettings
  getInitialLoadRecovery: () => { recovered: boolean; error?: string }
  getCurrentSettings: () => AppSettings
  setCurrentSettings: (settings: AppSettings) => void
}

export function registerIpcHandlers(deps: RegisterHandlersDeps): void {
  const {
    app,
    ipcMain,
    settingsStore,
    servicesStore,
    tlsTrustStore,
    lockScreenController,
    systemAdapter,
    updaterController,
    viewManager,
    effects,
    getMainWindow,
    getBootSettings,
    getInitialLoadRecovery,
    getCurrentSettings,
    setCurrentSettings
  } = deps

  registerIpcHandler<void, AppInfo>(ipcMain, IPC_CHANNELS.APP_GET_INFO, null, () => {
    const win = getMainWindow()
    return {
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      isElectron: true,
      userDataPath: app.getPath('userData'),
      isKiosk: win ? win.isKiosk() : false
    }
  })

  registerIpcHandler<void, SettingsLoadResult>(ipcMain, IPC_CHANNELS.SETTINGS_LOAD, null, () => {
    const recovery = getInitialLoadRecovery()
    const loaded = settingsStore.load()
    setCurrentSettings(loaded.data)
    return {
      settings: loaded.data,
      recovered: recovery.recovered || loaded.recovered,
      recoveryMessage: recovery.error ?? loaded.error
    }
  })

  registerIpcHandler<typeof UpdateAppSettingsInputSchema._output, SettingsUpdateResult>(
    ipcMain,
    IPC_CHANNELS.SETTINGS_UPDATE,
    UpdateAppSettingsInputSchema,
    async (patch) => {
      const current = getCurrentSettings()
      const merged: AppSettings = { ...current, ...patch }
      const saved = settingsStore.save(merged, { backup: current.backupOnSave })
      setCurrentSettings(saved)

      if (saved.maxWarmViews !== current.maxWarmViews) {
        viewManager.setMaxWarmViews(saved.maxWarmViews)
      }

      const win = getMainWindow()
      if (win && !win.isDestroyed()) {
        await effects.applyAll(win.webContents, saved)
      }

      const { requiresRestart, restartReasons } = computeRestartRequirements(getBootSettings(), saved)
      return {
        settings: saved,
        requiresRestart,
        restartReasons
      }
    }
  )

  registerIpcHandler<void, AppSettings>(ipcMain, IPC_CHANNELS.SETTINGS_RESET, null, async () => {
    const current = getCurrentSettings()
    const defaults = settingsStore.reset({ backup: current.backupOnSave })
    setCurrentSettings(defaults)
    viewManager.setMaxWarmViews(defaults.maxWarmViews)

    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      await effects.applyAll(win.webContents, defaults)
    }

    return defaults
  })

  // --- Services Catalog ---
  registerIpcHandler<void, ServicesLoadResult>(ipcMain, IPC_CHANNELS.SERVICES_LOAD, null, () => {
    const loaded = servicesStore.load()
    return {
      config: loaded.data,
      rawYaml: serializeServicesYaml(loaded.data),
      filePath: servicesStore.getFilePath(),
      recovered: loaded.recovered,
      recoveryMessage: loaded.error,
      stats: computeServicesStats(loaded.data)
    }
  })

  registerIpcHandler<ServicesSaveInput, ServicesSaveResult>(
    ipcMain,
    IPC_CHANNELS.SERVICES_SAVE,
    ServicesSaveInputSchema,
    (input) => {
      let configToSave: ServicesConfig

      if ('rawYaml' in input) {
        const validation = validateServicesYaml(input.rawYaml)
        if (!validation.valid || !validation.data) {
          throw new IpcAppError(
            'VALIDATION_ERROR',
            validation.error ?? 'Invalid services YAML.',
            validation
          )
        }
        configToSave = validation.data
      } else {
        configToSave = input.config
      }

      const saved = servicesStore.save(configToSave, {
        backup: getCurrentSettings().backupOnSave
      })

      return {
        config: saved,
        rawYaml: serializeServicesYaml(saved),
        filePath: servicesStore.getFilePath(),
        stats: computeServicesStats(saved)
      }
    }
  )

  registerIpcHandler<{ rawYaml: string }, ServicesValidationResult>(
    ipcMain,
    IPC_CHANNELS.SERVICES_VALIDATE_YAML,
    ServicesValidateYamlInputSchema,
    (input) => validateServicesYaml(input.rawYaml)
  )

  registerIpcHandler<void, ServicesSaveResult>(ipcMain, IPC_CHANNELS.SERVICES_RESET, null, () => {
    const defaults = servicesStore.reset({ backup: getCurrentSettings().backupOnSave })
    return {
      config: defaults,
      rawYaml: serializeServicesYaml(defaults),
      filePath: servicesStore.getFilePath(),
      stats: computeServicesStats(defaults)
    }
  })

  // --- Embedded Views (WebContentsView + LRU) ---
  registerIpcHandler<ViewShowInput, ViewState>(
    ipcMain,
    IPC_CHANNELS.VIEWS_SHOW,
    ViewShowInputSchema,
    (input) => viewManager.showView(input)
  )

  registerIpcHandler<void, ViewPoolStatus>(
    ipcMain,
    IPC_CHANNELS.VIEWS_HIDE,
    null,
    () => viewManager.hideAll()
  )

  registerIpcHandler<ViewBounds, void>(
    ipcMain,
    IPC_CHANNELS.VIEWS_SET_BOUNDS,
    ViewSetBoundsInputSchema,
    (bounds) => {
      viewManager.setBounds(bounds)
    }
  )

  registerIpcHandler<{ hidden: boolean }, ViewPoolStatus>(
    ipcMain,
    IPC_CHANNELS.VIEWS_SET_OVERLAY_HIDDEN,
    ViewOverlayInputSchema,
    (input) => viewManager.setOverlayHidden(input.hidden)
  )

  registerIpcHandler<ViewNavigateInput, ViewState | null>(
    ipcMain,
    IPC_CHANNELS.VIEWS_NAVIGATE_ACTION,
    ViewNavigateInputSchema,
    (input) => viewManager.navigate(input.serviceId, input.action)
  )

  registerIpcHandler<{ serviceId: string }, ViewPoolStatus>(
    ipcMain,
    IPC_CHANNELS.VIEWS_DESTROY,
    ViewServiceIdInputSchema,
    (input) => viewManager.destroyView(input.serviceId)
  )

  registerIpcHandler<{ serviceId: string }, ViewState | null>(
    ipcMain,
    IPC_CHANNELS.VIEWS_GET_STATE,
    ViewServiceIdInputSchema,
    (input) => viewManager.getState(input.serviceId)
  )

  registerIpcHandler<void, ViewPoolStatus>(
    ipcMain,
    IPC_CHANNELS.VIEWS_GET_POOL_STATUS,
    null,
    () => viewManager.getPoolStatus()
  )

  // --- Scoped TLS Trust Allowlist ---
  registerIpcHandler<void, TrustedHostEntry[]>(
    ipcMain,
    IPC_CHANNELS.TLS_LIST_TRUSTED,
    null,
    () => tlsTrustStore.list()
  )

  registerIpcHandler<TlsTrustHostInput, TrustedHostEntry[]>(
    ipcMain,
    IPC_CHANNELS.TLS_TRUST_HOST,
    TlsTrustHostInputSchema,
    (input) => tlsTrustStore.trust(input, { backup: getCurrentSettings().backupOnSave })
  )

  registerIpcHandler<TlsRevokeHostInput, TrustedHostEntry[]>(
    ipcMain,
    IPC_CHANNELS.TLS_REVOKE_HOST,
    TlsRevokeHostInputSchema,
    (input) => tlsTrustStore.revoke(input.host, { backup: getCurrentSettings().backupOnSave })
  )

  // --- Virtual Keyboard Embedded-Page Input Bridge ---
  registerIpcHandler<SendKeyToViewInput, boolean>(
    ipcMain,
    IPC_CHANNELS.KEYBOARD_SEND_KEY_TO_VIEW,
    SendKeyToViewInputSchema,
    (input) => viewManager.sendKeyboardKey(input.serviceId, input.key)
  )

  // --- Lock Screen Security ---
  registerIpcHandler<void, LockScreenPublicState>(
    ipcMain,
    IPC_CHANNELS.LOCK_GET_STATE,
    null,
    () => lockScreenController.getPublicState()
  )

  registerIpcHandler<UpdateLockSettingsInput, LockScreenPublicState>(
    ipcMain,
    IPC_CHANNELS.LOCK_UPDATE_SETTINGS,
    UpdateLockSettingsInputSchema,
    (input) => lockScreenController.updateSettings(input)
  )

  registerIpcHandler<void, LockScreenPublicState>(
    ipcMain,
    IPC_CHANNELS.LOCK_LOCK_NOW,
    null,
    () => lockScreenController.lockNow()
  )

  registerIpcHandler<UnlockInput, UnlockResult>(
    ipcMain,
    IPC_CHANNELS.LOCK_UNLOCK,
    UnlockInputSchema,
    (input) => lockScreenController.unlock(input.password)
  )

  // --- Cross-Platform System Stats, Network & Power ---
  registerIpcHandler<void, SystemStats>(
    ipcMain,
    IPC_CHANNELS.SYSTEM_GET_STATS,
    null,
    () => systemAdapter.getStats()
  )

  registerIpcHandler<PowerActionInput, PowerActionResult>(
    ipcMain,
    IPC_CHANNELS.SYSTEM_POWER_ACTION,
    PowerActionInputSchema,
    (input) => systemAdapter.powerAction(input.action)
  )

  registerIpcHandler<void, NetworkInterfaceInfo[]>(
    ipcMain,
    IPC_CHANNELS.NETWORK_LIST_INTERFACES,
    null,
    () => systemAdapter.listInterfaces()
  )

  registerIpcHandler<ScanWifiInput, WifiNetworkInfo[]>(
    ipcMain,
    IPC_CHANNELS.NETWORK_SCAN_WIFI,
    ScanWifiInputSchema,
    (input) => systemAdapter.scanWifi(input?.iface)
  )

  registerIpcHandler<ConnectWifiInput, void>(
    ipcMain,
    IPC_CHANNELS.NETWORK_CONNECT_WIFI,
    ConnectWifiInputSchema,
    (input) => systemAdapter.connectWifi(input)
  )

  registerIpcHandler<{ iface: string }, void>(
    ipcMain,
    IPC_CHANNELS.NETWORK_DISCONNECT_WIFI,
    DisconnectWifiInputSchema,
    (input) => systemAdapter.disconnectWifi(input.iface)
  )

  registerIpcHandler<ApplyIpConfigInput, void>(
    ipcMain,
    IPC_CHANNELS.NETWORK_APPLY_IP_CONFIG,
    ApplyIpConfigInputSchema,
    (input) => systemAdapter.applyIpConfig(input)
  )

  // --- Auto-Updater ---
  registerIpcHandler<void, UpdaterState>(
    ipcMain,
    IPC_CHANNELS.UPDATER_GET_STATE,
    null,
    () => updaterController.getState()
  )

  registerIpcHandler<void, UpdaterState>(
    ipcMain,
    IPC_CHANNELS.UPDATER_CHECK,
    null,
    () => updaterController.checkForUpdates()
  )

  registerIpcHandler<void, UpdaterState>(
    ipcMain,
    IPC_CHANNELS.UPDATER_DOWNLOAD,
    null,
    () => updaterController.downloadUpdate()
  )

  registerIpcHandler<void, void>(
    ipcMain,
    IPC_CHANNELS.UPDATER_INSTALL,
    null,
    () => {
      updaterController.installUpdate()
    }
  )

  // --- App Lifecycle ---
  registerIpcHandler<void, void>(ipcMain, IPC_CHANNELS.APP_RELOAD, null, () => {
    getMainWindow()?.reload()
  })

  registerIpcHandler<void, void>(ipcMain, IPC_CHANNELS.APP_FORCE_RELOAD, null, () => {
    getMainWindow()?.webContents.reloadIgnoringCache()
  })

  registerIpcHandler<void, void>(ipcMain, IPC_CHANNELS.APP_RELAUNCH, null, () => {
    app.relaunch()
    app.exit(0)
  })

  registerIpcHandler<void, void>(ipcMain, IPC_CHANNELS.APP_QUIT, null, () => {
    app.quit()
  })

  registerIpcHandler<void, boolean>(ipcMain, IPC_CHANNELS.APP_TOGGLE_FULLSCREEN, null, () => {
    const win = getMainWindow()
    if (!win) return false
    const next = !win.isFullScreen()
    win.setFullScreen(next)
    return next
  })

  registerIpcHandler<void, boolean>(ipcMain, IPC_CHANNELS.APP_GET_FULLSCREEN, null, () => {
    const win = getMainWindow()
    return win ? win.isFullScreen() : false
  })
}
