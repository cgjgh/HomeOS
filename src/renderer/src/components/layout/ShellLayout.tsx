import { useEffect } from 'react'
import { Icon } from '@iconify/react'
import { cn } from '@/lib/cn'
import { resolveTheme, useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useViewStore } from '@/stores/useViewStore'
import { TopBar } from './TopBar'
import { Sidebar } from './Sidebar'
import { DashboardView } from '@/components/dashboard/DashboardView'
import { ServiceStage } from '@/components/dashboard/ServiceStage'
import { AppSettingsDialog } from '@/components/settings/AppSettingsDialog'
import { ServiceManagerDialog } from '@/components/settings/ServiceManagerDialog'

export function ShellLayout(): React.JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const activeDialog = useAppStore((s) => s.activeDialog)
  const appError = useAppStore((s) => s.error)
  const clearAppError = useAppStore((s) => s.clearError)

  const activeServiceId = useServicesStore((s) => s.activeServiceId)
  const servicesError = useServicesStore((s) => s.error)
  const clearServicesError = useServicesStore((s) => s.clearError)

  const viewStates = useViewStore((s) => s.viewStates)
  const viewError = useViewStore((s) => s.error)
  const clearViewError = useViewStore((s) => s.clearError)
  const setOverlayHidden = useViewStore((s) => s.setOverlayHidden)

  const activeViewState = activeServiceId ? viewStates[activeServiceId] : undefined
  const shouldHideNativeView =
    activeDialog !== null ||
    Boolean(activeViewState?.error) ||
    Boolean(activeViewState?.certError)

  useEffect(() => {
    void setOverlayHidden(shouldHideNativeView)
  }, [shouldHideNativeView, setOverlayHidden])

  const effectiveTheme = resolveTheme(settings.theme)
  const bannerError = appError ?? servicesError ?? viewError

  const handleDismissError = (): void => {
    if (appError) clearAppError()
    else if (servicesError) clearServicesError()
    else clearViewError()
  }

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

      {bannerError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 border-b border-red-500/40 bg-red-500/15 px-4 py-2 text-xs text-red-300"
        >
          <span>{bannerError}</span>
          <button
            type="button"
            onClick={handleDismissError}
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
          {activeServiceId ? <ServiceStage /> : <DashboardView />}
        </main>
      </div>

      <AppSettingsDialog />
      <ServiceManagerDialog />
    </div>
  )
}
