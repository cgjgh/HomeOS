import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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

    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    const settingsDialog = await screen.findByTestId('app-settings-dialog')
    await user.click(within(settingsDialog).getByRole('tab', { name: 'Appearance' }))
    await user.click(within(settingsDialog).getByRole('button', { name: 'Wallpaper' }))

    const dialog = await screen.findByTestId('wallpaper-dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Presets' }))
    await user.click(within(dialog).getByRole('button', { name: 'Sunset Ridge' }))

    // Switch to Lockscreen tab and mirror homescreen
    await user.click(within(dialog).getByRole('tab', { name: 'Lockscreen' }))
    await user.click(within(dialog).getByLabelText('Use Same Wallpaper as Homescreen'))
    await user.click(within(dialog).getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(screen.queryByTestId('wallpaper-dialog')).not.toBeInTheDocument())
    expect(await screen.findByTestId('app-settings-dialog')).toBeInTheDocument()
    act(() => {
      useAppStore.getState().closeAllDialogs()
    })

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

  it('asks for confirmation before deleting a library image and reports the result', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Wallpaper' }))
    const dialog = await screen.findByTestId('wallpaper-dialog')
    await user.click(within(dialog).getByRole('button', { name: 'My Images' }))
    await user.click(within(dialog).getByRole('button', { name: 'Upload Image' }))
    expect(await within(dialog).findByText('Image added and applied.')).toBeInTheDocument()

    const list = await within(dialog).findByTestId('wallpaper-library-list')
    const deleteButton = within(list).getByRole('button', { name: 'Delete Uploaded 1' })

    // Cancel keeps the image
    await user.click(deleteButton)
    let confirmDialog = await screen.findByRole('alertdialog')
    await user.click(within(confirmDialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(api.deleteWallpaperImage).not.toHaveBeenCalled()

    // Confirm deletes it
    await user.click(within(list).getByRole('button', { name: 'Delete Uploaded 1' }))
    confirmDialog = await screen.findByRole('alertdialog')
    await user.click(within(confirmDialog).getByRole('button', { name: 'Delete Image' }))
    await waitFor(() => {
      expect(api.deleteWallpaperImage).toHaveBeenCalledWith('local-mock-1')
      expect(within(dialog).queryByTestId('wallpaper-library-list')).not.toBeInTheDocument()
    })
    expect(within(dialog).getByRole('status')).toHaveTextContent('Deleted "Uploaded 1".')
  })

  it('shows import errors with a dismissible banner and clears them on the next action', async () => {
    const api = createMockHomeOsApi()
    vi.mocked(api.importWallpaperImage).mockResolvedValueOnce({
      ok: false,
      error: { code: 'IMPORT_FAILED', message: 'Unsupported image format.' }
    } as never)
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Wallpaper' }))
    const dialog = await screen.findByTestId('wallpaper-dialog')
    await user.click(within(dialog).getByRole('button', { name: 'My Images' }))
    await user.click(within(dialog).getByRole('button', { name: 'Upload Image' }))

    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('Unsupported image format.')
    await user.click(within(alert).getByRole('button', { name: 'Dismiss message' }))
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()

    // Error again, then cleared by the next successful action
    vi.mocked(api.importWallpaperImage).mockResolvedValueOnce({
      ok: false,
      error: { code: 'IMPORT_FAILED', message: 'Unsupported image format.' }
    } as never)
    await user.click(within(dialog).getByRole('button', { name: 'Upload Image' }))
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Presets' }))
    await waitFor(() => expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument())
  })

  it('filters presets by category, applies a live preset, and toggles subtle vignette', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Wallpaper' }))
    const dialog = await screen.findByTestId('wallpaper-dialog')

    await user.click(within(dialog).getByRole('button', { name: 'Presets' }))
    const filterGroup = within(dialog).getByRole('group', { name: 'Preset category filter' })

    await user.click(within(filterGroup).getByRole('button', { name: 'Live' }))
    expect(within(dialog).getByRole('button', { name: 'Living Aurora' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Morning Linen' })).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Living Aurora' }))
    await waitFor(() => {
      const layer = screen.getByTestId('homescreen-wallpaper')
      expect(layer).toHaveAttribute('data-wallpaper-source', 'living-aurora')
      expect(layer).toHaveAttribute('data-wallpaper-animated', 'true')
      expect(layer).toHaveAttribute('data-wallpaper-vignette', 'false')
    })

    await user.click(within(dialog).getByLabelText('Subtle Vignette'))
    await waitFor(() => {
      expect(screen.getByTestId('homescreen-wallpaper')).toHaveAttribute(
        'data-wallpaper-vignette',
        'true'
      )
    })

    await user.click(within(filterGroup).getByRole('button', { name: 'Light & Airy' }))
    expect(within(dialog).getByRole('button', { name: 'Morning Linen' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Living Aurora' })).not.toBeInTheDocument()
  })

  it('configures a custom animated gradient wallpaper via Gradient Studio', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Wallpaper' }))
    const dialog = await screen.findByTestId('wallpaper-dialog')

    await user.click(within(dialog).getByRole('button', { name: 'Gradient' }))
    const studio = await within(dialog).findByTestId('wallpaper-gradient-studio')

    await user.click(within(studio).getByRole('button', { name: 'Velvet Orchid' }))
    await waitFor(() => {
      const layer = screen.getByTestId('homescreen-wallpaper')
      expect(layer).toHaveAttribute('data-wallpaper-mode', 'gradient')
      expect(layer).toHaveAttribute('data-wallpaper-source', 'gradient-mesh')
      expect(layer).toHaveAttribute('data-wallpaper-animated', 'false')
    })

    await user.click(within(studio).getByRole('button', { name: 'Linear' }))
    await user.click(within(studio).getByLabelText('Gentle Ambient Motion'))

    await waitFor(() => {
      const layer = screen.getByTestId('homescreen-wallpaper')
      expect(layer).toHaveAttribute('data-wallpaper-source', 'gradient-linear')
      expect(layer).toHaveAttribute('data-wallpaper-animated', 'true')
    })
  })
})
