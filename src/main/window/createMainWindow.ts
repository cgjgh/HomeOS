import { join } from 'node:path'
import { BrowserWindow } from 'electron'
import { IPC_CHANNELS } from '@shared/channels'
import type { AppSettings } from '@shared/schemas'
import type { WindowEffectsController } from './windowEffects'

export interface CreateMainWindowOptions {
  settings: AppSettings
  effects: WindowEffectsController
  getCurrentSettings: () => AppSettings
}

export function createMainWindow(options: CreateMainWindowOptions): BrowserWindow {
  const { settings, effects, getCurrentSettings } = options

  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 540,
    show: false,
    frame: false,
    kiosk: settings.kioskMode,
    backgroundColor: settings.theme === 'light' ? '#f8fafc' : '#09090b',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false
    }
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.on('did-finish-load', () => {
    // Keys are invalidated whenever the document reloads
    effects.resetKeys()
    void effects.applyAll(mainWindow.webContents, getCurrentSettings()).catch(() => {
      // Window may be closing during rapid test teardown
    })
  })

  mainWindow.on('enter-full-screen', () => {
    if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.APP_FULLSCREEN_CHANGED, true)
    }
  })

  mainWindow.on('leave-full-screen', () => {
    if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.APP_FULLSCREEN_CHANGED, false)
    }
  })

  mainWindow.on('maximize', () => {
    if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.APP_WINDOW_MAXIMIZED_CHANGED, true)
    }
  })

  mainWindow.on('unmaximize', () => {
    if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.APP_WINDOW_MAXIMIZED_CHANGED, false)
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return mainWindow
}
