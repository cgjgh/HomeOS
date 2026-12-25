import * as crypto from 'node:crypto'
import * as os from 'node:os'
import type { App, BrowserWindow } from 'electron'
import type { DiagnosticsReport } from '@shared/diagnosticsSchemas'
import type { UnlockResult } from '@shared/lockSchemas'
import type {
  RemoteDataChangedEvent,
  RemoteNavigateEvent,
  RemoteNotifyInput,
  RemotePowerActionInput,
  RemoteStatusSummary,
  RemoteToastPayload
} from '@shared/remoteSchemas'
import type { AppSettings } from '@shared/schemas'
import {
  computeServicesStats,
  type ServiceHealthMap,
  type ServicesConfig,
  type ServicesLoadResult,
  type ServicesSaveInput,
  type ServicesSaveResult,
  type ServicesValidationResult
} from '@shared/servicesSchemas'
import type {
  ApplyIpConfigInput,
  BlankScreenResult,
  ConnectWifiInput,
  HardwareControlsState,
  NetworkInterfaceInfo,
  PowerActionResult,
  WifiNetworkInfo
} from '@shared/systemSchemas'
import type { TrustedHostEntry, ViewState } from '@shared/viewsSchemas'
import type {
  LocalWallpaperView,
  UpdateWallpaperSlotInput,
  WallpaperPublicState,
  WallpaperTarget
} from '@shared/wallpaperSchemas'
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
import type { DisplayPowerPublicState } from '@shared/displayPowerSchemas'
import type { UpdaterController } from '../updater/updaterController'
import type { ViewManager } from '../views/viewManager'
import type { WallpaperManager } from '../wallpaper/wallpaperManager'
import type { WeatherManager } from '../weather/weatherManager'
import type { WindowEffectsController } from '../window/windowEffects'

export interface KioskControlFacadeDeps {
  app: App
  settingsStore: ConfigStore<AppSettings>
  servicesStore: ConfigStore<ServicesConfig>
  tlsTrustStore: TlsTrustStore
  lockScreenController: LockScreenController
  systemAdapter: SystemAdapter
  autoBrightnessController?: Pick<AutoBrightnessController, 'setEnabled'>
  displayPowerController?: DisplayPowerController
  updaterController: UpdaterController
  wallpaperManager: WallpaperManager
  weatherManager: WeatherManager
  viewManager: ViewManager
  effects: WindowEffectsController
  logger: AppLogger
  lowMemoryMode?: boolean
  resolveEffectiveMaxWarmViews?: (requested: number) => number
  getMainWindow: () => BrowserWindow | null
  getCurrentSettings: () => AppSettings
  setCurrentSettings: (settings: AppSettings) => void
  onRemoteNavigate?: (event: RemoteNavigateEvent) => void
  onRemoteToast?: (toast: RemoteToastPayload) => void
  onRemoteDataChanged?: (event: RemoteDataChangedEvent) => void
}

export class RemoteControlError extends Error {
  public readonly statusCode: number
  public readonly code: string

  constructor(statusCode: number, code: string, message: string) {
    super(message)
    this.statusCode = statusCode
    this.code = code
  }
}

export interface KioskControlFacade {
  getDeviceInfo(): { name: string; hostname: string; version: string; platform: string; arch: string }
  getSummary(): Promise<RemoteStatusSummary>
  openService(serviceId: string): { serviceId: string }
  goHome(): { serviceId: null }
  reloadActiveView(force?: boolean): { reloaded: boolean; serviceId: string | null }
  clearServiceSession(serviceId: string): Promise<ViewState | null>
  sendToast(input: RemoteNotifyInput): RemoteToastPayload
  getServices(): ServicesLoadResult
  validateServicesYaml(rawYaml: string): ServicesValidationResult
  saveServices(input: ServicesSaveInput): ServicesSaveResult
  resetServices(): ServicesSaveResult
  checkServicesHealth(): Promise<ServiceHealthMap>
  getHardwareState(): Promise<HardwareControlsState>
  setBrightness(percent: number): Promise<HardwareControlsState>
  setVolume(percent: number): Promise<HardwareControlsState>
  setMuted(muted: boolean): Promise<HardwareControlsState>
  blankScreen(): Promise<BlankScreenResult>
  wakeDisplay(): Promise<BlankScreenResult>
  startScreensaver(): Promise<DisplayPowerPublicState | null>
  getDisplayPowerState(): DisplayPowerPublicState | null
  lockNow(): ReturnType<LockScreenController['lockNow']>
  unlock(password: string): UnlockResult
  listInterfaces(): Promise<NetworkInterfaceInfo[]>
  scanWifi(iface?: string): Promise<WifiNetworkInfo[]>
  connectWifi(input: ConnectWifiInput): Promise<void>
  disconnectWifi(iface: string): Promise<void>
  applyIpConfig(input: ApplyIpConfigInput): Promise<void>
  getDiagnosticsReport(): DiagnosticsReport
  getFullLogs(maxLines?: number): string
  exportBackupBundle(): string
  importBackupBundle(rawJson: string): Promise<{
    importedServices: number
    importedTrustedHosts: number
    importedWallpapers: number
  }>
  getWallpaperState(): WallpaperPublicState
  uploadWallpaper(
    buffer: Buffer,
    fileName: string,
    target?: WallpaperTarget
  ): { entry: LocalWallpaperView; state: WallpaperPublicState }
  deleteWallpaper(id: string): WallpaperPublicState
  updateWallpaperSlot(input: UpdateWallpaperSlotInput): WallpaperPublicState
  listTrustedHosts(): TrustedHostEntry[]
  revokeTrustedHost(host: string): TrustedHostEntry[]
  powerAction(action: RemotePowerActionInput['action']): Promise<PowerActionResult | { action: string; message: string }>
}

export function createKioskControlFacade(deps: KioskControlFacadeDeps): KioskControlFacade {
  const {
    app,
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
    viewManager,
    effects,
    logger,
    lowMemoryMode = false,
    resolveEffectiveMaxWarmViews,
    getMainWindow,
    getCurrentSettings,
    setCurrentSettings,
    onRemoteNavigate,
    onRemoteToast,
    onRemoteDataChanged
  } = deps

  const capMaxWarmViews = resolveEffectiveMaxWarmViews ?? ((requested: number) => requested)

  const buildAppInfo = () => {
    const win = getMainWindow()
    return {
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      isElectron: true as const,
      userDataPath: app.getPath('userData'),
      isKiosk: win ? win.isKiosk() : false
    }
  }

  return {
    getDeviceInfo: () => ({
      name: app.getName(),
      hostname: os.hostname(),
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch
    }),

    getSummary: async () => {
      const loadedServices = servicesStore.load()
      const poolStatus = viewManager.getPoolStatus()
      const activeViewState = poolStatus.activeServiceId
        ? viewManager.getState(poolStatus.activeServiceId)
        : null
      const stats = await systemAdapter.getStats().catch(() => null)
      return {
        appInfo: buildAppInfo(),
        hostname: os.hostname(),
        lockState: lockScreenController.getPublicState(),
        poolStatus,
        activeViewState,
        stats,
        updaterState: updaterController.getState(),
        servicesStats: computeServicesStats(loadedServices.data),
        ...(displayPowerController ? { displayPower: displayPowerController.getPublicState() } : {})
      }
    },

    openService: (serviceId) => {
      const loaded = servicesStore.load()
      const exists = loaded.data.groups.some((g) => g.services.some((s) => s.id === serviceId))
      if (!exists) {
        throw new RemoteControlError(404, 'NOT_FOUND', `Service "${serviceId}" not found.`)
      }
      onRemoteNavigate?.({ serviceId })
      return { serviceId }
    },

    goHome: () => {
      onRemoteNavigate?.({ serviceId: null })
      return { serviceId: null }
    },

    reloadActiveView: (force = false) => {
      const pool = viewManager.getPoolStatus()
      if (pool.activeServiceId) {
        viewManager.navigate(pool.activeServiceId, force ? 'force-reload' : 'reload')
        return { reloaded: true, serviceId: pool.activeServiceId }
      }
      const win = getMainWindow()
      if (win && !win.isDestroyed()) {
        if (force) win.webContents.reloadIgnoringCache()
        else win.reload()
        return { reloaded: true, serviceId: null }
      }
      return { reloaded: false, serviceId: null }
    },

    clearServiceSession: async (serviceId) => viewManager.clearSession(serviceId),

    sendToast: (input) => {
      const toast: RemoteToastPayload = {
        id: `toast-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        title: input.title,
        message: input.message,
        tone: input.tone,
        durationMs: input.durationMs
      }
      onRemoteToast?.(toast)
      return toast
    },

    getServices: () => {
      const loaded = servicesStore.load()
      return {
        config: loaded.data,
        rawYaml: serializeServicesYaml(loaded.data),
        filePath: servicesStore.getFilePath(),
        recovered: loaded.recovered,
        recoveryMessage: loaded.error,
        stats: computeServicesStats(loaded.data)
      }
    },

    validateServicesYaml: (rawYaml) => validateServicesYaml(rawYaml),

    saveServices: (input) => {
      let configToSave: ServicesConfig
      if ('rawYaml' in input) {
        const validation = validateServicesYaml(input.rawYaml)
        if (!validation.valid || !validation.data) {
          throw new RemoteControlError(
            400,
            'VALIDATION_ERROR',
            validation.error ?? 'Invalid services YAML.'
          )
        }
        configToSave = validation.data
      } else {
        configToSave = input.config
      }
      const saved = servicesStore.save(configToSave, {
        backup: getCurrentSettings().backupOnSave
      })
      onRemoteDataChanged?.({ scope: 'services' })
      return {
        config: saved,
        rawYaml: serializeServicesYaml(saved),
        filePath: servicesStore.getFilePath(),
        stats: computeServicesStats(saved)
      }
    },

    resetServices: () => {
      const defaults = servicesStore.reset({ backup: getCurrentSettings().backupOnSave })
      onRemoteDataChanged?.({ scope: 'services' })
      return {
        config: defaults,
        rawYaml: serializeServicesYaml(defaults),
        filePath: servicesStore.getFilePath(),
        stats: computeServicesStats(defaults)
      }
    },

    checkServicesHealth: () => {
      const loaded = servicesStore.load()
      return checkServicesHealth(loaded.data, { tlsTrustStore })
    },

    getHardwareState: () => systemAdapter.getHardwareState(),

    setBrightness: async (percent) => {
      const current = getCurrentSettings()
      if (current.autoBrightness) {
        const updated = settingsStore.save(
          { ...current, autoBrightness: false },
          { backup: current.backupOnSave }
        )
        setCurrentSettings(updated)
        await autoBrightnessController?.setEnabled(false)
        onRemoteDataChanged?.({ scope: 'settings' })
      }
      displayPowerController?.notifyManualBrightnessSet()
      return systemAdapter.setBrightness(percent)
    },

    setVolume: (percent) => systemAdapter.setVolume(percent),

    setMuted: (muted) => systemAdapter.setMuted(muted),

    blankScreen: async () => {
      const result = await systemAdapter.blankScreen()
      displayPowerController?.markExternalBlank()
      return result
    },

    wakeDisplay: async () => {
      if (displayPowerController) {
        await displayPowerController.wake()
        return { dryRun: false, message: 'Display woken.' }
      }
      return systemAdapter.wakeScreen()
    },

    startScreensaver: async () => {
      if (!displayPowerController) return null
      return displayPowerController.startScreensaver()
    },

    getDisplayPowerState: () => displayPowerController?.getPublicState() ?? null,

    lockNow: () => lockScreenController.lockNow(),

    unlock: (password) => lockScreenController.unlock(password),

    listInterfaces: () => systemAdapter.listInterfaces(),

    scanWifi: (iface) => systemAdapter.scanWifi(iface),

    connectWifi: (input) => systemAdapter.connectWifi(input),

    disconnectWifi: (iface) => systemAdapter.disconnectWifi(iface),

    applyIpConfig: (input) => systemAdapter.applyIpConfig(input),

    getDiagnosticsReport: () => {
      const mem = process.memoryUsage()
      const toMb = (bytes: number): number => Math.round((bytes / (1024 * 1024)) * 10) / 10
      return {
        appInfo: buildAppInfo(),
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
        recentLogs: logger.readRecentLines(500)
      }
    },

    getFullLogs: (maxLines = 2000) => {
      const win = getMainWindow()
      const mem = process.memoryUsage()
      const toMb = (bytes: number): number => Math.round((bytes / (1024 * 1024)) * 10) / 10
      const logs = logger.readAllLogs(maxLines)
      return [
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
    },

    exportBackupBundle: () => {
      const loadedServices = servicesStore.load()
      const bundle = createConfigBundle({
        appSettings: getCurrentSettings(),
        servicesYaml: serializeServicesYaml(loadedServices.data),
        trustedHosts: tlsTrustStore.list(),
        wallpaperConfig: wallpaperManager.getConfig(),
        wallpaperAssets: wallpaperManager.exportLocalAssets(),
        weatherConfig: weatherManager.getConfig(),
        ...(displayPowerController ? { displayPowerConfig: displayPowerController.getConfig() } : {})
      })
      return JSON.stringify(bundle, null, 2)
    },

    importBackupBundle: async (rawJson) => {
      let parsedBundle
      try {
        parsedBundle = parseConfigBundle(rawJson)
      } catch (err) {
        throw new RemoteControlError(
          400,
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
      if (parsedBundle.displayPowerConfig && displayPowerController) {
        displayPowerController.replaceConfig(parsedBundle.displayPowerConfig)
      }
      const stats = computeServicesStats(savedServices)
      onRemoteDataChanged?.({ scope: 'all' })
      return {
        importedServices: stats.totalServices,
        importedTrustedHosts: savedHosts.length,
        importedWallpapers
      }
    },

    getWallpaperState: () => wallpaperManager.getPublicState(),

    uploadWallpaper: (buffer, fileName, target) => {
      try {
        return wallpaperManager.importLocalImageBuffer(buffer, fileName, target)
      } catch (err) {
        throw new RemoteControlError(
          400,
          'VALIDATION_ERROR',
          err instanceof Error ? err.message : 'Invalid wallpaper image.'
        )
      }
    },

    deleteWallpaper: (id) => wallpaperManager.deleteLocalImage(id),

    updateWallpaperSlot: (input) => wallpaperManager.updateSlot(input),

    listTrustedHosts: () => tlsTrustStore.list(),

    revokeTrustedHost: (host) => {
      const next = tlsTrustStore.revoke(host, { backup: getCurrentSettings().backupOnSave })
      onRemoteDataChanged?.({ scope: 'tls' })
      return next
    },

    powerAction: async (action) => {
      if (action === 'relaunch') {
        setTimeout(() => {
          app.relaunch()
          app.exit(0)
        }, 200)
        return { action, message: 'HomeOS is relaunching.' }
      }
      if (action === 'quit') {
        setTimeout(() => {
          app.quit()
        }, 200)
        return { action, message: 'HomeOS is shutting down.' }
      }
      return systemAdapter.powerAction(action)
    }
  }
}
