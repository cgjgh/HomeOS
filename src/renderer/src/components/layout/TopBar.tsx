import { useEffect, useState } from 'react'
import { Icon } from '@iconify/react'
import { cn } from '@/lib/cn'
import { useClock } from '@/hooks/useClock'
import { findServiceById } from '@/lib/servicesFilter'
import { resolveTheme, useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { useLockStore } from '@/stores/useLockStore'
import { useSystemStore } from '@/stores/useSystemStore'
import { useWeatherStore } from '@/stores/useWeatherStore'
import { formatTemperature } from '@shared/weatherSchemas'
import { WeatherIcon } from '@/components/weather/WeatherIcon'

export function TopBar(): React.JSX.Element {
  const { time, date } = useClock()
  const appInfo = useAppStore((s) => s.appInfo)
  const settings = useAppStore((s) => s.settings)
  const searchQuery = useAppStore((s) => s.searchQuery)
  const isFullscreen = useAppStore((s) => s.isFullscreen)
  const isMaximized = useAppStore((s) => s.isMaximized)
  const activeDialog = useAppStore((s) => s.activeDialog)
  const pendingProtectedDialog = useAppStore((s) => s.pendingProtectedDialog)
  const pendingProtectedAction = useAppStore((s) => s.pendingProtectedAction)
  const requiresRestart = useAppStore((s) => s.requiresRestart)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)
  const toggleTheme = useAppStore((s) => s.toggleTheme)
  const toggleFullscreen = useAppStore((s) => s.toggleFullscreen)
  const minimizeWindow = useAppStore((s) => s.minimizeWindow)
  const toggleMaximizeWindow = useAppStore((s) => s.toggleMaximizeWindow)
  const setSearchQuery = useAppStore((s) => s.setSearchQuery)
  const openDialog = useAppStore((s) => s.openDialog)
  const requestProtectedDialog = useAppStore((s) => s.requestProtectedDialog)
  const requestProtectedAction = useAppStore((s) => s.requestProtectedAction)

  const config = useServicesStore((s) => s.config)
  const activeServiceId = useServicesStore((s) => s.activeServiceId)
  const selectService = useServicesStore((s) => s.selectService)
  const keyboardVisible = useKeyboardStore((s) => s.visible)
  const toggleKeyboard = useKeyboardStore((s) => s.toggleManual)
  const hasLockPassword = useLockStore((s) => s.hasPassword)
  const protectAdminActions = useLockStore((s) => s.protectAdminActions)
  const adminUnlockedUntil = useLockStore((s) => s.adminUnlockedUntil)
  const isLocked = useLockStore((s) => s.isLocked)
  const lockNow = useLockStore((s) => s.lockNow)
  const lockAdmin = useLockStore((s) => s.lockAdmin)
  const stats = useSystemStore((s) => s.stats)
  const weatherEnabled = useWeatherStore((s) => s.enabled)
  const weatherShowInTopBar = useWeatherStore((s) => s.showInTopBar)
  const weatherUnitSystem = useWeatherStore((s) => s.unitSystem)
  const weatherSnapshot = useWeatherStore((s) => s.lastSnapshot)

  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (adminUnlockedUntil === null) return
    setNowMs(Date.now())
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [adminUnlockedUntil])

  const activeService = activeServiceId ? findServiceById(config, activeServiceId)?.service : null
  const effectiveTheme = resolveTheme(settings.theme)
  const showWindowControls = !appInfo?.isKiosk && !isFullscreen
  const isModalOpen =
    activeDialog !== null ||
    pendingProtectedDialog !== null ||
    pendingProtectedAction !== null ||
    isLocked
  const canDragWindow = !isModalOpen && !isFullscreen && !appInfo?.isKiosk
  const isOnline = Boolean(stats?.network?.ip4)
  const isAdminSessionActive =
    protectAdminActions &&
    hasLockPassword &&
    adminUnlockedUntil !== null &&
    adminUnlockedUntil > nowMs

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
      className={cn(
        'wallpaper-glass flex h-16 shrink-0 items-center justify-between gap-3 border-b px-3',
        canDragWindow && 'app-drag'
      )}
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)'
      }}
    >
      <div className="app-no-drag flex items-center gap-2">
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
          <img
            src="./icon.svg"
            alt=""
            aria-hidden="true"
            className="h-8 w-8 shrink-0 rounded-lg"
          />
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

      <div className="app-no-drag flex max-w-md flex-1 items-center">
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

      <div className="app-no-drag flex items-center gap-1.5">
        {weatherEnabled && weatherShowInTopBar && weatherSnapshot && (
          <button
            type="button"
            data-testid="topbar-weather-chip"
            onClick={() => requestProtectedDialog('weather-settings')}
            aria-label="Weather summary"
            title={`${weatherSnapshot.locationName}: ${formatTemperature(weatherSnapshot.current.temperatureC, weatherUnitSystem)}`}
            className="hidden h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold tabular-nums transition-colors hover:bg-[var(--bg-hover)] md:flex"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)'
            }}
          >
            <WeatherIcon
              code={weatherSnapshot.current.weatherCode}
              isDay={weatherSnapshot.current.isDay}
              className="h-4 w-4"
            />
            <span>{formatTemperature(weatherSnapshot.current.temperatureC, weatherUnitSystem)}</span>
          </button>
        )}

        <button
          type="button"
          data-testid="topbar-stats-chip"
          onClick={() => requestProtectedDialog('network-settings')}
          aria-label="System telemetry summary"
          title="Open Network Settings"
          className="hidden h-9 cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 text-[11px] font-medium tabular-nums transition-colors hover:bg-[var(--bg-hover)] lg:flex"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)'
          }}
        >
          <span>CPU {stats?.cpu ? `${stats.cpu.usagePercent}%` : '—'}</span>
          <span>RAM {stats?.memory ? `${stats.memory.usagePercent}%` : '—'}</span>
          <span
            className={cn('h-2 w-2 rounded-full', isOnline ? 'bg-emerald-400' : 'bg-red-400')}
            aria-label={isOnline ? 'Network online' : 'Network offline'}
          />
        </button>

        {requiresRestart && (
          <button
            type="button"
            onClick={() => requestProtectedDialog('app-settings')}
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
          onClick={() => openDialog('hardware-controls')}
          aria-label="Hardware controls"
          title="Display & Audio controls"
          className="touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
        >
          <Icon icon="lucide:sliders-horizontal" className="h-5 w-5" />
        </button>

        <button
          type="button"
          data-keyboard-toggle="true"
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

        {isAdminSessionActive && (
          <button
            type="button"
            data-testid="topbar-lock-admin-btn"
            onClick={() => void lockAdmin()}
            aria-label="Lock admin mode"
            title="Admin unlocked — click to lock admin actions"
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent)',
              color: 'var(--accent)'
            }}
          >
            <Icon icon="lucide:shield-check" className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Admin</span>
          </button>
        )}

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

        {showWindowControls && (
          <div
            data-testid="window-controls"
            className="ml-1 flex items-center gap-0.5 pl-1.5"
            style={{ borderLeft: '1px solid var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => void minimizeWindow()}
              aria-label="Minimize window"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
            >
              <Icon icon="lucide:minus" className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void toggleMaximizeWindow()}
              aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
            >
              <Icon icon={isMaximized ? 'lucide:copy' : 'lucide:square'} className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                requestProtectedAction('quit HomeOS', () => void window.homeos?.quit())
              }
              aria-label="Close window"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg hover:bg-red-500/20 hover:text-red-400"
            >
              <Icon icon="lucide:x" className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  )
}
