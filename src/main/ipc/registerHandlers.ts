import type { App, BrowserWindow, IpcMain } from 'electron'
import { IPC_CHANNELS } from '@shared/channels'
import {
  UpdateAppSettingsInputSchema,
  type AppInfo,
  type AppSettings,
  type SettingsLoadResult,
  type SettingsUpdateResult
} from '@shared/schemas'
import type { ConfigStore } from '../config/configStore'
import type { WindowEffectsController } from '../window/windowEffects'
import { computeRestartRequirements, registerIpcHandler } from './ipcRouter'

export interface RegisterHandlersDeps {
  app: App
  ipcMain: IpcMain
  settingsStore: ConfigStore<AppSettings>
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

    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      await effects.applyAll(win.webContents, defaults)
    }

    return defaults
  })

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
