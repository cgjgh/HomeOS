import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { App } from '@/App'
import { useAppStore } from '@/stores/useAppStore'
import { useLockStore } from '@/stores/useLockStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useViewStore } from '@/stores/useViewStore'
import { createMockHomeOsApi } from './mockApi'

describe('ServiceStage', () => {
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
      pendingProtectedDialog: null,
      pendingProtectedAction: null
    })
    useLockStore.setState({
      isEnabled: false,
      hasPassword: false,
      isLocked: false,
      protectAdminActions: false,
      adminSessionTimeoutMs: 300_000,
      adminUnlockedUntil: null,
      pinPadMode: false,
      failedAttempts: 0,
      lockoutUntil: null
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
    useViewStore.setState({
      viewStates: {},
      poolStatus: {
        maxWarmViews: 4,
        activeServiceId: null,
        overlayHidden: false,
        warmServiceIds: []
      },
      trustedHosts: [],
      error: null
    })
  })

  it('calls showView on open and triggers toolbar navigation actions', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))
    await user.click(screen.getByRole('button', { name: 'Open Plex' }))

    await waitFor(() => {
      expect(api.showView).toHaveBeenCalledWith(
        expect.objectContaining({ serviceId: 'plex', url: 'https://app.plex.tv' })
      )
    })

    // Keep navigateView mock from returning stale pre-event state
    vi.mocked(api.navigateView).mockResolvedValue({ ok: true, data: null })

    // Enable back/forward via state update
    act(() => {
      useViewStore.getState().applyViewStateEvent({
        serviceId: 'plex',
        url: 'https://app.plex.tv/home',
        title: 'Plex',
        loading: false,
        canGoBack: true,
        canGoForward: true,
        error: null,
        certError: null,
        zoomFactor: 1,
        crashed: false,
        crashReason: null,
        unresponsive: false
      })
    })

    await user.click(await screen.findByRole('button', { name: 'Go back' }))
    await user.click(screen.getByRole('button', { name: 'Go forward' }))
    await user.click(screen.getByRole('button', { name: 'Reload service' }))

    expect(api.navigateView).toHaveBeenCalledWith('plex', 'back')
    expect(api.navigateView).toHaveBeenCalledWith('plex', 'forward')
    expect(api.navigateView).toHaveBeenCalledWith('plex', 'reload')
  })

  it('renders load error overlay, hides native view, and retries on click', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))
    await user.click(screen.getByRole('button', { name: 'Open Plex' }))
    await screen.findByTestId('service-toolbar')

    act(() => {
      useViewStore.getState().applyViewStateEvent({
        serviceId: 'plex',
        url: 'https://app.plex.tv',
        title: '',
        loading: false,
        canGoBack: false,
        canGoForward: false,
        error: { code: -102, description: 'ERR_CONNECTION_REFUSED', url: 'https://app.plex.tv' },
        certError: null,
        zoomFactor: 1,
        crashed: false,
        crashReason: null,
        unresponsive: false
      })
    })

    expect(await screen.findByTestId('view-error-overlay')).toHaveTextContent('ERR_CONNECTION_REFUSED')
    await waitFor(() => {
      expect(api.setViewOverlayHidden).toHaveBeenCalledWith(true)
    })

    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(api.navigateView).toHaveBeenCalledWith('plex', 'reload')
  })

  it('renders untrusted cert warning and trusts host + reloads on approval', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))
    await user.click(screen.getByRole('button', { name: 'Open Plex' }))
    await screen.findByTestId('service-toolbar')

    act(() => {
      useViewStore.getState().applyViewStateEvent({
        serviceId: 'plex',
        url: 'https://10.0.60.120/',
        title: '',
        loading: false,
        canGoBack: false,
        canGoForward: false,
        error: null,
        certError: {
          url: 'https://10.0.60.120/',
          host: '10.0.60.120',
          error: 'ERR_CERT_AUTHORITY_INVALID',
          fingerprint: 'sha256/TESTFP123',
          issuerName: 'CN=PLC',
          validExpiry: 1999999999
        },
        zoomFactor: 1,
        crashed: false,
        crashReason: null,
        unresponsive: false
      })
    })

    const overlay = await screen.findByTestId('cert-error-overlay')
    expect(overlay).toHaveTextContent('10.0.60.120')
    expect(overlay).toHaveTextContent('sha256/TESTFP123')

    await user.click(screen.getByRole('button', { name: 'Trust This Host & Retry' }))
    await waitFor(() => {
      expect(api.trustTlsHost).toHaveBeenCalledWith({
        host: '10.0.60.120',
        fingerprint: 'sha256/TESTFP123',
        label: 'Plex'
      })
    })
    expect(api.navigateView).toHaveBeenCalledWith('plex', 'reload')
  })

  it('supports zoom controls, clear session, crash recovery, and focus mode', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))
    await user.click(screen.getByRole('button', { name: 'Open Plex' }))
    await screen.findByTestId('service-toolbar')
    expect(screen.queryByTestId('pool-status-badge')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Zoom in' }))
    await waitFor(() => {
      expect(api.setViewZoom).toHaveBeenCalledWith('plex', 1.1)
    })

    await user.click(screen.getByRole('button', { name: 'Reset zoom' }))
    await waitFor(() => {
      expect(api.setViewZoom).toHaveBeenCalledWith('plex', 1)
    })

    await user.click(screen.getByRole('button', { name: 'Clear service session' }))
    await waitFor(() => {
      expect(api.clearViewSession).toHaveBeenCalledWith('plex')
    })

    await user.click(screen.getByRole('button', { name: 'Enter focus mode' }))
    expect(await screen.findByTestId('zen-mode-bar')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Exit focus mode' }))
    expect(await screen.findByTestId('service-toolbar')).toBeInTheDocument()

    act(() => {
      useViewStore.getState().applyViewStateEvent({
        serviceId: 'plex',
        url: 'https://app.plex.tv',
        title: 'Plex',
        loading: false,
        canGoBack: false,
        canGoForward: false,
        error: null,
        certError: null,
        zoomFactor: 1,
        crashed: true,
        crashReason: 'oom',
        unresponsive: false
      })
    })

    expect(await screen.findByTestId('view-crash-overlay')).toHaveTextContent('oom')
    await user.click(screen.getByRole('button', { name: 'Reload Service' }))
    await waitFor(() => {
      expect(api.navigateView).toHaveBeenCalledWith('plex', 'reload')
    })
  })

  it('gates TLS trust and clear session with AdminGateDialog when admin protection is enabled', async () => {
    const api = createMockHomeOsApi()
    await api.updateLockSettings({
      newPassword: '2468',
      protectAdminActions: true,
      pinPadMode: true
    })
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))
    await user.click(screen.getByRole('button', { name: 'Open Plex' }))
    await screen.findByTestId('service-toolbar')

    // Clear session prompts AdminGateDialog first
    await user.click(screen.getByRole('button', { name: 'Clear service session' }))
    const gate1 = await screen.findByTestId('admin-gate-dialog')
    expect(api.clearViewSession).not.toHaveBeenCalled()
    for (const digit of ['2', '4', '6', '8']) {
      await user.click(within(gate1).getByRole('button', { name: digit }))
    }
    await user.click(within(gate1).getByRole('button', { name: 'Verify' }))
    await waitFor(() => {
      expect(api.clearViewSession).toHaveBeenCalledWith('plex')
    })

    // Lock admin again, then test TLS trust prompt
    await user.click(await screen.findByTestId('topbar-lock-admin-btn'))
    act(() => {
      useViewStore.getState().applyViewStateEvent({
        serviceId: 'plex',
        url: 'https://10.0.60.120/',
        title: '',
        loading: false,
        canGoBack: false,
        canGoForward: false,
        error: null,
        certError: {
          url: 'https://10.0.60.120/',
          host: '10.0.60.120',
          error: 'ERR_CERT_AUTHORITY_INVALID',
          fingerprint: 'sha256/TESTFP123',
          issuerName: 'CN=PLC',
          validExpiry: 1999999999
        },
        zoomFactor: 1,
        crashed: false,
        crashReason: null,
        unresponsive: false
      })
    })
    await user.click(await screen.findByRole('button', { name: 'Trust This Host & Retry' }))
    const gate2 = await screen.findByTestId('admin-gate-dialog')
    expect(api.trustTlsHost).not.toHaveBeenCalled()
    for (const digit of ['2', '4', '6', '8']) {
      await user.click(within(gate2).getByRole('button', { name: digit }))
    }
    await user.click(within(gate2).getByRole('button', { name: 'Verify' }))
    await waitFor(() => {
      expect(api.trustTlsHost).toHaveBeenCalledWith({
        host: '10.0.60.120',
        fingerprint: 'sha256/TESTFP123',
        label: 'Plex'
      })
    })
  })

  it('shows dismissible blocked navigation banner when view blocks external origin navigation', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))
    await user.click(screen.getByRole('button', { name: 'Open Plex' }))
    await screen.findByTestId('service-toolbar')

    act(() => {
      useViewStore.getState().applyViewStateEvent({
        serviceId: 'plex',
        url: 'https://app.plex.tv',
        title: 'Plex',
        loading: false,
        canGoBack: false,
        canGoForward: false,
        error: null,
        certError: null,
        zoomFactor: 1,
        crashed: false,
        crashReason: null,
        unresponsive: false,
        blockedNavigationUrl: 'https://external.example.com/'
      })
    })

    const banner = await screen.findByTestId('view-blocked-nav-banner')
    expect(banner).toHaveTextContent('https://external.example.com/')

    await user.click(within(banner).getByRole('button', { name: 'Dismiss blocked navigation notice' }))
    expect(screen.queryByTestId('view-blocked-nav-banner')).not.toBeInTheDocument()
  })
})
