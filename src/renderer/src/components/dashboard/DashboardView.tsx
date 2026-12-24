import { useEffect } from 'react'
import { Icon } from '@iconify/react'
import { filterServiceGroups } from '@/lib/servicesFilter'
import { useAppStore } from '@/stores/useAppStore'
import { useLockStore } from '@/stores/useLockStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { ServiceCard } from './ServiceCard'
import { SystemStatsStrip } from '@/components/system/SystemStatsStrip'
import { WeatherWidget } from '@/components/weather/WeatherWidget'

export function DashboardView(): React.JSX.Element {
  const appInfo = useAppStore((s) => s.appInfo)
  const enableHealthChecks = useAppStore((s) => s.settings.enableHealthChecks)
  const searchQuery = useAppStore((s) => s.searchQuery)
  const setSearchQuery = useAppStore((s) => s.setSearchQuery)
  const requestProtectedDialog = useAppStore((s) => s.requestProtectedDialog)
  const settingsRecovered = useAppStore((s) => s.recoveredFromCorruption)
  const settingsRecoveryMessage = useAppStore((s) => s.recoveryMessage)
  const isLocked = useLockStore((s) => s.isLocked)

  const config = useServicesStore((s) => s.config)
  const stats = useServicesStore((s) => s.stats)
  const loading = useServicesStore((s) => s.loading)
  const healthMap = useServicesStore((s) => s.healthMap)
  const checkHealth = useServicesStore((s) => s.checkHealth)
  const servicesRecovered = useServicesStore((s) => s.recoveredFromCorruption)
  const servicesRecoveryMessage = useServicesStore((s) => s.recoveryMessage)
  const selectService = useServicesStore((s) => s.selectService)
  const togglePin = useServicesStore((s) => s.togglePin)

  useEffect(() => {
    if (!enableHealthChecks || isLocked || config.groups.length === 0) return
    void checkHealth()
    const timer = window.setInterval(() => {
      void checkHealth()
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [enableHealthChecks, isLocked, config.groups.length, checkHealth])

  const filteredGroups = filterServiceGroups(config, searchQuery)
  const hasQuery = searchQuery.trim().length > 0

  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col gap-6 overflow-y-auto p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            {stats.totalGroups} {stats.totalGroups === 1 ? 'group' : 'groups'} ·{' '}
            {stats.totalServices} {stats.totalServices === 1 ? 'service' : 'services'} ·{' '}
            {stats.pinnedServices} pinned
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => requestProtectedDialog('wallpaper-settings')}
            className="wallpaper-glass touch-target flex cursor-pointer items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)'
            }}
          >
            <Icon icon="lucide:image" className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            Wallpaper
          </button>
          <button
            type="button"
            onClick={() => requestProtectedDialog('service-manager')}
            className="touch-target flex cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-medium text-white transition-colors"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Icon icon="lucide:layers" className="h-4 w-4" />
            Manage Services
          </button>
        </div>
      </div>

      {settingsRecovered && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-300"
        >
          <Icon icon="lucide:triangle-alert" className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <div className="font-semibold">Configuration recovered</div>
            <p className="mt-0.5 text-xs opacity-90">
              Corrupted app settings were quarantined and reset to safe defaults.
              {settingsRecoveryMessage ? ` (${settingsRecoveryMessage})` : ''}
            </p>
          </div>
        </div>
      )}

      {servicesRecovered && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-300"
        >
          <Icon icon="lucide:triangle-alert" className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <div className="font-semibold">Services catalog recovered</div>
            <p className="mt-0.5 text-xs opacity-90">
              Corrupted services.yaml was quarantined and restored from starter defaults.
              {servicesRecoveryMessage ? ` (${servicesRecoveryMessage})` : ''}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span
          className="wallpaper-glass inline-flex items-center gap-1.5 rounded-full border px-3 py-1"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)'
          }}
        >
          <Icon icon="lucide:shield-check" className="h-3.5 w-3.5 text-emerald-400" />
          Hardened sandbox
        </span>
        {appInfo && (
          <span
            className="wallpaper-glass inline-flex items-center gap-1.5 rounded-full border px-3 py-1"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)'
            }}
          >
            <Icon icon="lucide:cpu" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            {appInfo.platform} / {appInfo.arch}
          </span>
        )}
      </div>

      <SystemStatsStrip />

      <WeatherWidget />

      {loading && config.groups.length === 0 ? (
        <div className="py-12 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          Loading services...
        </div>
      ) : filteredGroups.length === 0 ? (
        <div
          className="wallpaper-glass flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed p-12 text-center"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)'
          }}
        >
          <Icon icon="lucide:search-x" className="h-8 w-8" style={{ color: 'var(--text-muted)' }} />
          <div>
            <div className="text-sm font-semibold">
              {hasQuery ? `No services match "${searchQuery.trim()}"` : 'No services configured'}
            </div>
            <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
              {hasQuery
                ? 'Try another search term or clear your filter.'
                : 'Open Manage Services to add your first group and dashboard.'}
            </p>
          </div>
          {hasQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="touch-target cursor-pointer rounded-xl border px-4 text-sm font-medium hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Clear search
            </button>
          ) : (
            <button
              type="button"
              onClick={() => requestProtectedDialog('service-manager')}
              className="touch-target cursor-pointer rounded-xl px-4 text-sm font-medium text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Add Services
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-7 pb-6">
          {filteredGroups.map((group) => (
            <section key={group.id} data-testid="service-group" data-group-id={group.id}>
              <div className="mb-3 flex items-center gap-2">
                <Icon icon={group.icon} className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                <h2 className="text-base font-semibold">{group.name}</h2>
                <span
                  className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-muted)'
                  }}
                >
                  {group.services.length}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {group.services.map((service) => (
                  <ServiceCard
                    key={service.id}
                    service={service}
                    health={enableHealthChecks ? healthMap[service.id] : undefined}
                    onOpen={(serviceId) => selectService(serviceId)}
                    onTogglePin={(serviceId) => void togglePin(group.id, serviceId)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
