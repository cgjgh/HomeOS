import { Icon } from '@iconify/react'
import { cn } from '@/lib/cn'
import { resolveTheme, useAppStore } from '@/stores/useAppStore'
import { TopBar } from './TopBar'
import { Sidebar } from './Sidebar'
import { DashboardPlaceholder } from '@/components/dashboard/DashboardPlaceholder'
import { AppSettingsDialog } from '@/components/settings/AppSettingsDialog'

export function ShellLayout(): React.JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const error = useAppStore((s) => s.error)
  const clearError = useAppStore((s) => s.clearError)

  const effectiveTheme = resolveTheme(settings.theme)

  return (
    <div
      data-testid="homeos-shell"
      data-theme={effectiveTheme}
      data-reduced-motion={settings.reducedMotion ? 'true' : 'false'}
      className={cn(
        'flex h-screen w-screen flex-col overflow-hidden',
        effectiveTheme === 'dark' ? 'theme-dark' : 'theme-light',
        settings.reducedMotion && 'reduced-motion'
      )}
      style={{
        backgroundColor: 'var(--bg-app)',
        color: 'var(--text-primary)'
      }}
    >
      <TopBar />

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 border-b border-red-500/40 bg-red-500/15 px-4 py-2 text-xs text-red-300"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={clearError}
            aria-label="Dismiss error"
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded hover:bg-red-500/20"
          >
            <Icon icon="lucide:x" className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar />
        <main className="relative min-w-0 flex-1 overflow-hidden">
          <DashboardPlaceholder />
        </main>
      </div>

      <AppSettingsDialog />
    </div>
  )
}
