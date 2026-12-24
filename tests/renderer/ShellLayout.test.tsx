import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { App } from '@/App'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { createMockHomeOsApi } from './mockApi'

describe('ShellLayout', () => {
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
    useServicesStore.setState({
      config: { groups: [] },
      rawYaml: '',
      filePath: '',
      stats: { totalGroups: 0, totalServices: 0, pinnedServices: 0 },
      initialized: false,
      loading: false,
      saving: false,
      error: null,
      recoveredFromCorruption: false,
      recoveryMessage: null,
      activeServiceId: null
    })
  })

  it('renders topbar clock, sidebar, and dashboard view', async () => {
    createMockHomeOsApi()
    render(<App />)

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
    })

    expect(screen.getByTestId('topbar-clock')).toBeInTheDocument()
    expect(screen.getByTestId('sidebar')).toHaveAttribute('data-collapsed', 'false')
    expect(screen.getByTestId('homeos-shell')).toHaveAttribute('data-theme', 'dark')
  })

  it('toggles sidebar collapsed state and persists via IPC', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getByTestId('sidebar')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Toggle sidebar' }))

    await waitFor(() => {
      expect(screen.getByTestId('sidebar')).toHaveAttribute('data-collapsed', 'true')
    })
    expect(api.updateSettings).toHaveBeenCalledWith({ sidebarCollapsed: true })
  })

  it('switches theme class when clicking theme toggle button', async () => {
    const api = createMockHomeOsApi({ theme: 'dark' })
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getByTestId('homeos-shell')).toHaveAttribute('data-theme', 'dark'))
    await user.click(screen.getByRole('button', { name: 'Switch to light theme' }))

    await waitFor(() => {
      expect(screen.getByTestId('homeos-shell')).toHaveAttribute('data-theme', 'light')
    })
    expect(api.updateSettings).toHaveBeenCalledWith({ theme: 'light' })
  })

  it('updates searchQuery store state when typing in search input', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    const input = await screen.findByRole('searchbox', { name: 'Search services' })
    await user.type(input, 'node-red')

    expect(useAppStore.getState().searchQuery).toBe('node-red')
  })

  it('renders windowed frameless controls and TopBar telemetry chip when not kiosk', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    const controls = await screen.findByTestId('window-controls')
    expect(controls).toBeInTheDocument()
    expect(screen.getByTestId('topbar-stats-chip')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Minimize window' }))
    await user.click(screen.getByRole('button', { name: 'Maximize window' }))
    await user.click(screen.getByRole('button', { name: 'Close window' }))

    expect(api.minimizeWindow).toHaveBeenCalledTimes(1)
    expect(api.toggleMaximizeWindow).toHaveBeenCalledTimes(1)
    expect(api.quit).toHaveBeenCalledTimes(1)
  })

  it('disables header app-drag while a dialog is open and restores it when closed', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    const header = await screen.findByRole('banner')
    expect(header).toHaveClass('app-drag')

    await user.click(screen.getByRole('button', { name: 'App Settings' }))
    await screen.findByRole('button', { name: 'Close settings' })
    expect(header).not.toHaveClass('app-drag')

    await user.click(screen.getByRole('button', { name: 'Close settings' }))
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Close settings' })).not.toBeInTheDocument()
    })
    expect(header).toHaveClass('app-drag')
  })
})
