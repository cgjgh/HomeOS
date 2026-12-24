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
})
