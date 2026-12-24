import { useEffect, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import { normalizeHostKey, type ViewBounds } from '@shared/viewsSchemas'
import { findServiceById } from '@/lib/servicesFilter'
import { useAppStore } from '@/stores/useAppStore'
import { useLockStore } from '@/stores/useLockStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useViewStore } from '@/stores/useViewStore'

function measureBounds(el: HTMLElement | null): ViewBounds {
  if (!el) return { x: 0, y: 0, width: 0, height: 0 }
  const rect = el.getBoundingClientRect()
  return {
    x: Math.max(0, Math.round(rect.left)),
    y: Math.max(0, Math.round(rect.top)),
    width: Math.max(0, Math.round(rect.width)),
    height: Math.max(0, Math.round(rect.height))
  }
}

export function ServiceStage(): React.JSX.Element {
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const mountedServiceIdRef = useRef<string | null>(null)

  const zenMode = useAppStore((s) => s.zenMode)
  const setZenMode = useAppStore((s) => s.setZenMode)
  const requestProtectedAction = useAppStore((s) => s.requestProtectedAction)
  const isLocked = useLockStore((s) => s.isLocked)

  const config = useServicesStore((s) => s.config)
  const activeServiceId = useServicesStore((s) => s.activeServiceId)
  const selectService = useServicesStore((s) => s.selectService)
  const togglePin = useServicesStore((s) => s.togglePin)
  const setServiceZoom = useServicesStore((s) => s.setServiceZoom)

  const viewStates = useViewStore((s) => s.viewStates)
  const trustedHosts = useViewStore((s) => s.trustedHosts)
  const showView = useViewStore((s) => s.showView)
  const hideViews = useViewStore((s) => s.hideViews)
  const setViewBounds = useViewStore((s) => s.setViewBounds)
  const navigateView = useViewStore((s) => s.navigateView)
  const setViewZoom = useViewStore((s) => s.setViewZoom)
  const clearViewSession = useViewStore((s) => s.clearViewSession)
  const trustHost = useViewStore((s) => s.trustHost)

  const match = activeServiceId ? findServiceById(config, activeServiceId) : null
  const viewState = activeServiceId ? viewStates[activeServiceId] : undefined

  const serviceId = match?.service.id ?? null
  const serviceUrl = match?.service.url ?? null
  const serviceZoom = match?.service.zoomFactor ?? 1
  const restrictToOrigin = match?.service.restrictToOrigin ?? false
  const refreshIntervalSec = match?.service.refreshIntervalSec ?? 0
  const blockedNavigationUrl = viewState?.blockedNavigationUrl ?? null
  const [dismissedBlockedUrl, setDismissedBlockedUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!blockedNavigationUrl) {
      setDismissedBlockedUrl(null)
    }
  }, [blockedNavigationUrl])

  // Optional periodic auto-refresh for 24/7 dashboards (e.g. Grafana/PLC)
  useEffect(() => {
    if (!serviceId || refreshIntervalSec < 10 || isLocked) return
    const timer = window.setInterval(() => {
      void navigateView(serviceId, 'reload')
    }, refreshIntervalSec * 1000)
    return () => window.clearInterval(timer)
  }, [serviceId, refreshIntervalSec, isLocked, navigateView])

  // Mount & sync active WebContentsView with viewport bounds
  useEffect(() => {
    if (!serviceId || !serviceUrl) return

    mountedServiceIdRef.current = serviceId
    const initialBounds = measureBounds(viewportRef.current)
    void showView({
      serviceId,
      url: serviceUrl,
      bounds: initialBounds,
      zoomFactor: serviceZoom,
      restrictToOrigin
    })

    const syncBounds = (): void => {
      const bounds = measureBounds(viewportRef.current)
      void setViewBounds(bounds)
    }

    let resizeObserver: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined' && viewportRef.current) {
      resizeObserver = new ResizeObserver(() => {
        syncBounds()
      })
      resizeObserver.observe(viewportRef.current)
    }

    window.addEventListener('resize', syncBounds)

    return () => {
      window.removeEventListener('resize', syncBounds)
      resizeObserver?.disconnect()
    }
  }, [serviceId, serviceUrl, serviceZoom, restrictToOrigin, showView, setViewBounds])

  // Hide views only when leaving ServiceStage completely
  useEffect(() => {
    return () => {
      void hideViews()
    }
  }, [hideViews])

  if (!match) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <button
          type="button"
          onClick={() => selectService(null)}
          className="touch-target cursor-pointer rounded-xl px-4 text-sm font-medium text-white"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          Back to Dashboard
        </button>
      </div>
    )
  }

  const { group, service } = match
  const displayUrl = viewState?.url || service.url
  const isHttps = displayUrl.toLowerCase().startsWith('https://')
  const isTrustedSelfSigned = isHttps
    ? trustedHosts.some((entry) => entry.host === normalizeHostKey(displayUrl))
    : false
  const hasCertError = Boolean(viewState?.certError)
  const hasCrashed = Boolean(viewState?.crashed)
  const hasLoadError = Boolean(viewState?.error) && !hasCertError && !hasCrashed
  const currentZoom = viewState?.zoomFactor ?? service.zoomFactor ?? 1

  const applyZoom = (nextZoom: number): void => {
    const clamped = Number(Math.max(0.5, Math.min(2.0, nextZoom)).toFixed(2))
    void setViewZoom(service.id, clamped)
    const lock = useLockStore.getState()
    const canPersistZoom =
      !lock.protectAdminActions ||
      !lock.hasPassword ||
      (lock.adminUnlockedUntil !== null && lock.adminUnlockedUntil > Date.now())
    if (canPersistZoom) {
      void setServiceZoom(group.id, service.id, clamped)
    }
  }

  const handleTrustAndRetry = (): void => {
    const certError = viewState?.certError
    if (!certError) return
    requestProtectedAction(`trust certificate for ${certError.host}`, async () => {
      const ok = await trustHost({
        host: certError.host,
        fingerprint: certError.fingerprint,
        label: service.name
      })
      if (ok) {
        await navigateView(service.id, 'reload')
      }
    })
  }

  return (
    <div className="flex h-full flex-col">
      {/* Embedded Navigation Toolbar */}
      {!zenMode && (
      <div
        data-testid="service-toolbar"
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)'
        }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <button
            type="button"
            onClick={() => selectService(null)}
            aria-label="Back to Dashboard"
            className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-medium hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Icon icon="lucide:arrow-left" className="h-4 w-4" />
            <span className="hidden sm:inline">Dashboard</span>
          </button>

          <button
            type="button"
            aria-label="Go back"
            disabled={!viewState?.canGoBack}
            onClick={() => void navigateView(service.id, 'back')}
            className="touch-target flex cursor-pointer items-center justify-center rounded-xl border hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-35"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Icon icon="lucide:chevron-left" className="h-4 w-4" />
          </button>

          <button
            type="button"
            aria-label="Go forward"
            disabled={!viewState?.canGoForward}
            onClick={() => void navigateView(service.id, 'forward')}
            className="touch-target flex cursor-pointer items-center justify-center rounded-xl border hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-35"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Icon icon="lucide:chevron-right" className="h-4 w-4" />
          </button>

          <button
            type="button"
            aria-label="Reload service"
            onClick={() => void navigateView(service.id, 'reload')}
            className="touch-target flex cursor-pointer items-center justify-center rounded-xl border hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Icon
              icon={viewState?.loading ? 'lucide:loader-circle' : 'lucide:refresh-cw'}
              className={viewState?.loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
            />
          </button>

          <div
            className="ml-1 flex min-w-0 flex-1 items-center gap-2 rounded-xl border px-3 py-2"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)'
            }}
          >
            <Icon
              icon={
                hasCertError
                  ? 'lucide:shield-alert'
                  : isTrustedSelfSigned
                    ? 'lucide:shield-check'
                    : isHttps
                      ? 'lucide:lock'
                      : 'lucide:globe'
              }
              className={
                hasCertError
                  ? 'h-4 w-4 shrink-0 text-red-400'
                  : isTrustedSelfSigned
                    ? 'h-4 w-4 shrink-0 text-amber-400'
                    : isHttps
                      ? 'h-4 w-4 shrink-0 text-emerald-400'
                      : 'h-4 w-4 shrink-0 text-[var(--text-muted)]'
              }
            />
            <span className="truncate text-xs font-medium">{service.name}</span>
            <span
              className="hidden truncate font-mono text-[11px] md:inline"
              style={{ color: 'var(--text-muted)' }}
              title={displayUrl}
            >
              {displayUrl}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div
            className="hidden items-center rounded-xl border sm:flex"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)'
            }}
          >
            <button
              type="button"
              aria-label="Zoom out"
              disabled={currentZoom <= 0.5}
              onClick={() => applyZoom(currentZoom - 0.1)}
              className="flex h-9 w-8 cursor-pointer items-center justify-center rounded-l-xl hover:bg-[var(--bg-hover)] disabled:opacity-35"
            >
              <Icon icon="lucide:minus" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-testid="zoom-reset-button"
              aria-label="Reset zoom"
              onClick={() => applyZoom(1)}
              className="flex h-9 min-w-12 cursor-pointer items-center justify-center px-1.5 text-[11px] font-medium tabular-nums hover:bg-[var(--bg-hover)]"
            >
              {Math.round(currentZoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              disabled={currentZoom >= 2.0}
              onClick={() => applyZoom(currentZoom + 0.1)}
              className="flex h-9 w-8 cursor-pointer items-center justify-center rounded-r-xl hover:bg-[var(--bg-hover)] disabled:opacity-35"
            >
              <Icon icon="lucide:plus" className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            aria-label="Clear service session"
            title="Clear cookies & cache for this service"
            onClick={() =>
              requestProtectedAction(`clear session for ${service.name}`, () =>
                clearViewSession(service.id)
              )
            }
            className="touch-target flex cursor-pointer items-center justify-center rounded-xl border hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Icon icon="lucide:eraser" className="h-4 w-4" />
          </button>

          <button
            type="button"
            aria-label="Enter focus mode"
            title="Focus Mode (hide chrome)"
            onClick={() => setZenMode(true)}
            className="touch-target flex cursor-pointer items-center justify-center rounded-xl border hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Icon icon="lucide:maximize-2" className="h-4 w-4" />
          </button>

          {refreshIntervalSec >= 10 && (
            <span
              title={`Auto-refresh every ${refreshIntervalSec}s`}
              className="hidden rounded-lg border px-2 py-1.5 text-[11px] font-medium tabular-nums xl:inline-flex"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)'
              }}
            >
              ↻ {refreshIntervalSec}s
            </span>
          )}

          <button
            type="button"
            aria-label={service.pinned ? `Unpin ${service.name}` : `Pin ${service.name}`}
            aria-pressed={service.pinned}
            onClick={() =>
              requestProtectedAction('pin or unpin services', async () => {
                await togglePin(group.id, service.id)
              })
            }
            className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-medium hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Icon icon={service.pinned ? 'mdi:pin' : 'mdi:pin-outline'} className="h-4 w-4" />
            <span className="hidden sm:inline">{service.pinned ? 'Pinned' : 'Pin'}</span>
          </button>
        </div>
      </div>
      )}

      {viewState?.unresponsive && !hasCrashed && (
        <div
          role="alert"
          data-testid="view-unresponsive-banner"
          className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs text-amber-300"
        >
          <span>This service page is currently unresponsive.</span>
          <button
            type="button"
            onClick={() => void navigateView(service.id, 'force-reload')}
            className="cursor-pointer rounded-md border border-amber-500/40 px-2 py-0.5 text-[11px] font-medium hover:bg-amber-500/20"
          >
            Force Reload
          </button>
        </div>
      )}

      {blockedNavigationUrl && dismissedBlockedUrl !== blockedNavigationUrl && (
        <div
          role="alert"
          data-testid="view-blocked-nav-banner"
          className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs text-amber-300"
        >
          <span className="min-w-0 truncate">
            Blocked navigation outside allowed origin:{' '}
            <span className="font-mono">{blockedNavigationUrl}</span>
          </span>
          <button
            type="button"
            aria-label="Dismiss blocked navigation notice"
            onClick={() => setDismissedBlockedUrl(blockedNavigationUrl)}
            className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded hover:bg-amber-500/20"
          >
            <Icon icon="lucide:x" className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Loading progress strip */}
      <div className="h-0.5 w-full overflow-hidden" style={{ backgroundColor: 'var(--bg-app)' }}>
        {viewState?.loading && (
          <div
            data-testid="view-loading-bar"
            className="h-full w-full animate-pulse"
            style={{ backgroundColor: 'var(--accent)' }}
          />
        )}
      </div>

      {/* Native WebContentsView target region + fallback overlays */}
      <div ref={viewportRef} data-testid="service-viewport" className="relative min-h-0 flex-1 overflow-hidden">
        {hasCertError && viewState?.certError && (
          <div
            data-testid="cert-error-overlay"
            role="alert"
            className="flex h-full w-full items-center justify-center p-6"
            style={{ backgroundColor: 'var(--bg-app)' }}
          >
            <div
              className="flex w-full max-w-lg flex-col gap-4 rounded-2xl border border-amber-500/40 p-6 shadow-xl"
              style={{ backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                  <Icon icon="lucide:shield-alert" className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-base font-semibold">Untrusted TLS Certificate</h2>
                  <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    This host presented a certificate that could not be verified. HomeOS blocks untrusted HTTPS by default instead of disabling TLS checks globally.
                  </p>
                </div>
              </div>

              <dl
                className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-2 rounded-xl border p-4 text-xs"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <dt style={{ color: 'var(--text-muted)' }}>Host</dt>
                <dd className="break-all font-mono font-medium">{viewState.certError.host}</dd>
                <dt style={{ color: 'var(--text-muted)' }}>Error</dt>
                <dd className="break-all font-mono text-amber-300">{viewState.certError.error}</dd>
                <dt style={{ color: 'var(--text-muted)' }}>Issuer</dt>
                <dd className="break-all">{viewState.certError.issuerName}</dd>
                <dt style={{ color: 'var(--text-muted)' }}>Fingerprint</dt>
                <dd className="break-all font-mono text-[11px]">{viewState.certError.fingerprint}</dd>
              </dl>

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => selectService(null)}
                  className="touch-target cursor-pointer rounded-xl border px-4 text-sm font-medium hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleTrustAndRetry}
                  className="touch-target cursor-pointer rounded-xl bg-amber-500 px-4 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
                >
                  Trust This Host & Retry
                </button>
              </div>
            </div>
          </div>
        )}

        {hasCrashed && (
          <div
            data-testid="view-crash-overlay"
            role="alert"
            className="flex h-full w-full items-center justify-center p-6"
            style={{ backgroundColor: 'var(--bg-app)' }}
          >
            <div
              className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-red-500/40 p-6 text-center shadow-xl"
              style={{ backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
                <Icon icon="lucide:alert-triangle" className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base font-semibold">Service Renderer Crashed</h2>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {service.name} stopped unexpectedly ({viewState?.crashReason ?? 'crashed'}).
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => selectService(null)}
                  className="touch-target cursor-pointer rounded-xl border px-4 text-sm font-medium hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => void navigateView(service.id, 'reload')}
                  className="touch-target cursor-pointer rounded-xl px-4 text-sm font-semibold text-white"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  Reload Service
                </button>
              </div>
            </div>
          </div>
        )}

        {hasLoadError && viewState?.error && (
          <div
            data-testid="view-error-overlay"
            role="alert"
            className="flex h-full w-full items-center justify-center p-6"
            style={{ backgroundColor: 'var(--bg-app)' }}
          >
            <div
              className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border p-6 text-center shadow-xl"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)'
              }}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
                <Icon icon="lucide:wifi-off" className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base font-semibold">Unable to Load Service</h2>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {viewState.error.description} (code {viewState.error.code})
                </p>
                <p className="mt-1 break-all font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {viewState.error.url}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => selectService(null)}
                  className="touch-target cursor-pointer rounded-xl border px-4 text-sm font-medium hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => void navigateView(service.id, 'reload')}
                  className="touch-target cursor-pointer rounded-xl px-4 text-sm font-semibold text-white"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  Retry
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
