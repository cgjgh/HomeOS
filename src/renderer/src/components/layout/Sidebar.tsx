import { Icon } from '@iconify/react'
import { cn } from '@/lib/cn'
import { getPinnedServices } from '@/lib/servicesFilter'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'

export function Sidebar(): React.JSX.Element {
  const collapsed = useAppStore((s) => s.settings.sidebarCollapsed)
  const appInfo = useAppStore((s) => s.appInfo)
  const activeDialog = useAppStore((s) => s.activeDialog)
  const requestProtectedDialog = useAppStore((s) => s.requestProtectedDialog)

  const config = useServicesStore((s) => s.config)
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
              return (
                <button
                  key={service.id}
                  type="button"
                  onClick={() => selectService(service.id)}
                  aria-label={service.name}
                  aria-current={active ? 'page' : undefined}
                  title={service.name}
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
                  <Icon icon={service.icon} className="h-5 w-5 shrink-0" />
                  {!collapsed && <span className="truncate">{service.name}</span>}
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
          onClick={() => requestProtectedDialog('keyboard-settings')}
          aria-label="Keyboard Settings"
          title="Keyboard Settings"
          className={cn(
            'touch-target flex cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors hover:bg-[var(--bg-hover)]',
            collapsed && 'justify-center px-0',
            activeDialog === 'keyboard-settings' && 'bg-[var(--bg-hover)]'
          )}
        >
          <Icon icon="lucide:keyboard" className="h-5 w-5 shrink-0" />
          {!collapsed && <span className="truncate">Keyboard</span>}
        </button>

        <button
          type="button"
          onClick={() => requestProtectedDialog('network-settings')}
          aria-label="Network Settings"
          title="Network Settings"
          className={cn(
            'touch-target flex cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors hover:bg-[var(--bg-hover)]',
            collapsed && 'justify-center px-0',
            activeDialog === 'network-settings' && 'bg-[var(--bg-hover)]'
          )}
        >
          <Icon icon="lucide:network" className="h-5 w-5 shrink-0" />
          {!collapsed && <span className="truncate">Network</span>}
        </button>

        <button
          type="button"
          onClick={() => requestProtectedDialog('app-settings')}
          aria-label="App Settings"
          title="App Settings"
          className={cn(
            'touch-target flex cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors hover:bg-[var(--bg-hover)]',
            collapsed && 'justify-center px-0',
            activeDialog === 'app-settings' && 'bg-[var(--bg-hover)]'
          )}
        >
          <Icon icon="lucide:settings" className="h-5 w-5 shrink-0" />
          {!collapsed && <span className="truncate">App Settings</span>}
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
            <span>
              {appInfo.platform} / {appInfo.arch}
            </span>
          </div>
        )}
      </div>
    </aside>
  )
}
