import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SERVICES_CONFIG } from '@shared/servicesSchemas'
import { CompanionApp } from '@companion/App'

describe('CompanionApp', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/#pair=XYZ789')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('auto-reads pair code from hash, pairs, opens service, prompts admin PIN on save, and views logs', async () => {
    let saveAttempts = 0
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const headers = (init?.headers ?? {}) as Record<string, string>

      if (url === '/api/v1/public/info') {
        return new Response(
          JSON.stringify({
            ok: true,
            data: { name: 'HomeOS', hostname: 'wall-pi', version: '0.6.0', platform: 'linux', arch: 'arm64', certFingerprint: 'AA:BB', adminProtected: true }
          }),
          { status: 200 }
        )
      }
      if (url === '/api/v1/auth/session') {
        return new Response(JSON.stringify({ ok: false, error: { code: 'UNAUTHORIZED', message: 'None' } }), { status: 401 })
      }
      if (url === '/api/v1/auth/pair') {
        return new Response(
          JSON.stringify({
            ok: true,
            data: { sessionId: 's1', deviceName: 'iPhone', expiresAt: '2027-01-01T00:00:00Z', csrfToken: 'csrf-1', adminProtected: true }
          }),
          { status: 200 }
        )
      }
      if (url === '/api/v1/status') {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              appInfo: { name: 'HomeOS', version: '0.6.0', platform: 'linux', arch: 'arm64', isElectron: true, userDataPath: '/tmp', isKiosk: true },
              hostname: 'wall-pi',
              lockState: { isEnabled: false, hasPassword: true, isLocked: false, timeoutMs: 300000, lockOnSuspend: true, protectAdminActions: true, adminSessionTimeoutMs: 300000, adminUnlockedUntil: null, pinPadMode: false, failedAttempts: 0, lockoutUntil: null },
              poolStatus: { maxWarmViews: 4, activeServiceId: null, overlayHidden: false, warmServiceIds: [] },
              activeViewState: null,
              stats: null,
              updaterState: { status: 'idle', currentVersion: '0.6.0', canAutoInstall: false },
              servicesStats: { totalGroups: 3, totalServices: 6, pinnedServices: 3 }
            }
          }),
          { status: 200 }
        )
      }
      if (url === '/api/v1/services' && (init?.method ?? 'GET') === 'GET') {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              config: DEFAULT_SERVICES_CONFIG,
              rawYaml: 'groups: []',
              filePath: '/tmp/services.yaml',
              recovered: false,
              stats: { totalGroups: 3, totalServices: 6, pinnedServices: 3 }
            }
          }),
          { status: 200 }
        )
      }
      if (url === '/api/v1/services' && init?.method === 'PUT') {
        saveAttempts++
        if (!headers['X-HomeOS-Admin-Pin']) {
          return new Response(
            JSON.stringify({ ok: false, error: { code: 'ADMIN_PIN_REQUIRED', message: 'PIN required' } }),
            { status: 403 }
          )
        }
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              config: DEFAULT_SERVICES_CONFIG,
              rawYaml: 'groups: []',
              filePath: '/tmp/services.yaml',
              stats: { totalGroups: 3, totalServices: 6, pinnedServices: 3 }
            }
          }),
          { status: 200 }
        )
      }
      if (url === '/api/v1/services/health') {
        return new Response(JSON.stringify({ ok: true, data: {} }), { status: 200 })
      }
      if (url === '/api/v1/hardware') {
        return new Response(
          JSON.stringify({
            ok: true,
            data: { brightness: { supported: true, percent: 70 }, ambientLight: { supported: false, lux: null }, volume: { supported: false, percent: null, muted: false }, blankSupported: true }
          }),
          { status: 200 }
        )
      }
      if (url === '/api/v1/kiosk/open-service') {
        return new Response(JSON.stringify({ ok: true, data: { serviceId: 'plex' } }), { status: 200 })
      }
      if (url === '/api/v1/diagnostics') {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              appInfo: { name: 'HomeOS', version: '0.6.0', platform: 'linux', arch: 'arm64', isElectron: true, userDataPath: '/tmp', isKiosk: true },
              electronVersion: '35.1.0',
              chromeVersion: '134',
              nodeVersion: '22',
              memoryUsageMb: { rss: 95, heapUsed: 30, heapTotal: 50 },
              warmViewCount: 1,
              logFilePath: '/tmp/homeos.log',
              recentLogs: ['[2026-12-24] [INFO] Remote started']
            }
          }),
          { status: 200 }
        )
      }
      if (url === '/api/v1/tls/trusted') {
        return new Response(JSON.stringify({ ok: true, data: [] }), { status: 200 })
      }
      return new Response(JSON.stringify({ ok: false, error: { code: 'NOT_FOUND', message: url } }), { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const user = userEvent.setup()
    render(<CompanionApp />)

    const codeInput = await screen.findByLabelText('Pairing code')
    expect(codeInput).toHaveValue('XYZ789')
    // Hash should be scrubbed immediately after reading
    expect(window.location.hash).toBe('')

    await user.click(screen.getByRole('button', { name: 'Pair Device' }))
    expect(await screen.findByRole('button', { name: 'Plex' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Plex' }))
    expect(await screen.findByTestId('companion-toast')).toHaveTextContent('Opened Plex')

    // Services tab -> Save triggers Admin PIN modal and retries with PIN
    await user.click(screen.getAllByRole('button', { name: 'Services' })[0])
    await user.click(await screen.findByRole('button', { name: 'Save Changes' }))
    const modal = await screen.findByTestId('companion-admin-pin-modal')
    await user.type(screen.getByLabelText('Admin PIN'), '2468')
    await user.click(modal.querySelector('button[type="submit"]')!)
    await waitFor(() => expect(saveAttempts).toBe(2))

    // System tab -> shows logs
    await user.click(screen.getAllByRole('button', { name: 'System' })[0])
    expect(await screen.findByTestId('companion-logs')).toHaveTextContent('Remote started')
  })
})
