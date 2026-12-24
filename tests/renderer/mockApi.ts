import { vi } from 'vitest'
import type { HomeOsApi } from '@shared/api'
import { DEFAULT_APP_SETTINGS, type AppInfo, type AppSettings } from '@shared/schemas'

export const MOCK_APP_INFO: AppInfo = {
  name: 'homeos',
  version: '0.1.0',
  platform: 'win32',
  arch: 'x64',
  isElectron: true,
  userDataPath: 'C:\\mock\\homeos',
  isKiosk: false
}

export function createMockHomeOsApi(initialSettings: Partial<AppSettings> = {}) {
  const bootSettings: AppSettings = { ...DEFAULT_APP_SETTINGS, ...initialSettings }
  let current: AppSettings = { ...bootSettings }
  let fullscreen = false

  const api: HomeOsApi = {
    getAppInfo: vi.fn(async () => ({ ok: true as const, data: MOCK_APP_INFO })),
    loadSettings: vi.fn(async () => ({
      ok: true as const,
      data: { settings: { ...current }, recovered: false }
    })),
    updateSettings: vi.fn(async (patch) => {
      current = { ...current, ...patch }
      const restartReasons: ('kioskMode' | 'enableGpuAcceleration')[] = []
      if (current.kioskMode !== bootSettings.kioskMode) restartReasons.push('kioskMode')
      if (current.enableGpuAcceleration !== bootSettings.enableGpuAcceleration) {
        restartReasons.push('enableGpuAcceleration')
      }
      return {
        ok: true as const,
        data: {
          settings: { ...current },
          requiresRestart: restartReasons.length > 0,
          restartReasons
        }
      }
    }),
    resetSettings: vi.fn(async () => {
      current = { ...DEFAULT_APP_SETTINGS }
      return { ok: true as const, data: { ...current } }
    }),
    reload: vi.fn(async () => ({ ok: true as const, data: undefined })),
    forceReload: vi.fn(async () => ({ ok: true as const, data: undefined })),
    relaunch: vi.fn(async () => ({ ok: true as const, data: undefined })),
    quit: vi.fn(async () => ({ ok: true as const, data: undefined })),
    toggleFullscreen: vi.fn(async () => {
      fullscreen = !fullscreen
      return { ok: true as const, data: fullscreen }
    }),
    getFullscreen: vi.fn(async () => ({ ok: true as const, data: fullscreen })),
    onFullscreenChanged: vi.fn(() => () => undefined)
  }

  window.homeos = api
  return api
}
