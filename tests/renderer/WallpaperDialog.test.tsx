import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { App } from '@/App'
import { useAppStore } from '@/stores/useAppStore'
import { useLockStore } from '@/stores/useLockStore'
import { INITIAL_WALLPAPER_STATE, useWallpaperStore } from '@/stores/useWallpaperStore'
import { createMockHomeOsApi } from './mockApi'

describe('WallpaperDialog & WallpaperLayer', () => {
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
    useLockStore.setState({
      isEnabled: false,
      hasPassword: false,
      isLocked: false,
      timeoutMs: 300_000,
      lockOnSuspend: true,
      protectAdminActions: false,
      pinPadMode: false,
      failedAttempts: 0,
      lockoutUntil: null,
      initialized: false,
      loading: false,
      error: null
    })
    useWallpaperStore.setState({
      ...structuredClone(INITIAL_WALLPAPER_STATE),
      initialized: false,
      loading: false,
      error: null
    })
  })

  it('opens from Dashboard, applies a preset, uploads local image, and configures online wallpaper', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Wallpaper' }))
    const dialog = await screen.findByTestId('wallpaper-dialog')

    // Select Presets mode and pick Aurora Borealis
    await user.click(within(dialog).getByRole('button', { name: 'Presets' }))
    await user.click(within(dialog).getByRole('button', { name: 'Aurora Borealis' }))

    await waitFor(() => {
      expect(screen.getByTestId('homeos-shell')).toHaveAttribute('data-has-wallpaper', 'true')
      expect(screen.getByTestId('homescreen-wallpaper')).toHaveAttribute(
        'data-wallpaper-source',
        'aurora-borealis'
      )
    })

    // Upload local image
    await user.click(within(dialog).getByRole('button', { name: 'My Images' }))
    await user.click(within(dialog).getByRole('button', { name: 'Upload Image' }))
    await waitFor(() => {
      expect(api.importWallpaperImage).toHaveBeenCalledWith('homescreen', undefined)
      expect(within(dialog).getByTestId('wallpaper-local-grid')).toBeInTheDocument()
      expect(screen.getByTestId('homescreen-wallpaper')).toHaveAttribute(
        'data-wallpaper-mode',
        'local'
      )
    })

    // Configure online wallpaper
    await user.click(within(dialog).getByRole('button', { name: 'Online' }))
    await waitFor(() => {
      expect(api.refreshOnlineWallpaper).toHaveBeenCalledWith('homescreen')
      expect(screen.getByTestId('homescreen-wallpaper')).toHaveAttribute(
        'data-wallpaper-mode',
        'online'
      )
    })

    await user.selectOptions(within(dialog).getByLabelText('Auto-update interval'), '1h')
    await waitFor(() => {
      expect(api.updateWallpaperSlot).toHaveBeenCalledWith({
        target: 'homescreen',
        refreshInterval: '1h'
      })
    })
  })

  it('opens from App Settings and mirrors homescreen wallpaper onto Lockscreen', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'App Settings' }))
    await user.click(await screen.findByRole('button', { name: 'Customize Wallpaper' }))

    const dialog = await screen.findByTestId('wallpaper-dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Presets' }))
    await user.click(within(dialog).getByRole('button', { name: 'Sunset Ridge' }))

    // Switch to Lockscreen tab and mirror homescreen
    await user.click(within(dialog).getByRole('tab', { name: 'Lockscreen' }))
    await user.click(within(dialog).getByLabelText('Use Same Wallpaper as Homescreen'))
    await user.click(within(dialog).getByRole('button', { name: 'Done' }))

    // Simulate locked screen
    act(() => {
      useLockStore.setState({ isLocked: true })
    })
    const lockOverlay = await screen.findByTestId('lock-screen-overlay')
    expect(lockOverlay).toHaveAttribute('data-has-wallpaper', 'true')
    expect(within(lockOverlay).getByTestId('lockscreen-wallpaper')).toHaveAttribute(
      'data-wallpaper-source',
      'sunset-ridge'
    )
  })
})
