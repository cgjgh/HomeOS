import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { App } from '@/App'
import { useAppStore } from '@/stores/useAppStore'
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
      activeDialog: null
    })
  })

  it('opens settings, toggles switches, and updates store via IPC', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'App Settings' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    await user.click(screen.getByLabelText('Reduced Motion'))
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith({ reducedMotion: true })
    })
    expect(screen.getByTestId('homeos-shell')).toHaveAttribute('data-reduced-motion', 'true')

    await user.click(screen.getByLabelText('Show Cursor'))
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith({ showCursor: false })
    })

    await user.click(screen.getByLabelText('Auto-Backup on Save'))
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith({ backupOnSave: false })
    })
  })

  it('shows restart banner when changing Hardware Acceleration and calls relaunch', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'App Settings' }))
    await user.click(await screen.findByLabelText('Hardware Acceleration'))

    const banner = await screen.findByTestId('restart-banner')
    expect(banner).toHaveTextContent('enableGpuAcceleration')

    await user.click(screen.getByRole('button', { name: 'Restart Now' }))
    expect(api.relaunch).toHaveBeenCalledTimes(1)
  })

  it('triggers reload, force reload, and reset defaults actions', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'App Settings' }))
    await user.click(await screen.findByRole('button', { name: 'Reload' }))
    await user.click(screen.getByRole('button', { name: 'Force Reload' }))
    await user.click(screen.getByRole('button', { name: 'Reset Defaults' }))

    expect(api.reload).toHaveBeenCalledTimes(1)
    expect(api.forceReload).toHaveBeenCalledTimes(1)
    expect(api.resetSettings).toHaveBeenCalledTimes(1)
  })

  it('lists trusted TLS hosts and allows revoking trust', async () => {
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

    await user.click(await screen.findByRole('button', { name: 'App Settings' }))
    const list = await screen.findByTestId('trusted-hosts-list')
    expect(list).toHaveTextContent('10.0.60.120')

    await user.click(screen.getByRole('button', { name: 'Revoke trust for 10.0.60.120' }))
    await waitFor(() => {
      expect(api.revokeTlsHost).toHaveBeenCalledWith('10.0.60.120')
    })
  })

  it('updates startup service, toggles diagnostics, and supports removing lock password', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'App Settings' }))
    await screen.findByRole('dialog')

    await user.selectOptions(screen.getByLabelText('Startup View'), 'plex')
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith({ startupServiceId: 'plex' })
    })

    await user.click(screen.getByRole('button', { name: 'View Diagnostics' }))
    const diag = await screen.findByTestId('diagnostics-panel')
    expect(diag).toHaveTextContent('Electron: 35.1.0')
    expect(diag).toHaveTextContent('Platform: win32 / x64')
    expect(diag).toHaveTextContent('HomeOS v0.1.0 starting')

    await user.click(screen.getByRole('button', { name: 'Export Backup' }))
    await user.click(screen.getByRole('button', { name: 'Import Backup' }))
    expect(api.exportConfigBundle).toHaveBeenCalledTimes(1)
    expect(api.importConfigBundle).toHaveBeenCalledTimes(1)

    // Set and then remove lock password
    await user.type(screen.getByLabelText('New Password'), '5678')
    await user.type(screen.getByLabelText('Confirm Password'), '5678')
    await user.click(screen.getByRole('button', { name: 'Save Lock Settings' }))
    await waitFor(() => {
      expect(screen.getByTestId('lock-clear-password-btn')).toBeInTheDocument()
    })

    await user.type(screen.getByLabelText('Current Password'), '5678')
    await user.click(screen.getByTestId('lock-clear-password-btn'))
    await waitFor(() => {
      expect(api.updateLockSettings).toHaveBeenCalledWith({
        currentPassword: '5678',
        clearPassword: true
      })
    })
    expect(screen.getByTestId('lock-settings-status')).toHaveTextContent(/removed/i)
  })
})
