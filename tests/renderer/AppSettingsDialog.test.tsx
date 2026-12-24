import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { App } from '@/App'
import { useAppStore } from '@/stores/useAppStore'
import { useLockStore } from '@/stores/useLockStore'
import { useViewStore } from '@/stores/useViewStore'
import { createMockHomeOsApi } from './mockApi'

describe('AppSettingsDialog', () => {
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
      activeDialog: null,
      dialogParent: null,
      pendingProtectedDialog: null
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
      lockoutUntil: null
    })
  })

  it('opens settings, switches categories, toggles switches, and updates store via IPC', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    const dialog = await screen.findByTestId('app-settings-dialog')

    await user.click(within(dialog).getByRole('tab', { name: 'Appearance' }))
    await user.click(within(dialog).getByLabelText('Reduced Motion'))
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith({ reducedMotion: true })
    })
    expect(screen.getByTestId('homeos-shell')).toHaveAttribute('data-reduced-motion', 'true')

    await user.click(within(dialog).getByRole('tab', { name: 'Device' }))
    await user.click(within(dialog).getByLabelText('Show Cursor'))
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith({ showCursor: false })
    })

    await user.click(within(dialog).getByRole('tab', { name: 'Backup & Data' }))
    await user.click(within(dialog).getByLabelText('Auto-Backup on Save'))
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith({ backupOnSave: false })
    })
  })

  it('shows restart banner when changing Hardware Acceleration and calls relaunch', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    const dialog = await screen.findByTestId('app-settings-dialog')
    await user.click(within(dialog).getByRole('tab', { name: 'Advanced' }))
    await user.click(await within(dialog).findByLabelText('Hardware Acceleration'))

    const banner = await within(dialog).findByTestId('restart-banner')
    expect(banner).toHaveTextContent('Hardware Acceleration')

    await user.click(within(banner).getByRole('button', { name: 'Restart Now' }))
    expect(api.relaunch).toHaveBeenCalledTimes(1)
  })

  it('triggers reload, force reload, confirmed reset defaults, quit, and warm pool stepper', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    const dialog = await screen.findByTestId('app-settings-dialog')
    await user.click(within(dialog).getByRole('tab', { name: 'Advanced' }))

    await user.click(within(dialog).getByRole('button', { name: 'Increase warm view pool size' }))
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith({ maxWarmViews: DEFAULT_APP_SETTINGS.maxWarmViews + 1 })
    })

    await user.click(await within(dialog).findByRole('button', { name: 'Reload' }))
    await user.click(within(dialog).getByRole('button', { name: 'Force Reload' }))
    expect(api.reload).toHaveBeenCalledTimes(1)
    expect(api.forceReload).toHaveBeenCalledTimes(1)

    await user.click(within(dialog).getByRole('button', { name: 'Reset Defaults' }))
    let confirmDialog = await screen.findByRole('alertdialog')
    await user.click(within(confirmDialog).getByRole('button', { name: 'Reset Settings' }))
    await waitFor(() => expect(api.resetSettings).toHaveBeenCalledTimes(1))

    await user.click(within(dialog).getByRole('button', { name: 'Quit HomeOS' }))
    confirmDialog = await screen.findByRole('alertdialog')
    await user.click(within(confirmDialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(api.quit).not.toHaveBeenCalled()

    await user.click(within(dialog).getByRole('button', { name: 'Quit HomeOS' }))
    confirmDialog = await screen.findByRole('alertdialog')
    await user.click(within(confirmDialog).getByRole('button', { name: 'Quit HomeOS' }))
    await waitFor(() => expect(api.quit).toHaveBeenCalledTimes(1))
  })

  it('lists trusted TLS hosts and requires confirmation before revoking trust', async () => {
    const api = createMockHomeOsApi({}, undefined, [
      {
        host: '10.0.60.120',
        fingerprint: 'sha256/abc123',
        addedAt: '2026-12-23T00:00:00.000Z',
        label: 'PLC'
      }
    ])
    useViewStore.setState({ trustedHosts: [] })
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    const dialog = await screen.findByTestId('app-settings-dialog')
    await user.click(within(dialog).getByRole('tab', { name: 'Security' }))

    const list = await within(dialog).findByTestId('trusted-hosts-list')
    expect(list).toHaveTextContent('10.0.60.120')

    await user.click(within(list).getByRole('button', { name: 'Revoke trust for 10.0.60.120' }))
    const confirmDialog = await screen.findByRole('alertdialog')
    await user.click(within(confirmDialog).getByRole('button', { name: 'Revoke' }))
    await waitFor(() => {
      expect(api.revokeTlsHost).toHaveBeenCalledWith('10.0.60.120')
    })
  })

  it('updates startup service, toggles diagnostics, imports/exports backup, and sets/removes lock password', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    const dialog = await screen.findByTestId('app-settings-dialog')

    await user.selectOptions(within(dialog).getByLabelText('Startup View'), 'plex')
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith({ startupServiceId: 'plex' })
    })

    await user.click(within(dialog).getByRole('tab', { name: 'Backup & Data' }))
    await user.click(within(dialog).getByRole('button', { name: 'View Diagnostics' }))
    const diag = await within(dialog).findByTestId('diagnostics-panel')
    expect(diag).toHaveTextContent('Electron: 35.1.0')
    expect(diag).toHaveTextContent('Platform: win32 / x64')
    expect(diag).toHaveTextContent('HomeOS v0.1.0 starting')

    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true
    })
    await user.click(within(dialog).getByRole('button', { name: 'Copy Diagnostics' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Electron: 35.1.0'))

    await user.click(within(dialog).getByRole('button', { name: 'Export Logs' }))
    await waitFor(() => expect(api.exportDiagnostics).toHaveBeenCalledTimes(1))

    await user.click(within(dialog).getByRole('button', { name: 'Export Backup' }))
    await waitFor(() => expect(api.exportConfigBundle).toHaveBeenCalledTimes(1))

    await user.click(within(dialog).getByRole('button', { name: 'Import Backup' }))
    let confirmDialog = await screen.findByRole('alertdialog')
    await user.click(within(confirmDialog).getByRole('button', { name: 'Choose Backup File' }))
    await waitFor(() => expect(api.importConfigBundle).toHaveBeenCalledTimes(1))

    // Set and then remove lock password
    await user.click(within(dialog).getByRole('tab', { name: 'Security' }))
    await user.type(within(dialog).getByLabelText('New Password'), '5678')
    await user.type(within(dialog).getByLabelText('Confirm Password'), '5678')
    await user.click(within(dialog).getByRole('button', { name: 'Set Password' }))
    await waitFor(() => {
      expect(within(dialog).getByTestId('lock-clear-password-btn')).toBeInTheDocument()
    })

    await user.click(within(dialog).getByTestId('lock-clear-password-btn'))
    confirmDialog = await screen.findByRole('alertdialog')
    await user.type(within(confirmDialog).getByLabelText('Current password'), '5678')
    await user.click(within(confirmDialog).getByRole('button', { name: 'Remove Password' }))
    await waitFor(() => {
      expect(api.updateLockSettings).toHaveBeenCalledWith({
        currentPassword: '5678',
        clearPassword: true
      })
    })
    expect(within(dialog).getByTestId('lock-settings-status')).toHaveTextContent(/removed/i)
  })

  it('returns to the same Settings category from a sub-dialog and resets to General after full close', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    let settingsDialog = await screen.findByTestId('app-settings-dialog')
    await user.click(within(settingsDialog).getByRole('tab', { name: 'Appearance' }))
    await user.click(within(settingsDialog).getByRole('button', { name: 'Wallpaper' }))

    const wallpaperDialog = await screen.findByTestId('wallpaper-dialog')
    await user.click(within(wallpaperDialog).getByRole('button', { name: 'Back to Settings' }))

    settingsDialog = await screen.findByTestId('app-settings-dialog')
    expect(within(settingsDialog).getByRole('tab', { name: 'Appearance' })).toHaveAttribute('aria-selected', 'true')

    await user.click(within(settingsDialog).getByRole('button', { name: 'Close settings' }))
    await waitFor(() => expect(screen.queryByTestId('app-settings-dialog')).not.toBeInTheDocument())

    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    settingsDialog = await screen.findByTestId('app-settings-dialog')
    expect(within(settingsDialog).getByRole('tab', { name: 'General' })).toHaveAttribute('aria-selected', 'true')
  })
})
