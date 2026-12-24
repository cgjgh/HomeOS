import { create } from 'zustand'
import {
  DEFAULT_APP_SETTINGS,
  type AppInfo,
  type AppSettings,
  type RestartReason,
  type ThemeMode,
  type UpdateAppSettingsInput
} from '@shared/schemas'
import { getHomeOsApi } from '@/lib/homeosClient'

export type DialogId =
  | 'app-settings'
  | 'service-manager'
  | 'keyboard-settings'
  | 'network-settings'
  | 'power-controls'
  | null

export interface AppState {
  appInfo: AppInfo | null
  settings: AppSettings
  initialized: boolean
  loading: boolean
  error: string | null
  recoveredFromCorruption: boolean
  recoveryMessage: string | null
  isFullscreen: boolean
  requiresRestart: boolean
  restartReasons: RestartReason[]
  searchQuery: string
  activeDialog: DialogId

  initialize: () => Promise<void>
  updateSettings: (patch: UpdateAppSettingsInput) => Promise<boolean>
  resetSettings: () => Promise<boolean>
  toggleSidebar: () => Promise<boolean>
  toggleTheme: () => Promise<boolean>
  setSearchQuery: (query: string) => void
  openDialog: (dialog: Exclude<DialogId, null>) => void
  closeDialog: () => void
  toggleFullscreen: () => Promise<void>
  setFullscreen: (isFullscreen: boolean) => void
  clearError: () => void
}

export function resolveTheme(theme: ThemeMode): 'dark' | 'light' {
  if (theme === 'dark' || theme === 'light') return theme
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  }
  return 'dark'
}

export const useAppStore = create<AppState>((set, get) => ({
  appInfo: null,
  settings: { ...DEFAULT_APP_SETTINGS },
  initialized: false,
  loading: false,
  error: null,
  recoveredFromCorruption: false,
  recoveryMessage: null,
  isFullscreen: false,
  requiresRestart: false,
  restartReasons: [],
  searchQuery: '',
  activeDialog: null,

  initialize: async () => {
    set({ loading: true, error: null })
    try {
      const api = getHomeOsApi()
      const [infoRes, settingsRes, fullscreenRes] = await Promise.all([
        api.getAppInfo(),
        api.loadSettings(),
        api.getFullscreen()
      ])

      if (!infoRes.ok) {
        set({ loading: false, initialized: true, error: infoRes.error.message })
        return
      }
      if (!settingsRes.ok) {
        set({ loading: false, initialized: true, error: settingsRes.error.message })
        return
      }

      set({
        appInfo: infoRes.data,
        settings: settingsRes.data.settings,
        recoveredFromCorruption: settingsRes.data.recovered,
        recoveryMessage: settingsRes.data.recoveryMessage ?? null,
        isFullscreen: fullscreenRes.ok ? fullscreenRes.data : false,
        initialized: true,
        loading: false
      })
    } catch (error) {
      set({
        loading: false,
        initialized: true,
        error: error instanceof Error ? error.message : 'Failed to initialize HomeOS'
      })
    }
  },

  updateSettings: async (patch) => {
    try {
      const api = getHomeOsApi()
      const result = await api.updateSettings(patch)
      if (!result.ok) {
        set({ error: result.error.message })
        return false
      }

      set({
        settings: result.data.settings,
        requiresRestart: result.data.requiresRestart,
        restartReasons: result.data.restartReasons,
        error: null
      })
      return true
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to update settings'
      })
      return false
    }
  },

  resetSettings: async () => {
    try {
      const api = getHomeOsApi()
      const result = await api.resetSettings()
      if (!result.ok) {
        set({ error: result.error.message })
        return false
      }

      set({
        settings: result.data,
        requiresRestart: false,
        restartReasons: [],
        recoveredFromCorruption: false,
        recoveryMessage: null,
        error: null
      })
      return true
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to reset settings'
      })
      return false
    }
  },

  toggleSidebar: async () => {
    const current = get().settings.sidebarCollapsed
    return get().updateSettings({ sidebarCollapsed: !current })
  },

  toggleTheme: async () => {
    const effective = resolveTheme(get().settings.theme)
    const next: ThemeMode = effective === 'dark' ? 'light' : 'dark'
    return get().updateSettings({ theme: next })
  },

  setSearchQuery: (query) => set({ searchQuery: query }),
  openDialog: (dialog) => set({ activeDialog: dialog }),
  closeDialog: () => set({ activeDialog: null }),

  toggleFullscreen: async () => {
    try {
      const api = getHomeOsApi()
      const result = await api.toggleFullscreen()
      if (result.ok) {
        set({ isFullscreen: result.data })
      } else {
        set({ error: result.error.message })
      }
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to toggle fullscreen'
      })
    }
  },

  setFullscreen: (isFullscreen) => set({ isFullscreen }),
  clearError: () => set({ error: null })
}))
