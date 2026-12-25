import { create } from 'zustand'
import {
  DEFAULT_APP_SETTINGS,
  type AppInfo,
  type AppSettings,
  type RestartReason,
  type ThemeMode,
  type UpdateAppSettingsInput
} from '@shared/schemas'
import type { RemoteToastPayload } from '@shared/remoteSchemas'
import { getHomeOsApi } from '@/lib/homeosClient'
import { useLockStore } from './useLockStore'

export type DialogId =
  | 'app-settings'
  | 'service-manager'
  | 'keyboard-settings'
  | 'network-settings'
  | 'power-controls'
  | 'hardware-controls'
  | 'wallpaper-settings'
  | 'weather-settings'
  | null

export type OpenDialogId = Exclude<DialogId, null>

export interface PendingProtectedAction {
  description: string
  run: () => void | Promise<void>
}

export const DIALOG_TITLES: Record<OpenDialogId, string> = {
  'app-settings': 'Settings',
  'service-manager': 'Manage Services',
  'keyboard-settings': 'Virtual Keyboard',
  'network-settings': 'Network',
  'power-controls': 'Power',
  'hardware-controls': 'Display & Audio',
  'wallpaper-settings': 'Wallpaper',
  'weather-settings': 'Weather'
}

export interface AppState {
  appInfo: AppInfo | null
  settings: AppSettings
  initialized: boolean
  loading: boolean
  error: string | null
  recoveredFromCorruption: boolean
  recoveryMessage: string | null
  isFullscreen: boolean
  isMaximized: boolean
  zenMode: boolean
  requiresRestart: boolean
  restartReasons: RestartReason[]
  searchQuery: string
  activeDialog: DialogId
  /** Dialog to return to when the active (child) dialog is dismissed. */
  dialogParent: OpenDialogId | null
  pendingProtectedDialog: Exclude<DialogId, null> | null
  pendingProtectedAction: PendingProtectedAction | null
  remoteToasts: RemoteToastPayload[]

  initialize: () => Promise<void>
  updateSettings: (patch: UpdateAppSettingsInput) => Promise<boolean>
  resetSettings: () => Promise<boolean>
  toggleSidebar: () => Promise<boolean>
  toggleTheme: () => Promise<boolean>
  setSearchQuery: (query: string) => void
  openDialog: (dialog: Exclude<DialogId, null>) => void
  /** Open a dialog on top of the current one; dismissing it returns to the current dialog. */
  openSubDialog: (dialog: OpenDialogId) => void
  requestProtectedDialog: (dialog: Exclude<DialogId, null>) => void
  requestProtectedAction: (description: string, run: () => void | Promise<void>) => void
  resolveProtectedDialog: () => void
  cancelProtectedDialog: () => void
  /** Dismiss the active dialog, returning to its parent dialog if it has one. */
  closeDialog: () => void
  /** Dismiss every dialog, including any parent. */
  closeAllDialogs: () => void
  toggleFullscreen: () => Promise<void>
  setFullscreen: (isFullscreen: boolean) => void
  minimizeWindow: () => Promise<void>
  toggleMaximizeWindow: () => Promise<void>
  setMaximized: (isMaximized: boolean) => void
  setZenMode: (zenMode: boolean) => void
  toggleZenMode: () => void
  pushRemoteToast: (toast: RemoteToastPayload) => void
  dismissRemoteToast: (id: string) => void
  clearError: () => void
}

export function resolveTheme(theme: ThemeMode): 'dark' | 'light' {
  if (theme === 'dark' || theme === 'light') return theme
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  }
  return 'dark'
}

function isAdminGateRequired(): boolean {
  const lock = useLockStore.getState()
  if (!lock.protectAdminActions || !lock.hasPassword) return false
  if (lock.adminUnlockedUntil !== null && lock.adminUnlockedUntil > Date.now()) {
    return false
  }
  return true
}

function maybeRevokeSingleUseAdminSession(): void {
  const lock = useLockStore.getState()
  if (lock.protectAdminActions && lock.hasPassword && lock.adminUnlockedUntil === null) {
    void lock.lockAdmin()
  }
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
  isMaximized: false,
  zenMode: false,
  requiresRestart: false,
  restartReasons: [],
  searchQuery: '',
  activeDialog: null,
  dialogParent: null,
  pendingProtectedDialog: null,
  pendingProtectedAction: null,
  remoteToasts: [],

  initialize: async () => {
    set({ loading: true, error: null })
    try {
      const api = getHomeOsApi()
      const [infoRes, settingsRes, fullscreenRes, maximizedRes] = await Promise.all([
        api.getAppInfo(),
        api.loadSettings(),
        api.getFullscreen(),
        api.getWindowMaximized()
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
        isMaximized: maximizedRes.ok ? maximizedRes.data : false,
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
  openDialog: (dialog) =>
    set({
      activeDialog: dialog,
      dialogParent: null,
      pendingProtectedDialog: null,
      pendingProtectedAction: null
    }),
  openSubDialog: (dialog) =>
    set((state) => ({
      activeDialog: dialog,
      dialogParent: state.activeDialog && state.activeDialog !== dialog ? state.activeDialog : null,
      pendingProtectedDialog: null,
      pendingProtectedAction: null
    })),
  requestProtectedDialog: (dialog) => {
    if (isAdminGateRequired()) {
      set({ pendingProtectedDialog: dialog, pendingProtectedAction: null })
      return
    }
    set({
      activeDialog: dialog,
      dialogParent: null,
      pendingProtectedDialog: null,
      pendingProtectedAction: null
    })
  },
  requestProtectedAction: (description, run) => {
    if (isAdminGateRequired()) {
      set({ pendingProtectedAction: { description, run }, pendingProtectedDialog: null })
      return
    }
    void Promise.resolve(run())
  },
  resolveProtectedDialog: () => {
    const pendingDialog = get().pendingProtectedDialog
    const pendingAction = get().pendingProtectedAction
    if (pendingDialog) {
      set({
        activeDialog: pendingDialog,
        dialogParent: null,
        pendingProtectedDialog: null,
        pendingProtectedAction: null
      })
      return
    }
    if (pendingAction) {
      set({ pendingProtectedDialog: null, pendingProtectedAction: null })
      void Promise.resolve(pendingAction.run()).finally(() => {
        if (useLockStore.getState().adminSessionTimeoutMs === 0 && get().activeDialog === null) {
          void useLockStore.getState().lockAdmin()
        }
      })
      return
    }
    set({ pendingProtectedDialog: null, pendingProtectedAction: null })
  },
  cancelProtectedDialog: () =>
    set({ pendingProtectedDialog: null, pendingProtectedAction: null }),
  closeDialog: () => {
    const parent = get().dialogParent
    if (parent) {
      set({ activeDialog: parent, dialogParent: null })
      return
    }
    const hadActive = get().activeDialog !== null
    set({ activeDialog: null, dialogParent: null })
    if (hadActive) {
      maybeRevokeSingleUseAdminSession()
    }
  },
  closeAllDialogs: () => {
    const hadActive = get().activeDialog !== null
    set({ activeDialog: null, dialogParent: null })
    if (hadActive) {
      maybeRevokeSingleUseAdminSession()
    }
  },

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
  minimizeWindow: async () => {
    try {
      await getHomeOsApi().minimizeWindow()
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Failed to minimize window' })
    }
  },
  toggleMaximizeWindow: async () => {
    try {
      const result = await getHomeOsApi().toggleMaximizeWindow()
      if (result.ok) {
        set({ isMaximized: result.data })
      }
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Failed to toggle maximize window' })
    }
  },
  setMaximized: (isMaximized) => set({ isMaximized }),
  setZenMode: (zenMode) => set({ zenMode }),
  toggleZenMode: () => set((state) => ({ zenMode: !state.zenMode })),
  pushRemoteToast: (toast) =>
    set((state) => ({
      remoteToasts: [toast, ...state.remoteToasts.filter((t) => t.id !== toast.id)].slice(0, 3)
    })),
  dismissRemoteToast: (id) =>
    set((state) => ({
      remoteToasts: state.remoteToasts.filter((t) => t.id !== id)
    })),
  clearError: () => set({ error: null })
}))
