import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { App } from '@/App'
import { useAppStore } from '@/stores/useAppStore'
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
  })

  it('renders topbar clock, sidebar, and dashboard placeholder', async () => {
    createMockHomeOsApi()
    render(<App />)

    await waitFor(() => {
      expect(screen.getByText('HomeOS Shell')).toBeInTheDocument()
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
})
