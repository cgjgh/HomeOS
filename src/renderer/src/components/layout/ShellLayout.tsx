import { useEffect, useRef } from 'react'
import { Icon } from '@iconify/react'
import { classifyInputType, findEditableTarget } from '@shared/inputEngine'
import { cn } from '@/lib/cn'
import { resolveTheme, useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useViewStore } from '@/stores/useViewStore'
import { setLastShellTarget, useKeyboardStore } from '@/stores/useKeyboardStore'
import { useLockStore } from '@/stores/useLockStore'
import { TopBar } from './TopBar'
import { Sidebar } from './Sidebar'
import { DashboardView } from '@/components/dashboard/DashboardView'
import { ServiceStage } from '@/components/dashboard/ServiceStage'
import { AppSettingsDialog } from '@/components/settings/AppSettingsDialog'
import { ServiceManagerDialog } from '@/components/settings/ServiceManagerDialog'
import { KeyboardSettingsDialog } from '@/components/settings/KeyboardSettingsDialog'
import { NetworkSettingsDialog } from '@/components/settings/NetworkSettingsDialog'
import { PowerControlsDialog } from '@/components/settings/PowerControlsDialog'
import { VirtualKeyboard } from '@/components/keyboard/VirtualKeyboard'
import { LockScreenOverlay } from '@/components/lock/LockScreenOverlay'
import { UpdateBanner } from '@/components/updater/UpdateBanner'

export function ShellLayout(): React.JSX.Element {
  const lastShellInputRef = useRef<HTMLElement | null>(null)
  const lastActivitySentRef = useRef(0)

  const settings = useAppStore((s) => s.settings)
  const activeDialog = useAppStore((s) => s.activeDialog)
  const closeDialog = useAppStore((s) => s.closeDialog)
  const appError = useAppStore((s) => s.error)
  const clearAppError = useAppStore((s) => s.clearError)

  const activeServiceId = useServicesStore((s) => s.activeServiceId)
  const servicesError = useServicesStore((s) => s.error)
  const clearServicesError = useServicesStore((s) => s.clearError)

  const viewStates = useViewStore((s) => s.viewStates)
  const viewError = useViewStore((s) => s.error)
  const clearViewError = useViewStore((s) => s.clearError)
  const setOverlayHidden = useViewStore((s) => s.setOverlayHidden)

  const isLocked = useLockStore((s) => s.isLocked)

  const activeViewState = activeServiceId ? viewStates[activeServiceId] : undefined
  const shouldHideNativeView =
    activeDialog !== null ||
    isLocked ||
    Boolean(activeViewState?.error) ||
    Boolean(activeViewState?.certError)

  useEffect(() => {
    void setOverlayHidden(shouldHideNativeView)
  }, [shouldHideNativeView, setOverlayHidden])

  // Close open dialogs when the screen locks
  useEffect(() => {
    if (isLocked && activeDialog !== null) {
      closeDialog()
    }
  }, [isLocked, activeDialog, closeDialog])

  // Throttled user activity reporting for main-process idle lock timer
  useEffect(() => {
    const report = (): void => {
      const now = Date.now()
      if (now - lastActivitySentRef.current < 2000) return
      lastActivitySentRef.current = now
      window.homeos?.reportUserActivity()
    }

    const events = ['pointerdown', 'keydown', 'touchstart', 'mousemove'] as const
    for (const evt of events) {
      window.addEventListener(evt, report, { passive: true })
    }
    return () => {
      for (const evt of events) {
        window.removeEventListener(evt, report)
      }
    }
  }, [])

  // Track shell input focus to auto-open virtual keyboard when enabled
  useEffect(() => {
    const handleFocusIn = (event: FocusEvent): void => {
      const target = findEditableTarget(event.target)
      if (!target) return
      lastShellInputRef.current = target
      setLastShellTarget(target)
      const currentSettings = useAppStore.getState().settings
      if (currentSettings.keyboardShowOnFocus) {
        useKeyboardStore
          .getState()
          .openForShell(classifyInputType(target), currentSettings.keyboardAutoNumeric)
      }
    }

    document.addEventListener('focusin', handleFocusIn, true)
    return () => {
      document.removeEventListener('focusin', handleFocusIn, true)
    }
  }, [])

  // Hide embedded-view keyboard if user leaves the service view
  useEffect(() => {
    const kb = useKeyboardStore.getState()
    if (kb.visible && kb.targetMode === 'view' && kb.targetServiceId !== activeServiceId) {
      kb.hide()
    }
  }, [activeServiceId])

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
      <UpdateBanner />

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

      {activeDialog === null && !isLocked && (
        <VirtualKeyboard getShellTarget={() => lastShellInputRef.current} />
      )}

      <AppSettingsDialog />
      <ServiceManagerDialog />
      <KeyboardSettingsDialog />
      <NetworkSettingsDialog />
      <PowerControlsDialog />

      {isLocked && <LockScreenOverlay />}
    </div>
  )
}
