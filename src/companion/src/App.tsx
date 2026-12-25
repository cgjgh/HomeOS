import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  RemotePublicDeviceInfo,
  RemoteSessionInfo,
  RemoteStatusSummary
} from '@shared/remoteSchemas'
import type { ServiceHealthMap, ServicesConfig } from '@shared/servicesSchemas'
import type { HardwareControlsState } from '@shared/systemSchemas'
import { createCompanionApi } from './api'
import { AdminPinModal } from './components/AdminPinModal'
import { PairView } from './components/PairView'
import { ControlTab } from './components/ControlTab'
import { ServicesTab } from './components/ServicesTab'
import { NetworkTab } from './components/NetworkTab'
import { SystemTab } from './components/SystemTab'

type TabId = 'control' | 'services' | 'network' | 'system'

function extractPairCodeFromHash(): string {
  if (typeof window === 'undefined') return ''
  const hash = window.location.hash || ''
  const match = hash.match(/(?:#|&)pair=([a-zA-Z0-9-]+)/i)
  if (!match) return ''
  // Scrub pairing code from URL immediately so it never lingers in browser history
  window.history.replaceState(null, '', window.location.pathname + window.location.search)
  return match[1].toUpperCase()
}

export function CompanionApp(): React.JSX.Element {
  const [deviceInfo, setDeviceInfo] = useState<RemotePublicDeviceInfo | null>(null)
  const [session, setSession] = useState<RemoteSessionInfo | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [initialPairCode] = useState(() => extractPairCodeFromHash())
  const [pairError, setPairError] = useState<string | null>(null)
  const [pairing, setPairing] = useState(false)

  const [tab, setTab] = useState<TabId>('control')
  const [status, setStatus] = useState<RemoteStatusSummary | null>(null)
  const [services, setServices] = useState<ServicesConfig>({ groups: [] })
  const [rawYaml, setRawYaml] = useState('')
  const [health, setHealth] = useState<ServiceHealthMap>({})
  const [hardware, setHardware] = useState<HardwareControlsState | null>(null)
  const [toast, setToast] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)

  const [pinPrompt, setPinPrompt] = useState<{
    message: string
    resolve: (pin: string | null) => void
  } | null>(null)

  const csrfRef = useRef<string | null>(null)
  csrfRef.current = session?.csrfToken ?? null

  const requestAdminPin = useCallback((message?: string): Promise<string | null> => {
    return new Promise((resolve) => {
      setPinPrompt({ message: message ?? 'Enter your kiosk admin PIN to continue.', resolve })
    })
  }, [])

  const api = useMemo(
    () =>
      createCompanionApi({
        getCsrfToken: () => csrfRef.current,
        requestAdminPin,
        onUnauthorized: () => {
          setSession(null)
        }
      }),
    [requestAdminPin]
  )

  const showMessage = useCallback((tone: 'ok' | 'err', text: string) => {
    setToast({ tone, text })
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 5000)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    let active = true
    void (async () => {
      const [info, existing] = await Promise.all([
        api.getPublicInfo().catch(() => null),
        api.getSession().catch(() => null)
      ])
      if (!active) return
      setDeviceInfo(info)
      setSession(existing)
      setCheckingSession(false)
    })()
    return () => {
      active = false
    }
  }, [api])

  const loadWorkspace = useCallback(async () => {
    const [st, svc, hlth, hw] = await Promise.all([
      api.getStatus().catch(() => null),
      api.getServices().catch(() => null),
      api.getServicesHealth().catch(() => ({})),
      api.getHardware().catch(() => null)
    ])
    if (st) setStatus(st)
    if (svc) {
      setServices(svc.config)
      setRawYaml(svc.rawYaml)
    }
    setHealth(hlth)
    if (hw) setHardware(hw)
  }, [api])

  useEffect(() => {
    if (!session) return
    void loadWorkspace()
    const timer = window.setInterval(() => {
      void api.getStatus().then(setStatus).catch(() => undefined)
    }, 10_000)
    return () => window.clearInterval(timer)
  }, [session, loadWorkspace, api])

  const handlePair = async (code: string, deviceName: string): Promise<void> => {
    setPairing(true)
    setPairError(null)
    try {
      const created = await api.pair(code, deviceName)
      setSession(created)
    } catch (err) {
      setPairError(err instanceof Error ? err.message : 'Pairing failed.')
    } finally {
      setPairing(false)
    }
  }

  const handleLogout = async (): Promise<void> => {
    await api.logout().catch(() => undefined)
    setSession(null)
  }

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm" style={{ color: 'var(--text-secondary)' }}>
        Connecting to HomeOS…
      </div>
    )
  }

  if (!session) {
    return (
      <PairView
        deviceInfo={deviceInfo}
        initialCode={initialPairCode}
        busy={pairing}
        error={pairError}
        onPair={(code, name) => void handlePair(code, name)}
      />
    )
  }

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'control', label: 'Control' },
    { id: 'services', label: 'Services' },
    { id: 'network', label: 'Network' },
    { id: 'system', label: 'System' }
  ]

  return (
    <div className="flex min-h-screen flex-col pb-20 md:pb-6">
      <header
        className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b px-4 py-3 backdrop-blur-md"
        style={{ background: 'rgba(17,17,21,0.9)', borderColor: 'var(--border)' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <img src="./icon.svg" alt="" className="h-8 w-8 shrink-0 rounded-lg" />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{status?.hostname ?? deviceInfo?.hostname ?? 'HomeOS'}</div>
            <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Paired as {session.deviceName}
            </div>
          </div>
        </div>
        <button type="button" className="c-btn min-h-9 py-1 text-xs" onClick={() => void handleLogout()}>
          Sign Out
        </button>
      </header>

      {toast && (
        <div
          role="status"
          data-testid="companion-toast"
          className={`mx-auto mt-3 w-[calc(100%-2rem)] max-w-4xl rounded-xl border px-3.5 py-2 text-xs ${
            toast.tone === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
              : 'border-red-500/40 bg-red-500/15 text-red-200'
          }`}
        >
          {toast.text}
        </div>
      )}

      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 p-4 md:flex-row">
        <nav aria-label="Companion navigation" className="hidden w-40 shrink-0 flex-col gap-1 md:flex">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`c-btn justify-start ${tab === item.id ? 'c-btn-primary' : ''}`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <main className="min-w-0 flex-1">
          {tab === 'control' && (
            <ControlTab
              api={api}
              status={status}
              services={services}
              health={health}
              hardware={hardware}
              onRefresh={loadWorkspace}
              onMessage={showMessage}
            />
          )}
          {tab === 'services' && (
            <ServicesTab
              api={api}
              config={services}
              rawYaml={rawYaml}
              onSaved={(next, nextYaml) => {
                setServices(next)
                setRawYaml(nextYaml)
              }}
              onMessage={showMessage}
            />
          )}
          {tab === 'network' && <NetworkTab api={api} onMessage={showMessage} />}
          {tab === 'system' && (
            <SystemTab api={api} onDataImported={loadWorkspace} onMessage={showMessage} />
          )}
        </main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t p-1.5 backdrop-blur-md md:hidden"
        style={{ background: 'rgba(17,17,21,0.95)', borderColor: 'var(--border)' }}
      >
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-11 cursor-pointer rounded-xl text-xs font-medium ${
              tab === item.id ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-secondary)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {pinPrompt && (
        <AdminPinModal
          message={pinPrompt.message}
          onSubmit={(pin) => {
            const r = pinPrompt.resolve
            setPinPrompt(null)
            r(pin)
          }}
          onCancel={() => {
            const r = pinPrompt.resolve
            setPinPrompt(null)
            r(null)
          }}
        />
      )}
    </div>
  )
}
