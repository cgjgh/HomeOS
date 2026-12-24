import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { App } from '@/App'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { createMockHomeOsApi } from './mockApi'

describe('DashboardView', () => {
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

  it('renders grouped cards and pinned services in sidebar', async () => {
    createMockHomeOsApi()
    render(<App />)

    await waitFor(() => {
      expect(screen.getAllByTestId('service-card')).toHaveLength(6)
    })

    const pinnedSection = screen.getByTestId('pinned-services-section')
    expect(within(pinnedSection).getByRole('button', { name: 'Home Assistant' })).toBeInTheDocument()
    expect(within(pinnedSection).getByRole('button', { name: 'Node-RED' })).toBeInTheDocument()
    expect(within(pinnedSection).getByRole('button', { name: 'Plex' })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getAllByTestId('service-health-dot')).toHaveLength(6)
      expect(within(pinnedSection).getAllByTestId('sidebar-health-dot')).toHaveLength(3)
    })
    expect(screen.queryByText('Hardened sandbox')).not.toBeInTheDocument()
  })

  it('filters cards live via search and supports clear search', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))

    const search = screen.getByRole('searchbox', { name: 'Search services' })
    await user.type(search, 'Node-RED')
    expect(screen.getAllByTestId('service-card')).toHaveLength(1)

    await user.clear(search)
    await user.type(search, 'does-not-exist')
    expect(screen.getByText('No services match "does-not-exist"')).toBeInTheDocument()

    await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Clear search' }))
    expect(screen.getAllByTestId('service-card')).toHaveLength(6)
  })

  it('toggles pin from card without opening service stage', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))
    await user.click(screen.getByRole('button', { name: 'Pin Grafana' }))

    await waitFor(() => {
      const pinnedSection = screen.getByTestId('pinned-services-section')
      expect(within(pinnedSection).getByRole('button', { name: 'Grafana' })).toBeInTheDocument()
    })
    expect(useServicesStore.getState().activeServiceId).toBeNull()
  })

  it('opens service placeholder on click and returns to dashboard', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))
    await user.click(screen.getByRole('button', { name: 'Open Plex' }))

    expect(await screen.findByTestId('service-toolbar')).toBeInTheDocument()
    expect(screen.getByTestId('topbar-subtitle')).toHaveTextContent('Plex')

    await user.click(screen.getByRole('button', { name: 'Back to Dashboard' }))
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
  })
})
