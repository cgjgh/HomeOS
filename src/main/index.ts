import { join } from 'node:path'
import { app, BrowserWindow, ipcMain } from 'electron'
import { AppSettingsSchema, DEFAULT_APP_SETTINGS, type AppSettings } from '@shared/schemas'
import { ConfigStore } from './config/configStore'
import { registerIpcHandlers } from './ipc/registerHandlers'
import { createServicesStore } from './services/servicesStore'
import { createMainWindow } from './window/createMainWindow'
import { WindowEffectsController } from './window/windowEffects'

// Support isolated userData directory for automated tests and portable runs
const customUserDataDir = process.env.HOMEOS_USER_DATA_DIR
if (customUserDataDir) {
  app.setPath('userData', customUserDataDir)
}

const isTestMode = process.env.HOMEOS_TEST_MODE === '1'

const settingsStore = new ConfigStore<AppSettings>({
  filePath: join(app.getPath('userData'), 'config', 'app-settings.json'),
  format: 'json',
  schema: AppSettingsSchema,
  defaults: DEFAULT_APP_SETTINGS,
  maxBackups: 10
})

const servicesStore = createServicesStore(app.getPath('userData'), 10)

// Load settings synchronously BEFORE app ready so GPU flag takes effect
const initialLoad = settingsStore.load()
const bootSettings: AppSettings = { ...initialLoad.data }
let currentSettings: AppSettings = { ...initialLoad.data }
let initialRecoveryConsumed = false

if (!bootSettings.enableGpuAcceleration) {
  app.disableHardwareAcceleration()
}

let mainWindow: BrowserWindow | null = null
const effects = new WindowEffectsController()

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
    registerIpcHandlers({
      app,
      ipcMain,
      settingsStore,
      servicesStore,
      effects,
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

    mainWindow.on('closed', () => {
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
