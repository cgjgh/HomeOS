import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS } from '@shared/channels'
import type { HomeOsApi } from '@shared/api'
import type { UpdateAppSettingsInput } from '@shared/schemas'
import type { ServicesSaveInput } from '@shared/servicesSchemas'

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
  }
}

contextBridge.exposeInMainWorld('homeos', homeOsApi)
