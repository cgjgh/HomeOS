import { useEffect, useRef } from 'react'
import { Icon } from '@iconify/react'
import {
  classifyInputType,
  findEditableTarget,
  findEditableTargetFromEvent,
  getDeepActiveElement
} from '@shared/inputEngine'
import { cn } from '@/lib/cn'
import { findServiceById } from '@/lib/servicesFilter'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { resolveTheme, useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useViewStore } from '@/stores/useViewStore'
import { useSystemStore } from '@/stores/useSystemStore'
import { setLastShellTarget, useKeyboardStore } from '@/stores/useKeyboardStore'
import { useLockStore } from '@/stores/useLockStore'
import { useDisplayPowerStore } from '@/stores/useDisplayPowerStore'
import { useWallpaperStore } from '@/stores/useWallpaperStore'
import { getEffectiveWallpaperSlot, isWallpaperSlotActive } from '@shared/wallpaperSchemas'
import { TopBar } from './TopBar'
import { Sidebar } from './Sidebar'
import { WallpaperLayer } from './WallpaperLayer'
import { DashboardView } from '@/components/dashboard/DashboardView'
import { ServiceStage } from '@/components/dashboard/ServiceStage'
import { AppSettingsDialog } from '@/components/settings/AppSettingsDialog'
import { ServiceManagerDialog } from '@/components/settings/ServiceManagerDialog'
import { KeyboardSettingsDialog } from '@/components/settings/KeyboardSettingsDialog'
import { NetworkSettingsDialog } from '@/components/settings/NetworkSettingsDialog'
import { PowerControlsDialog } from '@/components/settings/PowerControlsDialog'
import { HardwareControlsDialog } from '@/components/settings/HardwareControlsDialog'
import { WallpaperDialog } from '@/components/settings/WallpaperDialog'
import { WeatherDialog } from '@/components/settings/WeatherDialog'
import { VirtualKeyboard } from '@/components/keyboard/VirtualKeyboard'
import { LockScreenOverlay } from '@/components/lock/LockScreenOverlay'
import { AmbientScreensaverOverlay } from '@/components/screensaver/AmbientScreensaverOverlay'
import { AdminGateDialog } from '@/components/lock/AdminGateDialog'
import { UpdateBanner } from '@/components/updater/UpdateBanner'

function isKeyboardControl(node: EventTarget | null): boolean {
  return (
    node instanceof Element &&
    Boolean(node.closest('[data-testid="virtual-keyboard"], [data-keyboard-toggle="true"]'))
  )
}

export function ShellLayout(): React.JSX.Element {
  const lastShellInputRef = useRef<HTMLElement | null>(null)
  const lastActivitySentRef = useRef(0)

  useKeyboardShortcuts()

  const settings = useAppStore((s) => s.settings)
  const activeDialog = useAppStore((s) => s.activeDialog)
  const pendingProtectedDialog = useAppStore((s) => s.pendingProtectedDialog)
  const pendingProtectedAction = useAppStore((s) => s.pendingProtectedAction)
  const closeAllDialogs = useAppStore((s) => s.closeAllDialogs)
  const cancelProtectedDialog = useAppStore((s) => s.cancelProtectedDialog)
  const zenMode = useAppStore((s) => s.zenMode)
  const setZenMode = useAppStore((s) => s.setZenMode)
  const appError = useAppStore((s) => s.error)
  const clearAppError = useAppStore((s) => s.clearError)
  const remoteToasts = useAppStore((s) => s.remoteToasts)
  const dismissRemoteToast = useAppStore((s) => s.dismissRemoteToast)

  const servicesConfig = useServicesStore((s) => s.config)
  const activeServiceId = useServicesStore((s) => s.activeServiceId)
  const checkHealth = useServicesStore((s) => s.checkHealth)
  const servicesError = useServicesStore((s) => s.error)
  const clearServicesError = useServicesStore((s) => s.clearError)

  const viewStates = useViewStore((s) => s.viewStates)
  const viewError = useViewStore((s) => s.error)
  const clearViewError = useViewStore((s) => s.clearError)
  const setOverlayHidden = useViewStore((s) => s.setOverlayHidden)
  const fetchStats = useSystemStore((s) => s.fetchStats)

  const isLocked = useLockStore((s) => s.isLocked)
  const displayStage = useDisplayPowerStore((s) => s.stage)
  const softwareDimOpacity = useDisplayPowerStore((s) => s.softwareDimOpacity)
  const wakeDisplay = useDisplayPowerStore((s) => s.wake)
  const screensaverActive = displayStage === 'screensaver' || displayStage === 'blanked'
  const homescreenWallpaper = useWallpaperStore((s) => s.homescreen)
  const lockscreenWallpaper = useWallpaperStore((s) => s.lockscreen)

  const homescreenSlot = getEffectiveWallpaperSlot(
    { homescreen: homescreenWallpaper, lockscreen: lockscreenWallpaper },
    'homescreen'
  )
  const showHomescreenWallpaper = !activeServiceId && isWallpaperSlotActive(homescreenSlot)

  const activeViewState = activeServiceId ? viewStates[activeServiceId] : undefined
  const activeService = activeServiceId ? findServiceById(servicesConfig, activeServiceId)?.service : null
  const isZenActive = zenMode && Boolean(activeServiceId)
  const hasPendingAdminGate = pendingProtectedDialog !== null || pendingProtectedAction !== null
  const shouldHideNativeView =
    activeDialog !== null ||
    hasPendingAdminGate ||
    isLocked ||
    screensaverActive ||
    Boolean(activeViewState?.error) ||
    Boolean(activeViewState?.certError) ||
    Boolean(activeViewState?.crashed)

  useEffect(() => {
    void setOverlayHidden(shouldHideNativeView)
  }, [shouldHideNativeView, setOverlayHidden])

  // Exit zen mode if user returns to Dashboard
  useEffect(() => {
    if (!activeServiceId && zenMode) {
      setZenMode(false)
    }
  }, [activeServiceId, zenMode, setZenMode])

  // Poll live telemetry at shell level (paused when locked) so TopBar stays fresh
  useEffect(() => {
    if (isLocked) return
    void fetchStats()
    const timer = window.setInterval(() => {
      void fetchStats()
    }, 5000)
    return () => window.clearInterval(timer)
  }, [isLocked, fetchStats])

  // Poll service health at shell level so Sidebar status dots stay fresh even inside a service view
  useEffect(() => {
    if (!settings.enableHealthChecks || isLocked || servicesConfig.groups.length === 0) return
    void checkHealth()
    const timer = window.setInterval(() => {
      void checkHealth()
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [settings.enableHealthChecks, isLocked, servicesConfig.groups.length, checkHealth])

  // Close open dialogs when the screen locks
  useEffect(() => {
    if (isLocked && (activeDialog !== null || hasPendingAdminGate)) {
      closeAllDialogs()
      cancelProtectedDialog()
    }
  }, [isLocked, activeDialog, hasPendingAdminGate, closeAllDialogs, cancelProtectedDialog])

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

  // Track shell input focus/blur to auto-open and auto-hide virtual keyboard when enabled
  useEffect(() => {
    let blurTimer: number | null = null
    let pointerDown = false
    let pendingBlurHide = false
    const clearBlurTimer = (): void => {
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer)
        blurTimer = null
      }
    }

    const scheduleBlurHide = (): void => {
      clearBlurTimer()
      blurTimer = window.setTimeout(() => {
        blurTimer = null
        pendingBlurHide = false
        if (!useAppStore.getState().settings.keyboardAutoHideOnBlur) return
        const kb = useKeyboardStore.getState()
        if (!kb.visible || kb.targetMode !== 'shell') return
        const active = getDeepActiveElement(document)
        if (findEditableTarget(active) || isKeyboardControl(active)) return
        kb.hide()
      }, 50)
    }

    const handleFocusIn = (event: FocusEvent): void => {
      const target = findEditableTargetFromEvent(event)
      if (!target) return
      clearBlurTimer()
      pendingBlurHide = false
      lastShellInputRef.current = target
      setLastShellTarget(target)
      const currentSettings = useAppStore.getState().settings
      if (currentSettings.keyboardShowOnFocus) {
        useKeyboardStore
          .getState()
          .openForShell(classifyInputType(target), currentSettings.keyboardAutoNumeric)
      }
    }

    const handleFocusOut = (event: FocusEvent): void => {
      if (!findEditableTargetFromEvent(event) && !isKeyboardControl(event.target)) return
      if (!useAppStore.getState().settings.keyboardAutoHideOnBlur) return
      if (isKeyboardControl(event.relatedTarget)) return

      if (pointerDown) {
        pendingBlurHide = true
        clearBlurTimer()
        return
      }
      scheduleBlurHide()
    }

    const handlePointerDown = (event: PointerEvent): void => {
      pointerDown = true
      if (!useAppStore.getState().settings.keyboardAutoHideOnBlur) return
      const kb = useKeyboardStore.getState()
      if (!kb.visible || kb.targetMode !== 'view') return
      if (isKeyboardControl(event.target) || findEditableTarget(event.target)) return
      kb.hide()
    }

    const handlePointerRelease = (): void => {
      pointerDown = false
      if (pendingBlurHide) {
        pendingBlurHide = false
        scheduleBlurHide()
      }
    }

    document.addEventListener('focusin', handleFocusIn, true)
    document.addEventListener('focusout', handleFocusOut, true)
    document.addEventListener('pointerdown', handlePointerDown, true)
    window.addEventListener('pointerup', handlePointerRelease, true)
    window.addEventListener('pointercancel', handlePointerRelease, true)
    window.addEventListener('blur', handlePointerRelease)
    return () => {
      clearBlurTimer()
      document.removeEventListener('focusin', handleFocusIn, true)
      document.removeEventListener('focusout', handleFocusOut, true)
      document.removeEventListener('pointerdown', handlePointerDown, true)
      window.removeEventListener('pointerup', handlePointerRelease, true)
      window.removeEventListener('pointercancel', handlePointerRelease, true)
      window.removeEventListener('blur', handlePointerRelease)
    }
  }, [])

  // Hide stale shell keyboard when a dialog closes or lock state changes without focus on an input
  useEffect(() => {
    if (!useAppStore.getState().settings.keyboardAutoHideOnBlur) return
    const kb = useKeyboardStore.getState()
    const active = getDeepActiveElement(document)
    if (
      kb.visible &&
      kb.targetMode === 'shell' &&
      !findEditableTarget(active) &&
      !isKeyboardControl(active)
    ) {
      kb.hide()
    }
  }, [activeDialog, hasPendingAdminGate, isLocked])

  // Hide embedded-view keyboard if user leaves the service view
  useEffect(() => {
    const kb = useKeyboardStore.getState()
    if (kb.visible && kb.targetMode === 'view' && kb.targetServiceId !== activeServiceId) {
      kb.hide()
    }
  }, [activeServiceId])

  const effectiveTheme = resolveTheme(settings.theme)
  const bannerError = appError ?? servicesError ?? viewError

  // Mirror the theme on <html> so portalled dialogs (rendered into <body>) pick up theme tokens.
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('theme-light', effectiveTheme === 'light')
    root.classList.toggle('theme-dark', effectiveTheme === 'dark')
    root.classList.toggle('reduced-motion', settings.reducedMotion)
  }, [effectiveTheme, settings.reducedMotion])

  const handleDismissError = (): void => {
    if (appError) clearAppError()
    else if (servicesError) clearServicesError()
    else clearViewError()
  }

  return (
    <div
      data-testid="homeos-shell"
      data-theme={effectiveTheme}
      data-has-wallpaper={showHomescreenWallpaper ? 'true' : 'false'}
      data-reduced-motion={settings.reducedMotion ? 'true' : 'false'}
      className={cn(
        'relative flex h-screen w-screen flex-col overflow-hidden',
        effectiveTheme === 'dark' ? 'theme-dark' : 'theme-light',
        showHomescreenWallpaper && 'has-wallpaper',
        settings.reducedMotion && 'reduced-motion'
      )}
      style={{
        backgroundColor: 'var(--bg-app)',
        color: 'var(--text-primary)'
      }}
    >
      {showHomescreenWallpaper && (
        <WallpaperLayer
          slot={homescreenSlot}
          effectiveTheme={effectiveTheme}
          testId="homescreen-wallpaper"
          showAttribution
        />
      )}

      <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
        {isZenActive ? (
          <div
            data-testid="zen-mode-bar"
            className="flex h-8 shrink-0 items-center justify-between border-b px-3 text-xs"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)'
            }}
          >
            <span className="truncate font-medium" style={{ color: 'var(--text-secondary)' }}>
              {activeService?.name ?? 'Service'}
            </span>
            <button
              type="button"
              aria-label="Exit focus mode"
              onClick={() => setZenMode(false)}
              className="flex h-6 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Icon icon="lucide:minimize-2" className="h-3 w-3" />
              Exit Focus Mode
            </button>
          </div>
        ) : (
          <>
            <TopBar />
            <UpdateBanner />
          </>
        )}

        {remoteToasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            data-testid="remote-toast-banner"
            data-tone={toast.tone}
            className={cn(
              'flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2 text-xs',
              toast.tone === 'danger'
                ? 'border-red-500/40 bg-red-500/15 text-red-200'
                : toast.tone === 'warning'
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                  : toast.tone === 'success'
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-sky-500/40 bg-sky-500/15 text-sky-200'
            )}
          >
            <div className="min-w-0">
              <span className="font-semibold">{toast.title}: </span>
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => dismissRemoteToast(toast.id)}
              aria-label={`Dismiss ${toast.title}`}
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded hover:bg-white/10"
            >
              <Icon icon="lucide:x" className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}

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
          {!isZenActive && <Sidebar />}
          <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
            <div className="relative min-h-0 flex-1 overflow-hidden">
              {activeServiceId ? <ServiceStage /> : <DashboardView />}
            </div>
            {activeDialog === null && !hasPendingAdminGate && !isLocked && (
              <VirtualKeyboard
                floating={!activeServiceId}
                getShellTarget={() => lastShellInputRef.current}
              />
            )}
          </main>
        </div>
      </div>

      <AppSettingsDialog />
      <ServiceManagerDialog />
      <KeyboardSettingsDialog />
      <NetworkSettingsDialog />
      <PowerControlsDialog />
      <HardwareControlsDialog />
      <WallpaperDialog />
      <WeatherDialog />
      <AdminGateDialog />

      {isLocked && <LockScreenOverlay />}
      {displayStage === 'dimmed' && softwareDimOpacity > 0 && !activeServiceId && (
        <div
          data-testid="software-dim-overlay"
          aria-hidden="true"
          onPointerDown={(e) => {
            e.preventDefault()
            e.stopPropagation()
            void wakeDisplay()
          }}
          className="app-no-drag fixed inset-0 z-[52] cursor-pointer"
          style={{ backgroundColor: `rgba(0, 0, 0, ${softwareDimOpacity})` }}
        />
      )}
      {screensaverActive && <AmbientScreensaverOverlay />}
    </div>
  )
}
