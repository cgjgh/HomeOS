import { Icon } from '@iconify/react'
import { cn } from '@/lib/cn'
import { getPinnedServices } from '@/lib/servicesFilter'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'

export function Sidebar(): React.JSX.Element {
  const collapsed = useAppStore((s) => s.settings.sidebarCollapsed)
  const enableHealthChecks = useAppStore((s) => s.settings.enableHealthChecks)
  const appInfo = useAppStore((s) => s.appInfo)
  const activeDialog = useAppStore((s) => s.activeDialog)
  const dialogParent = useAppStore((s) => s.dialogParent)
  const requestProtectedDialog = useAppStore((s) => s.requestProtectedDialog)

  const config = useServicesStore((s) => s.config)
  const healthMap = useServicesStore((s) => s.healthMap)
  const activeServiceId = useServicesStore((s) => s.activeServiceId)
  const selectService = useServicesStore((s) => s.selectService)

  const pinnedServices = getPinnedServices(config)
  const isDashboardActive = activeServiceId === null

  return (
    <aside
      data-testid="sidebar"
      data-collapsed={collapsed ? 'true' : 'false'}
      className={cn(
        'wallpaper-glass flex shrink-0 flex-col justify-between border-r p-2.5 transition-[width] duration-200',
        collapsed ? 'w-[72px]' : 'w-60'
      )}
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)'
      }}
    >
      <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto" aria-label="Primary navigation">
        <button
          type="button"
          onClick={() => selectService(null)}
          aria-label="Dashboard"
          aria-current={isDashboardActive ? 'page' : undefined}
          title="Dashboard"
          className={cn(
            'touch-target flex shrink-0 cursor-pointer items-center gap-3 rounded-xl px-3 font-medium transition-colors',
            collapsed && 'justify-center px-0',
            !isDashboardActive && 'hover:bg-[var(--bg-hover)]'
          )}
          style={
            isDashboardActive
              ? {
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)'
                }
              : undefined
          }
        >
          <Icon icon="lucide:layout-grid" className="h-5 w-5 shrink-0" />
          {!collapsed && <span className="truncate text-sm">Dashboard</span>}
        </button>

        <div className="mt-4 flex flex-col gap-1" data-testid="pinned-services-section">
          {!collapsed && (
            <div
              className="mb-1 px-3 text-[11px] font-semibold tracking-wider uppercase"
              style={{ color: 'var(--text-muted)' }}
            >
              Pinned Services
            </div>
          )}

          {pinnedServices.length === 0 ? (
            !collapsed && (
              <div
                className="mx-1 rounded-xl border border-dashed p-3 text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-muted)'
                }}
              >
                Pin services from the dashboard for quick access.
              </div>
            )
          ) : (
            pinnedServices.map(({ service }) => {
              const active = activeServiceId === service.id
              const health =
                enableHealthChecks && service.healthCheck !== false
                  ? healthMap[service.id]
                  : undefined
              const healthLabel = health
                ? health.status === 'online'
                  ? `Online${health.latencyMs !== undefined ? ` · ${health.latencyMs}ms` : ''}`
                  : health.status === 'offline'
                    ? 'Offline'
                    : 'Unknown'
                : ''
              return (
                <button
                  key={service.id}
                  type="button"
                  onClick={() => selectService(service.id)}
                  aria-label={service.name}
                  aria-current={active ? 'page' : undefined}
                  title={health ? `${service.name} (${healthLabel})` : service.name}
                  className={cn(
                    'touch-target flex shrink-0 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
                    collapsed && 'justify-center px-0',
                    !active && 'hover:bg-[var(--bg-hover)]'
                  )}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent)'
                        }
                      : undefined
                  }
                >
                  <span className="relative flex shrink-0 items-center justify-center">
                    <Icon icon={service.icon} className="h-5 w-5 shrink-0" />
                    {collapsed && health && (
                      <span
                        data-testid="sidebar-health-dot"
                        data-status={health.status}
                        aria-hidden="true"
                        title={healthLabel}
                        className={cn(
                          'absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full ring-2 ring-[var(--bg-surface)]',
                          health.status === 'online'
                            ? 'bg-emerald-400'
                            : health.status === 'offline'
                              ? 'bg-red-400'
                              : 'bg-zinc-500'
                        )}
                      />
                    )}
                  </span>
                  {!collapsed && <span className="min-w-0 flex-1 truncate text-left">{service.name}</span>}
                  {!collapsed && health && (
                    <span
                      data-testid="sidebar-health-dot"
                      data-status={health.status}
                      aria-hidden="true"
                      title={healthLabel}
                      className={cn(
                        'ml-auto h-2 w-2 shrink-0 rounded-full',
                        health.status === 'online'
                          ? 'bg-emerald-400'
                          : health.status === 'offline'
                            ? 'bg-red-400'
                            : 'bg-zinc-500'
                      )}
                    />
                  )}
                </button>
              )
            })
          )}
        </div>
      </nav>

      <div
        className="flex flex-col gap-1 border-t pt-2.5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <button
          type="button"
          onClick={() => requestProtectedDialog('service-manager')}
          aria-label="Manage Services"
          title="Manage Services"
          className={cn(
            'touch-target flex cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors hover:bg-[var(--bg-hover)]',
            collapsed && 'justify-center px-0',
            activeDialog === 'service-manager' && 'bg-[var(--bg-hover)]'
          )}
        >
          <Icon icon="lucide:layers" className="h-5 w-5 shrink-0" />
          {!collapsed && <span className="truncate">Manage Services</span>}
        </button>

        <button
          type="button"
          onClick={() => requestProtectedDialog('app-settings')}
          aria-label="Settings"
          title="Settings"
          className={cn(
            'touch-target flex cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors hover:bg-[var(--bg-hover)]',
            collapsed && 'justify-center px-0',
            (activeDialog === 'app-settings' || dialogParent === 'app-settings') &&
              'bg-[var(--bg-hover)]'
          )}
        >
          <Icon icon="lucide:settings" className="h-5 w-5 shrink-0" />
          {!collapsed && <span className="truncate">Settings</span>}
        </button>

        <button
          type="button"
          onClick={() => requestProtectedDialog('power-controls')}
          aria-label="Power Controls"
          title="Power Controls"
          className={cn(
            'touch-target flex cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-medium text-red-400 transition-colors hover:bg-red-500/10',
            collapsed && 'justify-center px-0',
            activeDialog === 'power-controls' && 'bg-red-500/15'
          )}
        >
          <Icon icon="lucide:power" className="h-5 w-5 shrink-0" />
          {!collapsed && <span className="truncate">Power</span>}
        </button>

        {!collapsed && appInfo && (
          <div
            className="mt-1 flex items-center justify-between px-3 text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>v{appInfo.version}</span>
          </div>
        )}
      </div>
    </aside>
  )
}
