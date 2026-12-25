import { join } from 'node:path'
import { totalmem } from 'node:os'
import { app, BrowserWindow, ipcMain, powerMonitor, protocol } from 'electron'
import { IPC_CHANNELS } from '@shared/channels'
import { VIEW_INPUT_CHANNELS } from '@shared/viewInputChannels'
import { AppSettingsSchema, DEFAULT_APP_SETTINGS, type AppSettings } from '@shared/schemas'
import { WALLPAPER_MEDIA_SCHEME } from '@shared/wallpaperSchemas'
import { ConfigStore } from './config/configStore'
import { registerIpcHandlers } from './ipc/registerHandlers'
import { createAppLogger } from './logging/logger'
import { createLockScreenController } from './security/lockScreenController'
import { createTlsTrustStore } from './security/tlsTrustStore'
import { createServicesStore } from './services/servicesStore'
import { AutoBrightnessController } from './system/autoBrightnessController'
import { DisplayPowerController } from './system/displayPowerController'
import { createSystemAdapter } from './system/createSystemAdapter'
import {
  applyRuntimeProfileSwitches,
  LOW_MEMORY_MAX_WARM_VIEWS,
  resolveRuntimeProfile
} from './system/runtimeProfile'
import { createElectronUpdaterBackend, UpdaterController } from './updater/updaterController'
import { createElectronViewFactory, ViewManager } from './views/viewManager'
import { createWallpaperManager } from './wallpaper/wallpaperManager'
import { registerWallpaperProtocol } from './wallpaper/wallpaperProtocol'
import { createEndpointsFromBaseUrl } from './weather/weatherClient'
import { createWeatherManager } from './weather/weatherManager'
import { createKioskControlFacade } from './remote/kioskControlFacade'
import { MqttBridgeManager } from './remote/mqttBridgeManager'
import { RemoteAccessManager } from './remote/remoteAccessManager'
import { createMainWindow } from './window/createMainWindow'
import { WindowEffectsController } from './window/windowEffects'

protocol.registerSchemesAsPrivileged([
  {
    scheme: WALLPAPER_MEDIA_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true
    }
  }
])

// Support isolated userData directory for automated tests and portable runs
const customUserDataDir = process.env.HOMEOS_USER_DATA_DIR
if (customUserDataDir) {
  app.setPath('userData', customUserDataDir)
}

const isTestMode = process.env.HOMEOS_TEST_MODE === '1'
const logger = createAppLogger(app.getPath('userData'))

process.on('uncaughtException', (err) => {
  logger.error(`Uncaught exception: ${err.stack ?? err.message}`)
})

process.on('unhandledRejection', (reason) => {
  logger.error(`Unhandled rejection: ${reason instanceof Error ? (reason.stack ?? reason.message) : String(reason)}`)
})

const settingsStore = new ConfigStore<AppSettings>({
  filePath: join(app.getPath('userData'), 'config', 'app-settings.json'),
  format: 'json',
  schema: AppSettingsSchema,
  defaults: DEFAULT_APP_SETTINGS,
  maxBackups: 10
})

const servicesStore = createServicesStore(app.getPath('userData'), 10)
const tlsTrustStore = createTlsTrustStore(app.getPath('userData'), 10)

// Load settings synchronously BEFORE app ready so GPU flag takes effect
const initialLoad = settingsStore.load()
const bootSettings: AppSettings = { ...initialLoad.data }
let currentSettings: AppSettings = { ...initialLoad.data }
let initialRecoveryConsumed = false
tlsTrustStore.load()

if (!bootSettings.enableGpuAcceleration) {
  app.disableHardwareAcceleration()
}

const runtimeProfile = resolveRuntimeProfile({
  envValue: process.env.HOMEOS_LOW_MEMORY,
  totalMemoryBytes: totalmem(),
  configuredMaxWarmViews: bootSettings.maxWarmViews,
  platform: process.platform
})
applyRuntimeProfileSwitches(app.commandLine, runtimeProfile)

let mainWindow: BrowserWindow | null = null
let mqttBridgeManagerRef: MqttBridgeManager | null = null
const effects = new WindowEffectsController()
const systemAdapter = createSystemAdapter({ dryRunPower: isTestMode })
const autoBrightnessController = new AutoBrightnessController({
  readAmbientLight: () => systemAdapter.readAmbientLight(),
  applyBrightness: async (percent) => {
    await systemAdapter.setBrightness(percent)
  },
  onLog: (level, message) => {
    logger[level](message)
  }
})

const displayPowerController = new DisplayPowerController({
  userDataDir: app.getPath('userData'),
  systemAdapter,
  autoBrightnessController,
  getSystemIdleTimeSeconds: () => powerMonitor.getSystemIdleTime(),
  useSystemIdleTime: !isTestMode,
  shouldBackup: () => currentSettings.backupOnSave,
  onStateChanged: (state) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.DISPLAY_POWER_STATE_CHANGED, state)
    }
    mqttBridgeManagerRef?.refreshIfConnected(false)
  },
  onLog: (level, message) => {
    logger[level](message)
  }
})
displayPowerController.load()

const updaterController = new UpdaterController({
  currentVersion: app.getVersion(),
  isPackaged: app.isPackaged,
  allowPrerelease: bootSettings.allowPrereleaseUpdates,
  updateToken: process.env.HOMEOS_UPDATE_TOKEN || process.env.GH_TOKEN,
  backend: app.isPackaged ? createElectronUpdaterBackend() : undefined,
  onStateChanged: (state) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.UPDATER_STATE_CHANGED, state)
    }
  },
  onLog: (level, message) => {
    logger[level](message)
  }
})

const lockScreenController = createLockScreenController(app.getPath('userData'), {
  getSystemIdleTimeSeconds: () => powerMonitor.getSystemIdleTime(),
  useSystemIdleTime: !isTestMode,
  shouldBackup: () => currentSettings.backupOnSave,
  onStateChanged: (state) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.LOCK_STATE_CHANGED, state)
    }
    mqttBridgeManagerRef?.refreshIfConnected(false)
  }
})
lockScreenController.load()

const wallpaperManager = createWallpaperManager(app.getPath('userData'), {
  shouldBackup: () => currentSettings.backupOnSave,
  isTestMode,
  onStateChanged: (state) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.WALLPAPER_STATE_CHANGED, state)
    }
  },
  onLog: (level, message) => {
    logger[level](message)
  }
})
wallpaperManager.load()

const weatherManager = createWeatherManager(app.getPath('userData'), {
  shouldBackup: () => currentSettings.backupOnSave,
  isTestMode,
  endpoints:
    isTestMode && process.env.HOMEOS_WEATHER_API_BASE
      ? createEndpointsFromBaseUrl(process.env.HOMEOS_WEATHER_API_BASE)
      : undefined,
  onStateChanged: (state) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.WEATHER_STATE_CHANGED, state)
    }
  },
  onLog: (level, message) => {
    logger[level](message)
  }
})
weatherManager.load()

const viewManager = new ViewManager({
  maxWarmViews: runtimeProfile.effectiveMaxWarmViews,
  tlsTrustStore,
  initialEffects: {
    showCursor: bootSettings.showCursor,
    reducedMotion: bootSettings.reducedMotion
  },
  createView: createElectronViewFactory(
    () => mainWindow,
    (level, message) => {
      logger[level](message)
    }
  ),
  onStateChanged: (state) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.VIEWS_STATE_CHANGED, state)
    }
  },
  onLog: (level, message) => {
    logger[level](message)
  }
})

const remoteFacade = createKioskControlFacade({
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
  lowMemoryMode: runtimeProfile.lowMemoryMode,
  resolveEffectiveMaxWarmViews: (requested) =>
    runtimeProfile.lowMemoryMode ? Math.min(requested, LOW_MEMORY_MAX_WARM_VIEWS) : requested,
  getMainWindow: () => mainWindow,
  getCurrentSettings: () => currentSettings,
  setCurrentSettings: (settings) => {
    currentSettings = settings
  },
  onRemoteNavigate: (event) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.REMOTE_NAVIGATE, event)
    }
  },
  onRemoteToast: (toast) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.REMOTE_TOAST, toast)
    }
  },
  onRemoteDataChanged: (event) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.REMOTE_DATA_CHANGED, event)
    }
    if (event.scope === 'services' || event.scope === 'all') {
      mqttBridgeManagerRef?.refreshIfConnected(true)
    }
  }
})

const remoteAccessManager = new RemoteAccessManager({
  userDataDir: app.getPath('userData'),
  facade: remoteFacade,
  lockScreenController,
  isTestMode,
  shouldBackup: () => currentSettings.backupOnSave,
  onStateChanged: (state) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.REMOTE_STATE_CHANGED, state)
    }
  },
  onLog: (level, message) => {
    logger[level](message)
  }
})

const mqttBridgeManager = new MqttBridgeManager({
  userDataDir: app.getPath('userData'),
  facade: remoteFacade,
  isTestMode,
  shouldBackup: () => currentSettings.backupOnSave,
  onStateChanged: (state) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.MQTT_STATE_CHANGED, state)
    }
  },
  onLog: (level, message) => {
    logger[level](message)
  }
})
mqttBridgeManagerRef = mqttBridgeManager

// Scoped TLS verification: NEVER disable cert validation globally.
// Only allow explicitly trusted (host + fingerprint) certs inside managed WebContentsViews.
app.on('certificate-error', (event, webContents, url, error, certificate, callback) => {
  if (!viewManager.ownsWebContents(webContents.id)) {
    callback(false)
    return
  }

  event.preventDefault()
  const allowed = viewManager.handleCertificateError(webContents.id, url, error, certificate)
  callback(allowed)
})

const shouldLockSingleInstance = !isTestMode
const gotSingleInstanceLock = shouldLockSingleInstance ? app.requestSingleInstanceLock() : true

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  if (shouldLockSingleInstance) {
    app.on('second-instance', () => {
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore()
        mainWindow.focus()
      }
    })
  }

  app.whenReady().then(() => {
    logger.info(`HomeOS v${app.getVersion()} starting (${process.platform}/${process.arch})`)
    if (runtimeProfile.lowMemoryMode) {
      logger.info(
        `Low-memory mode active (reason=${runtimeProfile.lowMemoryReason}, ram=${runtimeProfile.totalMemoryMb}MB, maxWarmViews=${runtimeProfile.effectiveMaxWarmViews})`
      )
    }
    registerWallpaperProtocol(wallpaperManager.getWallpapersDir())
    // Forward focus/blur events strictly from the currently active managed WebContentsView
    ipcMain.on(VIEW_INPUT_CHANNELS.FOCUS, (event, payload: { inputType?: unknown } | undefined) => {
      const serviceId = viewManager.getServiceIdForWebContents(event.sender.id)
      if (!serviceId || !viewManager.isActiveService(serviceId)) return
      if (!mainWindow || mainWindow.isDestroyed()) return
      const inputType = payload?.inputType === 'numeric' ? 'numeric' : 'text'
      mainWindow.webContents.send(IPC_CHANNELS.KEYBOARD_VIEW_FOCUS, { serviceId, inputType })
    })

    ipcMain.on(VIEW_INPUT_CHANNELS.BLUR, (event) => {
      const serviceId = viewManager.getServiceIdForWebContents(event.sender.id)
      if (!serviceId || !viewManager.isActiveService(serviceId)) return
      if (!mainWindow || mainWindow.isDestroyed()) return
      mainWindow.webContents.send(IPC_CHANNELS.KEYBOARD_VIEW_BLUR, { serviceId })
    })

    ipcMain.on(IPC_CHANNELS.LOCK_REPORT_ACTIVITY, () => {
      lockScreenController.reportActivity()
      displayPowerController.reportActivity()
    })

    powerMonitor.on('suspend', () => {
      lockScreenController.handleSystemSuspend()
    })

    registerIpcHandlers({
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
      isTestMode,
      lowMemoryMode: runtimeProfile.lowMemoryMode,
      resolveEffectiveMaxWarmViews: (requested) =>
        runtimeProfile.lowMemoryMode ? Math.min(requested, LOW_MEMORY_MAX_WARM_VIEWS) : requested,
      getMainWindow: () => mainWindow,
      getBootSettings: () => bootSettings,
      getInitialLoadRecovery: () => {
        if (initialRecoveryConsumed) return { recovered: false }
        initialRecoveryConsumed = true
        return { recovered: initialLoad.recovered, error: initialLoad.error }
      },
      getCurrentSettings: () => currentSettings,
      setCurrentSettings: (settings) => {
        currentSettings = settings
      }
    })

    mainWindow = createMainWindow({
      settings: bootSettings,
      effects,
      getCurrentSettings: () => currentSettings
    })

    if (app.isPackaged && !isTestMode && bootSettings.autoCheckUpdates) {
      updaterController.startPeriodicChecks()
    }

    if (bootSettings.autoBrightness && !isTestMode) {
      void autoBrightnessController.setEnabled(true)
    }

    void remoteAccessManager.load()
    mqttBridgeManager.load()

    mainWindow.on('closed', () => {
      viewManager.destroyAll()
      lockScreenController.dispose()
      updaterController.dispose()
      wallpaperManager.dispose()
      weatherManager.dispose()
      autoBrightnessController.dispose()
      displayPowerController.dispose()
      void remoteAccessManager.dispose()
      mqttBridgeManager.dispose()
      mainWindow = null
    })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow({
          settings: currentSettings,
          effects,
          getCurrentSettings: () => currentSettings
        })
      } else {
        mainWindow?.show()
      }
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
