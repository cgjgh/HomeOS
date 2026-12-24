import { Icon } from '@iconify/react'
import { cn } from '@/lib/cn'
import { useClock } from '@/hooks/useClock'
import { findServiceById } from '@/lib/servicesFilter'
import { resolveTheme, useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { useLockStore } from '@/stores/useLockStore'

export function TopBar(): React.JSX.Element {
  const { time, date } = useClock()
  const settings = useAppStore((s) => s.settings)
  const searchQuery = useAppStore((s) => s.searchQuery)
  const isFullscreen = useAppStore((s) => s.isFullscreen)
  const requiresRestart = useAppStore((s) => s.requiresRestart)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)
  const toggleTheme = useAppStore((s) => s.toggleTheme)
  const toggleFullscreen = useAppStore((s) => s.toggleFullscreen)
  const setSearchQuery = useAppStore((s) => s.setSearchQuery)
  const openDialog = useAppStore((s) => s.openDialog)

  const config = useServicesStore((s) => s.config)
  const activeServiceId = useServicesStore((s) => s.activeServiceId)
  const selectService = useServicesStore((s) => s.selectService)
  const keyboardVisible = useKeyboardStore((s) => s.visible)
  const toggleKeyboard = useKeyboardStore((s) => s.toggleManual)
  const hasLockPassword = useLockStore((s) => s.hasPassword)
  const lockNow = useLockStore((s) => s.lockNow)

  const activeService = activeServiceId ? findServiceById(config, activeServiceId)?.service : null
  const effectiveTheme = resolveTheme(settings.theme)

  const handleReload = (): void => {
    void window.homeos?.reload()
  }

  const handleSearchChange = (value: string): void => {
    setSearchQuery(value)
    if (activeServiceId && value.trim().length > 0) {
      selectService(null)
    }
  }

  return (
    <header
      className="flex h-16 shrink-0 items-center justify-between gap-3 border-b px-3"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)'
      }}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => void toggleSidebar()}
          aria-label="Toggle sidebar"
          className="touch-target flex cursor-pointer items-center justify-center rounded-lg border border-transparent transition-colors hover:bg-[var(--bg-hover)]"
        >
          <Icon icon="lucide:panel-left" className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => selectService(null)}
          className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-[var(--bg-hover)]"
        >
          <div
            className="flex h-8 w-8 items-center justify-center rounded-lg text-sm font-bold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            H
          </div>
          <div className="hidden sm:block">
            <div className="text-sm leading-tight font-semibold">HomeOS</div>
            <div
              data-testid="topbar-subtitle"
              className="max-w-36 truncate text-xs leading-tight"
              style={{ color: 'var(--text-muted)' }}
            >
              {activeService ? activeService.name : 'Dashboard'}
            </div>
          </div>
        </button>
      </div>

      <div className="flex max-w-md flex-1 items-center">
        <div
          className="flex w-full items-center gap-2 rounded-xl border px-3"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)'
          }}
        >
          <Icon icon="lucide:search" className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Search services..."
            aria-label="Search services"
            className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-hover)]"
            >
              <Icon icon="lucide:x" className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        {requiresRestart && (
          <button
            type="button"
            onClick={() => openDialog('app-settings')}
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 text-xs font-medium text-amber-400 hover:bg-amber-500/25"
          >
            <Icon icon="lucide:rotate-ccw" className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Restart required</span>
          </button>
        )}

        <div
          className="mr-1 hidden flex-col items-end pr-2 text-right sm:flex"
          style={{ borderRight: '1px solid var(--border-subtle)' }}
          data-testid="topbar-clock"
        >
          <span className="text-sm leading-tight font-semibold tabular-nums">{time}</span>
          <span className="text-[11px] leading-tight" style={{ color: 'var(--text-muted)' }}>
            {date}
          </span>
        </div>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleKeyboard()}
          aria-label="Toggle virtual keyboard"
          aria-pressed={keyboardVisible}
          className={cn(
            'touch-target flex cursor-pointer items-center justify-center rounded-lg transition-colors',
            keyboardVisible
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'hover:bg-[var(--bg-hover)]'
          )}
        >
          <Icon icon="lucide:keyboard" className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => void toggleTheme()}
          aria-label={`Switch to ${effectiveTheme === 'dark' ? 'light' : 'dark'} theme`}
          className="touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
        >
          <Icon
            icon={effectiveTheme === 'dark' ? 'lucide:sun' : 'lucide:moon'}
            className="h-5 w-5"
          />
        </button>

        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          className={cn(
            'touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]'
          )}
        >
          <Icon
            icon={isFullscreen ? 'lucide:minimize-2' : 'lucide:maximize-2'}
            className="h-5 w-5"
          />
        </button>

        {hasLockPassword && (
          <button
            type="button"
            onClick={() => void lockNow()}
            aria-label="Lock screen"
            className="touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
          >
            <Icon icon="lucide:lock" className="h-5 w-5" />
          </button>
        )}

        <button
          type="button"
          onClick={handleReload}
          aria-label="Reload application"
          className="touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
        >
          <Icon icon="lucide:refresh-cw" className="h-5 w-5" />
        </button>
      </div>
    </header>
  )
}
