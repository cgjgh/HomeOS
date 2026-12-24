import { Icon } from '@iconify/react'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/stores/useAppStore'

export function Sidebar(): React.JSX.Element {
  const collapsed = useAppStore((s) => s.settings.sidebarCollapsed)
  const appInfo = useAppStore((s) => s.appInfo)
  const activeDialog = useAppStore((s) => s.activeDialog)
  const openDialog = useAppStore((s) => s.openDialog)

  return (
    <aside
      data-testid="sidebar"
      data-collapsed={collapsed ? 'true' : 'false'}
      className={cn(
        'flex shrink-0 flex-col justify-between border-r p-2.5 transition-[width] duration-200',
        collapsed ? 'w-[72px]' : 'w-60'
      )}
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)'
      }}
    >
      <nav className="flex flex-col gap-1" aria-label="Primary navigation">
        <button
          type="button"
          className={cn(
            'touch-target flex cursor-pointer items-center gap-3 rounded-xl px-3 font-medium transition-colors',
            collapsed && 'justify-center px-0'
          )}
          style={{
            backgroundColor: 'var(--accent-soft)',
            color: 'var(--accent)'
          }}
        >
          <Icon icon="lucide:layout-grid" className="h-5 w-5 shrink-0" />
          {!collapsed && <span className="truncate text-sm">Dashboard</span>}
        </button>

        {!collapsed && (
          <div className="mt-5 px-3">
            <div
              className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
              style={{ color: 'var(--text-muted)' }}
            >
              Pinned Services
            </div>
            <div
              className="rounded-xl border border-dashed p-3 text-xs"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)'
              }}
            >
              Service catalog arrives in Phase 2.
            </div>
          </div>
        )}
      </nav>

      <div className="flex flex-col gap-1 border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
        <button
          type="button"
          onClick={() => openDialog('app-settings')}
          aria-label="App Settings"
          className={cn(
            'touch-target flex cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors hover:bg-[var(--bg-hover)]',
            collapsed && 'justify-center px-0',
            activeDialog === 'app-settings' && 'bg-[var(--bg-hover)]'
          )}
        >
          <Icon icon="lucide:settings" className="h-5 w-5 shrink-0" />
          {!collapsed && <span className="truncate">App Settings</span>}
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
