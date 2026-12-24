import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { useAppStore } from '@/stores/useAppStore'
import { createMockHomeOsApi, MOCK_APP_INFO } from './mockApi'

describe('useAppStore', () => {
  beforeEach(() => {
    useAppStore.setState({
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
      activeDialog: null
    })
  })

  it('initializes appInfo, settings, and fullscreen state', async () => {
    createMockHomeOsApi({ theme: 'light', sidebarCollapsed: true })
    await useAppStore.getState().initialize()

    const state = useAppStore.getState()
    expect(state.initialized).toBe(true)
    expect(state.appInfo).toEqual(MOCK_APP_INFO)
    expect(state.settings.theme).toBe('light')
    expect(state.settings.sidebarCollapsed).toBe(true)
    expect(state.error).toBeNull()
  })

  it('persists updates and tracks restart requirements', async () => {
    const api = createMockHomeOsApi()
    await useAppStore.getState().initialize()

    const ok = await useAppStore.getState().updateSettings({ kioskMode: true })
    expect(ok).toBe(true)
    expect(api.updateSettings).toHaveBeenCalledWith({ kioskMode: true })
    expect(useAppStore.getState().requiresRestart).toBe(true)
    expect(useAppStore.getState().restartReasons).toEqual(['kioskMode'])
  })

  it('toggles theme and sidebar', async () => {
    createMockHomeOsApi({ theme: 'dark', sidebarCollapsed: false })
    await useAppStore.getState().initialize()

    await useAppStore.getState().toggleTheme()
    expect(useAppStore.getState().settings.theme).toBe('light')

    await useAppStore.getState().toggleSidebar()
    expect(useAppStore.getState().settings.sidebarCollapsed).toBe(true)
  })

  it('resets settings and clears restart flag', async () => {
    createMockHomeOsApi({ theme: 'light' })
    await useAppStore.getState().initialize()
    await useAppStore.getState().updateSettings({ kioskMode: true })

    const ok = await useAppStore.getState().resetSettings()
    expect(ok).toBe(true)
    expect(useAppStore.getState().settings).toEqual(DEFAULT_APP_SETTINGS)
    expect(useAppStore.getState().requiresRestart).toBe(false)
  })

  it('captures IPC error responses without throwing', async () => {
    const api = createMockHomeOsApi()
    vi.mocked(api.updateSettings).mockResolvedValueOnce({
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'Bad value' }
    })

    await useAppStore.getState().initialize()
    const ok = await useAppStore.getState().updateSettings({ reducedMotion: true })

    expect(ok).toBe(false)
    expect(useAppStore.getState().error).toBe('Bad value')
  })

  it('tracks dialogParent for sub-dialogs and returns to parent on closeDialog', () => {
    useAppStore.getState().openDialog('app-settings')
    expect(useAppStore.getState().activeDialog).toBe('app-settings')
    expect(useAppStore.getState().dialogParent).toBeNull()

    useAppStore.getState().openSubDialog('wallpaper-settings')
    expect(useAppStore.getState().activeDialog).toBe('wallpaper-settings')
    expect(useAppStore.getState().dialogParent).toBe('app-settings')

    useAppStore.getState().closeDialog()
    expect(useAppStore.getState().activeDialog).toBe('app-settings')
    expect(useAppStore.getState().dialogParent).toBeNull()

    useAppStore.getState().openSubDialog('network-settings')
    useAppStore.getState().closeAllDialogs()
    expect(useAppStore.getState().activeDialog).toBeNull()
    expect(useAppStore.getState().dialogParent).toBeNull()
  })
})
