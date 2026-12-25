import * as fs from 'node:fs'
import { dialog, type App, type BrowserWindow, type IpcMain } from 'electron'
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
  ServicesImportFileInputSchema,
  ServicesSaveInputSchema,
  ServicesValidateYamlInputSchema,
  type ServiceHealthMap,
  type ServicesConfig,
  type ServicesImportFileInput,
  type ServicesImportFileResult,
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
  ViewSetZoomInputSchema,
  ViewShowInputSchema,
  type TlsRevokeHostInput,
  type TlsTrustHostInput,
  type TrustedHostEntry,
  type ViewBounds,
  type ViewNavigateInput,
  type ViewPoolStatus,
  type ViewSetZoomInput,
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
  SetBrightnessInputSchema,
  SetMutedInputSchema,
  SetVolumeInputSchema,
  type ApplyIpConfigInput,
  type BlankScreenResult,
  type ConnectWifiInput,
  type HardwareControlsState,
  type NetworkInterfaceInfo,
  type PowerActionInput,
  type PowerActionResult,
  type ScanWifiInput,
  type SetBrightnessInput,
  type SetMutedInput,
  type SetVolumeInput,
  type SystemStats,
  type WifiNetworkInfo
} from '@shared/systemSchemas'
import type { UpdaterState } from '@shared/updaterSchemas'
import {
  ConfigBundleFileInputSchema,
  type ConfigBundleExportResult,
  type ConfigBundleFileInput,
  type ConfigBundleImportResult,
  type DiagnosticsExportResult,
  type DiagnosticsReport
} from '@shared/diagnosticsSchemas'
import {
  DeleteWallpaperImageInputSchema,
  ImportWallpaperImageInputSchema,
  RefreshOnlineWallpaperInputSchema,
  UpdateWallpaperSlotInputSchema,
  type DeleteWallpaperImageInput,
  type ImportWallpaperImageInput,
  type ImportWallpaperImageResult,
  type RefreshOnlineWallpaperInput,
  type UpdateWallpaperSlotInput,
  type WallpaperPublicState
} from '@shared/wallpaperSchemas'
import {
  SearchWeatherLocationsInputSchema,
  UpdateWeatherConfigInputSchema,
  type SearchWeatherLocationsInput,
  type UpdateWeatherConfigInput,
  type WeatherLocation,
  type WeatherPublicState
} from '@shared/weatherSchemas'
import {
  CreateRemoteTokenInputSchema,
  RevokeRemoteItemInputSchema,
  UpdateRemoteAccessConfigInputSchema,
  type CreatedRemoteApiTokenResult,
  type CreateRemoteTokenInput,
  type RemoteAccessPublicState,
  type RevokeRemoteItemInput,
  type UpdateRemoteAccessConfigInput
} from '@shared/remoteSchemas'
import {
  UpdateMqttConfigInputSchema,
  type MqttPublicState,
  type UpdateMqttConfigInput
} from '@shared/mqttSchemas'
import {
  UpdateDisplayPowerConfigInputSchema,
  type DisplayPowerPublicState,
  type UpdateDisplayPowerConfigInput
} from '@shared/displayPowerSchemas'
import { createConfigBundle, parseConfigBundle } from '../config/configBundle'
import type { ConfigStore } from '../config/configStore'
import type { AppLogger } from '../logging/logger'
import type { LockScreenController } from '../security/lockScreenController'
import type { TlsTrustStore } from '../security/tlsTrustStore'
import { checkServicesHealth } from '../services/healthChecker'
import { serializeServicesYaml, validateServicesYaml } from '../services/servicesValidator'
import type { AutoBrightnessController } from '../system/autoBrightnessController'
import type { DisplayPowerController } from '../system/displayPowerController'
import type { SystemAdapter } from '../system/types'
import type { UpdaterController } from '../updater/updaterController'
import type { ViewManager } from '../views/viewManager'
import type { WallpaperManager } from '../wallpaper/wallpaperManager'
import type { WeatherManager } from '../weather/weatherManager'
import type { RemoteAccessManager } from '../remote/remoteAccessManager'
import type { MqttBridgeManager } from '../remote/mqttBridgeManager'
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
  autoBrightnessController?: Pick<AutoBrightnessController, 'setEnabled'>
  displayPowerController: DisplayPowerController
  updaterController: UpdaterController
  wallpaperManager: WallpaperManager
  weatherManager: WeatherManager
  remoteAccessManager: RemoteAccessManager
  mqttBridgeManager: MqttBridgeManager
  viewManager: ViewManager
  effects: WindowEffectsController
  logger: AppLogger
  isTestMode?: boolean
  lowMemoryMode?: boolean
  resolveEffectiveMaxWarmViews?: (requested: number) => number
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
    autoBrightnessController,
    displayPowerController,
    updaterController,
    wallpaperManager,
    weatherManager,
    remoteAccessManager,
    mqttBridgeManager,
    viewManager,
    effects,
    logger,
    isTestMode = false,
    lowMemoryMode = false,
    resolveEffectiveMaxWarmViews,
    getMainWindow,
    getBootSettings,
    getInitialLoadRecovery,
    getCurrentSettings,
    setCurrentSettings
  } = deps

  const capMaxWarmViews = resolveEffectiveMaxWarmViews ?? ((requested: number) => requested)
  const requireUnlocked = (): void => lockScreenController.assertNotLocked()
  const requireAdmin = (): void => lockScreenController.assertAdminAuthorized()
  const OPERATOR_SETTINGS_KEYS = new Set(['sidebarCollapsed', 'theme', 'autoBrightness'])
  const isOperatorSafeSettingsPatch = (patch: Record<string, unknown>): boolean => {
    const keys = Object.keys(patch)
    return keys.length > 0 && keys.every((key) => OPERATOR_SETTINGS_KEYS.has(key))
  }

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
      if (isOperatorSafeSettingsPatch(patch)) {
        requireUnlocked()
      } else {
        requireAdmin()
      }
      const current = getCurrentSettings()
      const merged: AppSettings = { ...current, ...patch }
      const saved = settingsStore.save(merged, { backup: current.backupOnSave })
      setCurrentSettings(saved)

      if (saved.maxWarmViews !== current.maxWarmViews) {
        viewManager.setMaxWarmViews(capMaxWarmViews(saved.maxWarmViews))
      }

      if (saved.autoBrightness !== current.autoBrightness) {
        await autoBrightnessController?.setEnabled(saved.autoBrightness)
      }

      if (saved.allowPrereleaseUpdates !== current.allowPrereleaseUpdates) {
        updaterController.setAllowPrerelease(saved.allowPrereleaseUpdates)
      }

      if (saved.autoCheckUpdates !== current.autoCheckUpdates) {
        if (saved.autoCheckUpdates && app.isPackaged && !isTestMode) {
          updaterController.startPeriodicChecks()
        } else {
          updaterController.stopPeriodicChecks()
        }
      }

      const win = getMainWindow()
      if (win && !win.isDestroyed()) {
        await effects.applyAll(win.webContents, saved)
      }
      await viewManager.applyEffects(saved)

      const { requiresRestart, restartReasons } = computeRestartRequirements(getBootSettings(), saved)
      return {
        settings: saved,
        requiresRestart,
        restartReasons
      }
    }
  )

  registerIpcHandler<void, AppSettings>(ipcMain, IPC_CHANNELS.SETTINGS_RESET, null, async () => {
    requireAdmin()
    const current = getCurrentSettings()
    const defaults = settingsStore.reset({ backup: current.backupOnSave })
    setCurrentSettings(defaults)
    viewManager.setMaxWarmViews(capMaxWarmViews(defaults.maxWarmViews))
    await autoBrightnessController?.setEnabled(defaults.autoBrightness)

    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      await effects.applyAll(win.webContents, defaults)
    }
    await viewManager.applyEffects(defaults)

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
      requireAdmin()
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
      mqttBridgeManager.refreshIfConnected(true)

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
    requireAdmin()
    const defaults = servicesStore.reset({ backup: getCurrentSettings().backupOnSave })
    mqttBridgeManager.refreshIfConnected(true)
    return {
      config: defaults,
      rawYaml: serializeServicesYaml(defaults),
      filePath: servicesStore.getFilePath(),
      stats: computeServicesStats(defaults)
    }
  })

  registerIpcHandler<ServicesImportFileInput, ServicesImportFileResult>(
    ipcMain,
    IPC_CHANNELS.SERVICES_IMPORT_FILE,
    ServicesImportFileInputSchema,
    async (input) => {
      requireAdmin()
      let targetPath = isTestMode ? input?.filePath : undefined
      if (!targetPath) {
        const win = getMainWindow()
        const dialogOptions = {
          title: 'Import services.yaml',
          properties: ['openFile' as const],
          filters: [{ name: 'YAML Files', extensions: ['yaml', 'yml'] }]
        }
        const picked = win
          ? await dialog.showOpenDialog(win, dialogOptions)
          : await dialog.showOpenDialog(dialogOptions)
        if (picked.canceled || picked.filePaths.length === 0) {
          return { canceled: true }
        }
        targetPath = picked.filePaths[0]
      }

      const rawYaml = fs.readFileSync(targetPath, 'utf8')
      const validation = validateServicesYaml(rawYaml)
      return {
        canceled: false,
        filePath: targetPath,
        rawYaml,
        validation
      }
    }
  )

  registerIpcHandler<void, ServiceHealthMap>(
    ipcMain,
    IPC_CHANNELS.SERVICES_CHECK_HEALTH,
    null,
    () => {
      requireUnlocked()
      const loaded = servicesStore.load()
      return checkServicesHealth(loaded.data, { tlsTrustStore })
    }
  )

  // --- Embedded Views (WebContentsView + LRU) ---
  registerIpcHandler<ViewShowInput, ViewState>(
    ipcMain,
    IPC_CHANNELS.VIEWS_SHOW,
    ViewShowInputSchema,
    (input) => {
      requireUnlocked()
      return viewManager.showView(input)
    }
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
      requireUnlocked()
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
    (input) => {
      requireUnlocked()
      return viewManager.navigate(input.serviceId, input.action)
    }
  )

  registerIpcHandler<ViewSetZoomInput, ViewState | null>(
    ipcMain,
    IPC_CHANNELS.VIEWS_SET_ZOOM,
    ViewSetZoomInputSchema,
    (input) => {
      requireUnlocked()
      return viewManager.setZoom(input.serviceId, input.zoomFactor)
    }
  )

  registerIpcHandler<{ serviceId: string }, ViewState | null>(
    ipcMain,
    IPC_CHANNELS.VIEWS_CLEAR_SESSION,
    ViewServiceIdInputSchema,
    (input) => {
      requireAdmin()
      return viewManager.clearSession(input.serviceId)
    }
  )

  registerIpcHandler<{ serviceId: string }, ViewPoolStatus>(
    ipcMain,
    IPC_CHANNELS.VIEWS_DESTROY,
    ViewServiceIdInputSchema,
    (input) => {
      requireAdmin()
      return viewManager.destroyView(input.serviceId)
    }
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
    (input) => {
      requireAdmin()
      return tlsTrustStore.trust(input, { backup: getCurrentSettings().backupOnSave })
    }
  )

  registerIpcHandler<TlsRevokeHostInput, TrustedHostEntry[]>(
    ipcMain,
    IPC_CHANNELS.TLS_REVOKE_HOST,
    TlsRevokeHostInputSchema,
    (input) => {
      requireAdmin()
      return tlsTrustStore.revoke(input.host, { backup: getCurrentSettings().backupOnSave })
    }
  )

  // --- Virtual Keyboard Embedded-Page Input Bridge ---
  registerIpcHandler<SendKeyToViewInput, boolean>(
    ipcMain,
    IPC_CHANNELS.KEYBOARD_SEND_KEY_TO_VIEW,
    SendKeyToViewInputSchema,
    (input) => {
      requireUnlocked()
      return viewManager.sendKeyboardKey(input.serviceId, input.key)
    }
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

  registerIpcHandler<UnlockInput, UnlockResult>(
    ipcMain,
    IPC_CHANNELS.LOCK_VERIFY_PASSWORD,
    UnlockInputSchema,
    (input) => lockScreenController.verifyPassword(input.password)
  )

  registerIpcHandler<void, LockScreenPublicState>(
    ipcMain,
    IPC_CHANNELS.LOCK_LOCK_ADMIN,
    null,
    () => lockScreenController.lockAdmin()
  )

  // --- Cross-Platform System Stats, Network & Power ---
  registerIpcHandler<void, SystemStats>(
    ipcMain,
    IPC_CHANNELS.SYSTEM_GET_STATS,
    null,
    () => {
      requireUnlocked()
      return systemAdapter.getStats()
    }
  )

  registerIpcHandler<PowerActionInput, PowerActionResult>(
    ipcMain,
    IPC_CHANNELS.SYSTEM_POWER_ACTION,
    PowerActionInputSchema,
    (input) => {
      requireAdmin()
      return systemAdapter.powerAction(input.action)
    }
  )

  registerIpcHandler<void, HardwareControlsState>(
    ipcMain,
    IPC_CHANNELS.HARDWARE_GET_STATE,
    null,
    () => {
      requireUnlocked()
      return systemAdapter.getHardwareState()
    }
  )

  registerIpcHandler<SetBrightnessInput, HardwareControlsState>(
    ipcMain,
    IPC_CHANNELS.HARDWARE_SET_BRIGHTNESS,
    SetBrightnessInputSchema,
    async (input) => {
      requireUnlocked()
      const current = getCurrentSettings()
      if (current.autoBrightness) {
        const updated = settingsStore.save(
          { ...current, autoBrightness: false },
          { backup: current.backupOnSave }
        )
        setCurrentSettings(updated)
        await autoBrightnessController?.setEnabled(false)
      }
      displayPowerController.notifyManualBrightnessSet()
      return systemAdapter.setBrightness(input.percent)
    }
  )

  registerIpcHandler<void, BlankScreenResult>(
    ipcMain,
    IPC_CHANNELS.HARDWARE_BLANK_SCREEN,
    null,
    async () => {
      requireUnlocked()
      const result = await systemAdapter.blankScreen()
      displayPowerController.markExternalBlank()
      return result
    }
  )

  // --- Display Power Pipeline & Night Schedule ---
  registerIpcHandler<void, DisplayPowerPublicState>(
    ipcMain,
    IPC_CHANNELS.DISPLAY_POWER_GET_STATE,
    null,
    () => displayPowerController.getPublicState()
  )

  registerIpcHandler<UpdateDisplayPowerConfigInput, DisplayPowerPublicState>(
    ipcMain,
    IPC_CHANNELS.DISPLAY_POWER_UPDATE_CONFIG,
    UpdateDisplayPowerConfigInputSchema,
    (input) => {
      requireAdmin()
      return displayPowerController.updateConfig(input)
    }
  )

  registerIpcHandler<void, DisplayPowerPublicState>(
    ipcMain,
    IPC_CHANNELS.DISPLAY_POWER_WAKE,
    null,
    () => displayPowerController.wake()
  )

  registerIpcHandler<void, DisplayPowerPublicState>(
    ipcMain,
    IPC_CHANNELS.DISPLAY_POWER_START_SCREENSAVER,
    null,
    () => {
      requireUnlocked()
      return displayPowerController.startScreensaver()
    }
  )

  registerIpcHandler<SetVolumeInput, HardwareControlsState>(
    ipcMain,
    IPC_CHANNELS.HARDWARE_SET_VOLUME,
    SetVolumeInputSchema,
    (input) => {
      requireUnlocked()
      return systemAdapter.setVolume(input.percent)
    }
  )

  registerIpcHandler<SetMutedInput, HardwareControlsState>(
    ipcMain,
    IPC_CHANNELS.HARDWARE_SET_MUTED,
    SetMutedInputSchema,
    (input) => {
      requireUnlocked()
      return systemAdapter.setMuted(input.muted)
    }
  )

  registerIpcHandler<void, NetworkInterfaceInfo[]>(
    ipcMain,
    IPC_CHANNELS.NETWORK_LIST_INTERFACES,
    null,
    () => {
      requireAdmin()
      return systemAdapter.listInterfaces()
    }
  )

  registerIpcHandler<ScanWifiInput, WifiNetworkInfo[]>(
    ipcMain,
    IPC_CHANNELS.NETWORK_SCAN_WIFI,
    ScanWifiInputSchema,
    (input) => {
      requireAdmin()
      return systemAdapter.scanWifi(input?.iface)
    }
  )

  registerIpcHandler<ConnectWifiInput, void>(
    ipcMain,
    IPC_CHANNELS.NETWORK_CONNECT_WIFI,
    ConnectWifiInputSchema,
    (input) => {
      requireAdmin()
      return systemAdapter.connectWifi(input)
    }
  )

  registerIpcHandler<{ iface: string }, void>(
    ipcMain,
    IPC_CHANNELS.NETWORK_DISCONNECT_WIFI,
    DisconnectWifiInputSchema,
    (input) => {
      requireAdmin()
      return systemAdapter.disconnectWifi(input.iface)
    }
  )

  registerIpcHandler<ApplyIpConfigInput, void>(
    ipcMain,
    IPC_CHANNELS.NETWORK_APPLY_IP_CONFIG,
    ApplyIpConfigInputSchema,
    (input) => {
      requireAdmin()
      return systemAdapter.applyIpConfig(input)
    }
  )

  // --- Config Backup Bundle & Diagnostics ---
  registerIpcHandler<ConfigBundleFileInput, ConfigBundleExportResult>(
    ipcMain,
    IPC_CHANNELS.CONFIG_EXPORT_BUNDLE,
    ConfigBundleFileInputSchema,
    async (input) => {
      requireAdmin()
      let targetPath = isTestMode ? input?.filePath : undefined
      if (!targetPath) {
        const win = getMainWindow()
        const dialogOptions = {
          title: 'Export HomeOS Backup',
          defaultPath: 'homeos-backup.json',
          filters: [{ name: 'HomeOS Backup (JSON)', extensions: ['json'] }]
        }
        const picked = win
          ? await dialog.showSaveDialog(win, dialogOptions)
          : await dialog.showSaveDialog(dialogOptions)
        if (picked.canceled || !picked.filePath) {
          return { canceled: true }
        }
        targetPath = picked.filePath
      }

      const loadedServices = servicesStore.load()
      const wallpaperAssets = wallpaperManager.exportLocalAssets()
      const bundle = createConfigBundle({
        appSettings: getCurrentSettings(),
        servicesYaml: serializeServicesYaml(loadedServices.data),
        trustedHosts: tlsTrustStore.list(),
        wallpaperConfig: wallpaperManager.getConfig(),
        wallpaperAssets,
        weatherConfig: weatherManager.getConfig(),
        displayPowerConfig: displayPowerController.getConfig()
      })
      fs.writeFileSync(targetPath, JSON.stringify(bundle, null, 2), 'utf8')
      logger.info(`Exported configuration backup to "${targetPath}"`)
      return { canceled: false, filePath: targetPath }
    }
  )

  registerIpcHandler<ConfigBundleFileInput, ConfigBundleImportResult>(
    ipcMain,
    IPC_CHANNELS.CONFIG_IMPORT_BUNDLE,
    ConfigBundleFileInputSchema,
    async (input) => {
      requireAdmin()
      let targetPath = isTestMode ? input?.filePath : undefined
      if (!targetPath) {
        const win = getMainWindow()
        const dialogOptions = {
          title: 'Import HomeOS Backup',
          properties: ['openFile' as const],
          filters: [{ name: 'HomeOS Backup (JSON)', extensions: ['json'] }]
        }
        const picked = win
          ? await dialog.showOpenDialog(win, dialogOptions)
          : await dialog.showOpenDialog(dialogOptions)
        if (picked.canceled || picked.filePaths.length === 0) {
          return { canceled: true, importedServices: 0, importedTrustedHosts: 0 }
        }
        targetPath = picked.filePaths[0]
      }

      const raw = fs.readFileSync(targetPath, 'utf8')
      let parsedBundle
      try {
        parsedBundle = parseConfigBundle(raw)
      } catch (err) {
        throw new IpcAppError(
          'VALIDATION_ERROR',
          err instanceof Error ? err.message : 'Invalid backup file.'
        )
      }

      const backup = getCurrentSettings().backupOnSave
      const savedSettings = settingsStore.save(parsedBundle.appSettings, { backup })
      setCurrentSettings(savedSettings)
      viewManager.setMaxWarmViews(capMaxWarmViews(savedSettings.maxWarmViews))
      await autoBrightnessController?.setEnabled(savedSettings.autoBrightness)

      const win = getMainWindow()
      if (win && !win.isDestroyed()) {
        await effects.applyAll(win.webContents, savedSettings)
      }
      await viewManager.applyEffects(savedSettings)

      const savedServices = servicesStore.save(parsedBundle.servicesConfig, { backup })
      const savedHosts = tlsTrustStore.replaceAll(parsedBundle.trustedHosts, { backup })
      let importedWallpapers = 0
      if (parsedBundle.wallpaperConfig) {
        const res = wallpaperManager.importBundledConfig(
          parsedBundle.wallpaperConfig,
          parsedBundle.wallpaperAssets
        )
        importedWallpapers = res.importedWallpapers
      }
      if (parsedBundle.weatherConfig) {
        weatherManager.replaceConfig(parsedBundle.weatherConfig)
      }
      if (parsedBundle.displayPowerConfig) {
        displayPowerController.replaceConfig(parsedBundle.displayPowerConfig)
      }
      const stats = computeServicesStats(savedServices)

      logger.info(
        `Imported configuration backup from "${targetPath}" (${stats.totalServices} services, ${savedHosts.length} trusted hosts, ${importedWallpapers} wallpapers)`
      )

      return {
        canceled: false,
        filePath: targetPath,
        importedServices: stats.totalServices,
        importedTrustedHosts: savedHosts.length,
        importedWallpapers
      }
    }
  )

  registerIpcHandler<void, DiagnosticsReport>(
    ipcMain,
    IPC_CHANNELS.DIAGNOSTICS_GET_REPORT,
    null,
    () => {
      requireAdmin()
      const win = getMainWindow()
      const mem = process.memoryUsage()
      const toMb = (bytes: number): number => Math.round((bytes / (1024 * 1024)) * 10) / 10
      return {
        appInfo: {
          name: app.getName(),
          version: app.getVersion(),
          platform: process.platform,
          arch: process.arch,
          isElectron: true,
          userDataPath: app.getPath('userData'),
          isKiosk: win ? win.isKiosk() : false
        },
        electronVersion: process.versions.electron ?? 'unknown',
        chromeVersion: process.versions.chrome ?? 'unknown',
        nodeVersion: process.versions.node ?? 'unknown',
        memoryUsageMb: {
          rss: toMb(mem.rss),
          heapUsed: toMb(mem.heapUsed),
          heapTotal: toMb(mem.heapTotal)
        },
        warmViewCount: viewManager.getPoolStatus().warmServiceIds.length,
        lowMemoryMode: Boolean(lowMemoryMode),
        logFilePath: logger.getLogFilePath(),
        recentLogs: logger.readRecentLines(30)
      }
    }
  )

  registerIpcHandler<ConfigBundleFileInput, DiagnosticsExportResult>(
    ipcMain,
    IPC_CHANNELS.DIAGNOSTICS_EXPORT,
    ConfigBundleFileInputSchema,
    async (input) => {
      requireAdmin()
      let targetPath = isTestMode ? input?.filePath : undefined
      if (!targetPath) {
        const win = getMainWindow()
        const dialogOptions = {
          title: 'Export Diagnostics & Logs',
          defaultPath: 'homeos-diagnostics.txt',
          filters: [{ name: 'Text Files', extensions: ['txt', 'log'] }]
        }
        const picked = win
          ? await dialog.showSaveDialog(win, dialogOptions)
          : await dialog.showSaveDialog(dialogOptions)
        if (picked.canceled || !picked.filePath) {
          return { canceled: true }
        }
        targetPath = picked.filePath
      }

      const win = getMainWindow()
      const mem = process.memoryUsage()
      const toMb = (bytes: number): number => Math.round((bytes / (1024 * 1024)) * 10) / 10
      const logs = logger.readAllLogs(2000)
      const content = [
        'HomeOS Diagnostics Report',
        `Generated: ${new Date().toISOString()}`,
        `Version: ${app.getVersion()}`,
        `Platform: ${process.platform} / ${process.arch}`,
        `Electron: ${process.versions.electron ?? 'unknown'}`,
        `Chromium: ${process.versions.chrome ?? 'unknown'}`,
        `Node: ${process.versions.node ?? 'unknown'}`,
        `Kiosk: ${win ? win.isKiosk() : false}`,
        `Low-Memory Mode: ${Boolean(lowMemoryMode)}`,
        `Memory RSS: ${toMb(mem.rss)} MB (heap ${toMb(mem.heapUsed)} / ${toMb(mem.heapTotal)} MB)`,
        `Warm Views: ${viewManager.getPoolStatus().warmServiceIds.length}`,
        `Log File: ${logger.getLogFilePath()}`,
        '',
        '--- Recent Logs ---',
        ...(logs.length > 0 ? logs : ['No log entries yet.'])
      ].join('\n')

      fs.writeFileSync(targetPath, content, 'utf8')
      logger.info(`Exported diagnostics and logs to "${targetPath}"`)
      return { canceled: false, filePath: targetPath }
    }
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
    () => {
      requireAdmin()
      return updaterController.checkForUpdates()
    }
  )

  registerIpcHandler<void, UpdaterState>(
    ipcMain,
    IPC_CHANNELS.UPDATER_DOWNLOAD,
    null,
    () => {
      requireAdmin()
      return updaterController.downloadUpdate()
    }
  )

  registerIpcHandler<void, void>(ipcMain, IPC_CHANNELS.UPDATER_INSTALL, null, () => {
    requireAdmin()
    updaterController.installUpdate()
  })

  // --- Wallpapers ---
  registerIpcHandler<void, WallpaperPublicState>(
    ipcMain,
    IPC_CHANNELS.WALLPAPER_GET_STATE,
    null,
    () => wallpaperManager.getPublicState()
  )

  registerIpcHandler<UpdateWallpaperSlotInput, WallpaperPublicState>(
    ipcMain,
    IPC_CHANNELS.WALLPAPER_UPDATE_SLOT,
    UpdateWallpaperSlotInputSchema,
    (input) => {
      requireAdmin()
      return wallpaperManager.updateSlot(input)
    }
  )

  registerIpcHandler<ImportWallpaperImageInput, ImportWallpaperImageResult>(
    ipcMain,
    IPC_CHANNELS.WALLPAPER_IMPORT_IMAGE,
    ImportWallpaperImageInputSchema,
    async (input) => {
      requireAdmin()
      let targetPath = isTestMode ? input?.filePath : undefined
      if (!targetPath) {
        const win = getMainWindow()
        const dialogOptions = {
          title: 'Choose Wallpaper Image',
          properties: ['openFile' as const],
          filters: [
            { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'] }
          ]
        }
        const picked = win
          ? await dialog.showOpenDialog(win, dialogOptions)
          : await dialog.showOpenDialog(dialogOptions)
        if (picked.canceled || picked.filePaths.length === 0) {
          return { canceled: true, state: wallpaperManager.getPublicState() }
        }
        targetPath = picked.filePaths[0]
      }

      try {
        const imported = wallpaperManager.importLocalImage(targetPath, input?.target)
        return {
          canceled: false,
          entry: imported.entry,
          state: imported.state
        }
      } catch (err) {
        throw new IpcAppError(
          'VALIDATION_ERROR',
          err instanceof Error ? err.message : 'Failed to import wallpaper image.'
        )
      }
    }
  )

  registerIpcHandler<DeleteWallpaperImageInput, WallpaperPublicState>(
    ipcMain,
    IPC_CHANNELS.WALLPAPER_DELETE_IMAGE,
    DeleteWallpaperImageInputSchema,
    (input) => {
      requireAdmin()
      return wallpaperManager.deleteLocalImage(input.id)
    }
  )

  registerIpcHandler<RefreshOnlineWallpaperInput, WallpaperPublicState>(
    ipcMain,
    IPC_CHANNELS.WALLPAPER_REFRESH_ONLINE,
    RefreshOnlineWallpaperInputSchema,
    (input) => {
      requireAdmin()
      return wallpaperManager.refreshOnline(input.target)
    }
  )

  // --- Weather ---
  registerIpcHandler<void, WeatherPublicState>(
    ipcMain,
    IPC_CHANNELS.WEATHER_GET_STATE,
    null,
    () => weatherManager.getPublicState()
  )

  registerIpcHandler<UpdateWeatherConfigInput, WeatherPublicState>(
    ipcMain,
    IPC_CHANNELS.WEATHER_UPDATE_CONFIG,
    UpdateWeatherConfigInputSchema,
    (input) => {
      requireAdmin()
      return weatherManager.updateConfig(input)
    }
  )

  registerIpcHandler<void, WeatherPublicState>(
    ipcMain,
    IPC_CHANNELS.WEATHER_REFRESH,
    null,
    () => {
      requireUnlocked()
      return weatherManager.refresh()
    }
  )

  registerIpcHandler<SearchWeatherLocationsInput, WeatherLocation[]>(
    ipcMain,
    IPC_CHANNELS.WEATHER_SEARCH_LOCATIONS,
    SearchWeatherLocationsInputSchema,
    (input) => {
      requireAdmin()
      return weatherManager.searchLocations(input.query)
    }
  )

  registerIpcHandler<void, WeatherLocation>(
    ipcMain,
    IPC_CHANNELS.WEATHER_DETECT_LOCATION,
    null,
    () => {
      requireAdmin()
      return weatherManager.detectLocation()
    }
  )

  // --- Remote Access & Companion Web App ---
  registerIpcHandler<void, RemoteAccessPublicState>(
    ipcMain,
    IPC_CHANNELS.REMOTE_GET_STATE,
    null,
    () => {
      requireAdmin()
      return remoteAccessManager.getPublicState()
    }
  )

  registerIpcHandler<UpdateRemoteAccessConfigInput, RemoteAccessPublicState>(
    ipcMain,
    IPC_CHANNELS.REMOTE_UPDATE_CONFIG,
    UpdateRemoteAccessConfigInputSchema,
    (input) => {
      requireAdmin()
      return remoteAccessManager.updateConfig(input)
    }
  )

  registerIpcHandler<void, RemoteAccessPublicState>(
    ipcMain,
    IPC_CHANNELS.REMOTE_START_PAIRING,
    null,
    () => {
      requireAdmin()
      return remoteAccessManager.startPairing()
    }
  )

  registerIpcHandler<void, RemoteAccessPublicState>(
    ipcMain,
    IPC_CHANNELS.REMOTE_CANCEL_PAIRING,
    null,
    () => {
      requireAdmin()
      return remoteAccessManager.cancelPairing()
    }
  )

  registerIpcHandler<RevokeRemoteItemInput, RemoteAccessPublicState>(
    ipcMain,
    IPC_CHANNELS.REMOTE_REVOKE_SESSION,
    RevokeRemoteItemInputSchema,
    (input) => {
      requireAdmin()
      return remoteAccessManager.revokeSession(input.id)
    }
  )

  registerIpcHandler<void, RemoteAccessPublicState>(
    ipcMain,
    IPC_CHANNELS.REMOTE_REVOKE_ALL_SESSIONS,
    null,
    () => {
      requireAdmin()
      return remoteAccessManager.revokeAllSessions()
    }
  )

  registerIpcHandler<CreateRemoteTokenInput, CreatedRemoteApiTokenResult>(
    ipcMain,
    IPC_CHANNELS.REMOTE_CREATE_TOKEN,
    CreateRemoteTokenInputSchema,
    (input) => {
      requireAdmin()
      return remoteAccessManager.createApiToken(input)
    }
  )

  registerIpcHandler<RevokeRemoteItemInput, RemoteAccessPublicState>(
    ipcMain,
    IPC_CHANNELS.REMOTE_REVOKE_TOKEN,
    RevokeRemoteItemInputSchema,
    (input) => {
      requireAdmin()
      return remoteAccessManager.revokeApiToken(input.id)
    }
  )

  // --- MQTT Bridge & Home Assistant Auto-Discovery ---
  registerIpcHandler<void, MqttPublicState>(
    ipcMain,
    IPC_CHANNELS.MQTT_GET_STATE,
    null,
    () => {
      requireAdmin()
      return mqttBridgeManager.getPublicState()
    }
  )

  registerIpcHandler<UpdateMqttConfigInput, MqttPublicState>(
    ipcMain,
    IPC_CHANNELS.MQTT_UPDATE_CONFIG,
    UpdateMqttConfigInputSchema,
    (input) => {
      requireAdmin()
      return mqttBridgeManager.updateConfig(input)
    }
  )

  registerIpcHandler<void, MqttPublicState>(
    ipcMain,
    IPC_CHANNELS.MQTT_PUBLISH_NOW,
    null,
    () => {
      requireAdmin()
      return mqttBridgeManager.publishStateNow()
    }
  )

  // --- App Lifecycle ---
  registerIpcHandler<void, void>(ipcMain, IPC_CHANNELS.APP_RELOAD, null, () => {
    requireUnlocked()
    getMainWindow()?.reload()
  })

  registerIpcHandler<void, void>(ipcMain, IPC_CHANNELS.APP_FORCE_RELOAD, null, () => {
    requireUnlocked()
    getMainWindow()?.webContents.reloadIgnoringCache()
  })

  registerIpcHandler<void, void>(ipcMain, IPC_CHANNELS.APP_RELAUNCH, null, () => {
    requireAdmin()
    app.relaunch()
    app.exit(0)
  })

  registerIpcHandler<void, void>(ipcMain, IPC_CHANNELS.APP_QUIT, null, () => {
    requireAdmin()
    app.quit()
  })

  registerIpcHandler<void, boolean>(ipcMain, IPC_CHANNELS.APP_TOGGLE_FULLSCREEN, null, () => {
    requireUnlocked()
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

  registerIpcHandler<void, void>(ipcMain, IPC_CHANNELS.APP_WINDOW_MINIMIZE, null, () => {
    requireUnlocked()
    getMainWindow()?.minimize()
  })

  registerIpcHandler<void, boolean>(ipcMain, IPC_CHANNELS.APP_WINDOW_TOGGLE_MAXIMIZE, null, () => {
    requireUnlocked()
    const win = getMainWindow()
    if (!win) return false
    if (win.isMaximized()) {
      win.unmaximize()
      return false
    }
    win.maximize()
    return true
  })

  registerIpcHandler<void, boolean>(ipcMain, IPC_CHANNELS.APP_WINDOW_GET_MAXIMIZED, null, () => {
    const win = getMainWindow()
    return win ? win.isMaximized() : false
  })
}
