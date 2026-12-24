import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Switch from '@radix-ui/react-switch'
import { Icon } from '@iconify/react'
import type { ThemeMode } from '@shared/schemas'
import type { DiagnosticsReport } from '@shared/diagnosticsSchemas'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useViewStore } from '@/stores/useViewStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { useLockStore } from '@/stores/useLockStore'
import { useUpdaterStore } from '@/stores/useUpdaterStore'
import { useWeatherStore } from '@/stores/useWeatherStore'
import { VirtualKeyboard } from '@/components/keyboard/VirtualKeyboard'

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: string }[] = [
  { value: 'dark', label: 'Dark', icon: 'lucide:moon' },
  { value: 'light', label: 'Light', icon: 'lucide:sun' },
  { value: 'system', label: 'System', icon: 'lucide:monitor' }
]

const LOCK_TIMEOUT_OPTIONS: { label: string; value: number }[] = [
  { label: '10 Seconds', value: 10_000 },
  { label: '30 Seconds', value: 30_000 },
  { label: '1 Minute', value: 60_000 },
  { label: '5 Minutes', value: 300_000 },
  { label: '15 Minutes', value: 900_000 },
  { label: '30 Minutes', value: 1_800_000 },
  { label: '1 Hour', value: 3_600_000 }
]

export function AppSettingsDialog(): React.JSX.Element {
  const activeDialog = useAppStore((s) => s.activeDialog)
  const settings = useAppStore((s) => s.settings)
  const requiresRestart = useAppStore((s) => s.requiresRestart)
  const restartReasons = useAppStore((s) => s.restartReasons)
  const openDialog = useAppStore((s) => s.openDialog)
  const closeDialog = useAppStore((s) => s.closeDialog)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const resetSettings = useAppStore((s) => s.resetSettings)
  const trustedHosts = useViewStore((s) => s.trustedHosts)
  const revokeHost = useViewStore((s) => s.revokeHost)
  const refreshPoolStatus = useViewStore((s) => s.refreshPoolStatus)
  const kbVisible = useKeyboardStore((s) => s.visible)
  const updater = useUpdaterStore()

  const lockState = useLockStore()
  const servicesConfig = useServicesStore((s) => s.config)
  const loadServices = useServicesStore((s) => s.loadServices)
  const loadTrustedHosts = useViewStore((s) => s.loadTrustedHosts)
  const loadWeatherState = useWeatherStore((s) => s.loadState)
  const initializeApp = useAppStore((s) => s.initialize)

  const [lockEnabled, setLockEnabled] = useState(lockState.isEnabled)
  const [lockTimeoutMs, setLockTimeoutMs] = useState(lockState.timeoutMs)
  const [lockOnSuspend, setLockOnSuspend] = useState(lockState.lockOnSuspend)
  const [protectAdminActions, setProtectAdminActions] = useState(lockState.protectAdminActions)
  const [pinPadMode, setPinPadMode] = useState(lockState.pinPadMode)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [lockStatus, setLockStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [bundleStatus, setBundleStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [showDiagnostics, setShowDiagnostics] = useState(false)
  const [diagnostics, setDiagnostics] = useState<DiagnosticsReport | null>(null)
  const wasOpenRef = useRef(false)

  const open = activeDialog === 'app-settings'

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const latest = useLockStore.getState()
      setLockEnabled(latest.isEnabled)
      setLockTimeoutMs(latest.timeoutMs)
      setLockOnSuspend(latest.lockOnSuspend)
      setProtectAdminActions(latest.protectAdminActions)
      setPinPadMode(latest.pinPadMode)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setLockStatus(null)
      setBundleStatus(null)
      setShowDiagnostics(false)
      setDiagnostics(null)
    }
    wasOpenRef.current = open
  }, [open])

  const handleSaveLockSettings = async (): Promise<void> => {
    if (newPassword && newPassword !== confirmPassword) {
      setLockStatus({ type: 'error', message: 'Passwords do not match.' })
      return
    }
    const res = await lockState.updateSettings({
      isEnabled: lockEnabled,
      timeoutMs: lockTimeoutMs,
      lockOnSuspend,
      protectAdminActions,
      pinPadMode,
      currentPassword: currentPassword || undefined,
      newPassword: newPassword || undefined
    })
    if (res.ok) {
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setLockStatus({ type: 'success', message: 'Lock screen settings saved.' })
    } else {
      setLockStatus({ type: 'error', message: res.error ?? 'Failed to save lock settings.' })
    }
  }

  const handleClearLockPassword = async (): Promise<void> => {
    const res = await lockState.updateSettings({
      currentPassword: currentPassword || undefined,
      clearPassword: true
    })
    if (res.ok) {
      setLockEnabled(false)
      setProtectAdminActions(false)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setLockStatus({ type: 'success', message: 'Lock screen password removed.' })
    } else {
      setLockStatus({ type: 'error', message: res.error ?? 'Failed to remove password.' })
    }
  }

  const handleExportBackup = async (): Promise<void> => {
    setBundleStatus(null)
    const res = await window.homeos?.exportConfigBundle()
    if (!res) return
    if (!res.ok) {
      setBundleStatus({ type: 'error', message: res.error.message })
      return
    }
    if (!res.data.canceled) {
      setBundleStatus({ type: 'success', message: `Exported backup to ${res.data.filePath ?? 'file'}.` })
    }
  }

  const handleImportBackup = async (): Promise<void> => {
    setBundleStatus(null)
    const res = await window.homeos?.importConfigBundle()
    if (!res) return
    if (!res.ok) {
      setBundleStatus({ type: 'error', message: res.error.message })
      return
    }
    if (!res.data.canceled) {
      await Promise.all([initializeApp(), loadServices(), loadTrustedHosts(), loadWeatherState()])
      setBundleStatus({
        type: 'success',
        message: `Imported ${res.data.importedServices} services and ${res.data.importedTrustedHosts} trusted hosts.`
      })
    }
  }

  const handleToggleDiagnostics = async (): Promise<void> => {
    const next = !showDiagnostics
    setShowDiagnostics(next)
    if (next) {
      const res = await window.homeos?.getDiagnosticsReport()
      if (res?.ok) {
        setDiagnostics(res.data)
      }
    }
  }

  const allServices = servicesConfig.groups.flatMap((group) =>
    group.services.map((service) => ({ id: service.id, label: `${group.name} — ${service.name}` }))
  )

  const handleRelaunch = (): void => {
    void window.homeos?.relaunch()
  }

  const handleReload = (): void => {
    void window.homeos?.reload()
  }

  const handleForceReload = (): void => {
    void window.homeos?.forceReload()
  }

  const handleQuit = (): void => {
    void window.homeos?.quit()
  }

  return (
    <Dialog.Root open={open} onOpenChange={(nextOpen) => !nextOpen && closeDialog()}>
      <Dialog.Portal>
        <Dialog.Overlay className="app-no-drag fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
        <Dialog.Content
          onPointerDownOutside={(e) => {
            if (e.target instanceof Element && e.target.closest('[data-testid="virtual-keyboard"]')) {
              e.preventDefault()
            }
          }}
          onInteractOutside={(e) => {
            if (e.target instanceof Element && e.target.closest('[data-testid="virtual-keyboard"]')) {
              e.preventDefault()
            }
          }}
          className={cn(
            'app-no-drag fixed left-1/2 z-50 flex w-[min(92vw,600px)] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border shadow-2xl outline-none',
            kbVisible
              ? 'top-3 max-h-[calc(100vh-300px)]'
              : 'top-1/2 max-h-[88vh] -translate-y-1/2'
          )}
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)'
          }}
        >
          <div
            className="flex items-center justify-between border-b px-6 py-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2.5">
              <Icon icon="lucide:settings" className="h-5 w-5" style={{ color: 'var(--accent)' }} />
              <Dialog.Title className="text-lg font-semibold">Application Settings</Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close settings"
                className="touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
              >
                <Icon icon="lucide:x" className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>

          <div className="flex flex-col gap-6 overflow-y-auto p-6">
            {requiresRestart && (
              <div
                role="alert"
                data-testid="restart-banner"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/12 p-4"
              >
                <div className="flex items-start gap-2.5">
                  <Icon icon="lucide:rotate-ccw" className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                  <div className="text-sm">
                    <div className="font-semibold text-amber-300">Restart required</div>
                    <p className="text-xs text-amber-200/80">
                      Changed: {restartReasons.join(', ')}. Restart HomeOS to apply.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleRelaunch}
                  className="touch-target cursor-pointer rounded-lg bg-amber-500 px-3.5 text-sm font-medium text-zinc-950 hover:bg-amber-400"
                >
                  Restart Now
                </button>
              </div>
            )}

            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                Display & Kiosk
              </h3>

              <SettingSwitchRow
                id="setting-show-cursor"
                label="Show Cursor"
                description="Display the mouse pointer throughout the interface."
                checked={settings.showCursor}
                onCheckedChange={(checked) => void updateSettings({ showCursor: checked })}
              />

              <SettingSwitchRow
                id="setting-kiosk-mode"
                label="Kiosk Mode"
                description="Launch fullscreen without window chrome (requires restart)."
                checked={settings.kioskMode}
                onCheckedChange={(checked) => void updateSettings({ kioskMode: checked })}
              />

              <SettingSwitchRow
                id="setting-gpu-accel"
                label="Hardware Acceleration"
                description="Enable GPU rendering for smoother visuals (requires restart)."
                checked={settings.enableGpuAcceleration}
                onCheckedChange={(checked) => void updateSettings({ enableGpuAcceleration: checked })}
              />

              <SettingSwitchRow
                id="setting-reduced-motion"
                label="Reduced Motion"
                description="Minimize animations and transitions for lower-power hardware."
                checked={settings.reducedMotion}
                onCheckedChange={(checked) => void updateSettings({ reducedMotion: checked })}
              />

              <SettingSwitchRow
                id="setting-health-checks"
                label="Service Health Checks"
                description="Periodically probe services to show online/offline status dots."
                checked={settings.enableHealthChecks}
                onCheckedChange={(checked) => void updateSettings({ enableHealthChecks: checked })}
              />

              <div
                className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <div>
                  <label htmlFor="setting-startup-service" className="block text-sm font-medium">
                    Startup View
                  </label>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Open Dashboard or launch straight into a dedicated service.
                  </p>
                </div>
                <select
                  id="setting-startup-service"
                  value={settings.startupServiceId ?? ''}
                  onChange={(e) =>
                    void updateSettings({ startupServiceId: e.target.value || null })
                  }
                  className="h-10 max-w-52 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)'
                  }}
                >
                  <option value="">Dashboard</option>
                  {allServices.map((svc) => (
                    <option key={svc.id} value={svc.id}>
                      {svc.label}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                Theme
              </h3>
              <div className="grid grid-cols-3 gap-2">
                {THEME_OPTIONS.map((option) => {
                  const active = settings.theme === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => void updateSettings({ theme: option.value })}
                      className={cn(
                        'touch-target flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors',
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'hover:bg-[var(--bg-hover)]'
                      )}
                      style={!active ? { borderColor: 'var(--border-subtle)' } : undefined}
                    >
                      <Icon icon={option.icon} className="h-4 w-4" />
                      {option.label}
                    </button>
                  )
                })}
              </div>

              <div
                className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <div>
                  <div className="text-sm font-medium">Wallpaper & Backgrounds</div>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Set custom, preset, or auto-updating online images for homescreen and lockscreen.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openDialog('wallpaper-settings')}
                  className="touch-target flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold hover:bg-[var(--bg-hover)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)'
                  }}
                >
                  <Icon icon="lucide:image" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                  Customize Wallpaper
                </button>
              </div>

              <div
                className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <div>
                  <div className="text-sm font-medium">Weather Integration</div>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Configure location, °C/°F units, refresh interval, and placement (powered by Open-Meteo).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openDialog('weather-settings')}
                  className="touch-target flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold hover:bg-[var(--bg-hover)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)'
                  }}
                >
                  <Icon icon="lucide:cloud-sun" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                  Configure Weather
                </button>
              </div>
            </section>

            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                Embedded Views & TLS
              </h3>

              <div
                className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <div>
                  <label htmlFor="setting-max-warm-views" className="block text-sm font-medium">
                    Warm View Pool Size
                  </label>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Number of recent service tabs kept alive in memory (1–12).
                  </p>
                </div>
                <input
                  id="setting-max-warm-views"
                  type="number"
                  min={1}
                  max={12}
                  value={settings.maxWarmViews}
                  onChange={(e) => {
                    const value = Number(e.target.value)
                    if (Number.isInteger(value) && value >= 1 && value <= 12) {
                      void updateSettings({ maxWarmViews: value }).then(() => {
                        void refreshPoolStatus()
                      })
                    }
                  }}
                  className="h-10 w-20 rounded-lg border px-3 text-center text-sm font-semibold outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)'
                  }}
                />
              </div>

              <div
                className="flex flex-col gap-2 rounded-xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Trusted Self-Signed Hosts</span>
                  <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {trustedHosts.length} trusted
                  </span>
                </div>

                {trustedHosts.length === 0 ? (
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    No custom certificate exceptions. Self-signed LAN hosts are blocked until explicitly trusted.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2" data-testid="trusted-hosts-list">
                    {trustedHosts.map((entry) => (
                      <li
                        key={entry.host}
                        className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)'
                        }}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-mono text-xs font-medium">
                            {entry.host}
                            {entry.label ? ` (${entry.label})` : ''}
                          </div>
                          <div className="truncate font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            {entry.fingerprint}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Revoke trust for ${entry.host}`}
                          onClick={() => void revokeHost(entry.host)}
                          className="h-8 shrink-0 cursor-pointer rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 text-xs font-medium text-red-400 hover:bg-red-500/20"
                        >
                          Revoke
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                Lock Screen Security
              </h3>

              <SettingSwitchRow
                id="lock-enabled"
                label="Enable Inactivity Lock"
                description="Require password/PIN after idle timeout."
                checked={lockEnabled}
                onCheckedChange={(checked) => {
                  setLockStatus(null)
                  setLockEnabled(checked)
                }}
              />

              <SettingSwitchRow
                id="lock-on-suspend"
                label="Lock on System Sleep"
                description="Lock automatically when the device suspends."
                checked={lockOnSuspend}
                onCheckedChange={(checked) => {
                  setLockStatus(null)
                  setLockOnSuspend(checked)
                }}
              />

              <SettingSwitchRow
                id="lock-protect-admin"
                label="Protect Admin Settings & Power"
                description="Require password/PIN before opening settings, services, network, or power."
                checked={protectAdminActions}
                onCheckedChange={(checked) => {
                  setLockStatus(null)
                  setProtectAdminActions(checked)
                }}
              />

              <SettingSwitchRow
                id="lock-pin-pad"
                label="Touch PIN Pad Mode"
                description="Show a large numeric keypad on lock and admin prompts."
                checked={pinPadMode}
                onCheckedChange={(checked) => {
                  setLockStatus(null)
                  setPinPadMode(checked)
                }}
              />

              <div
                className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <label htmlFor="lock-timeout" className="text-sm font-medium">
                  Auto-lock Timeout
                </label>
                <select
                  id="lock-timeout"
                  value={lockTimeoutMs}
                  onChange={(e) => {
                    setLockStatus(null)
                    setLockTimeoutMs(Number(e.target.value))
                  }}
                  className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)'
                  }}
                >
                  {LOCK_TIMEOUT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div
                className="flex flex-col gap-2.5 rounded-xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                {lockState.hasPassword && (
                  <label className="flex flex-col gap-1 text-xs font-medium">
                    Current Password
                    <input
                      id="lock-current-password"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => {
                        setLockStatus(null)
                        setCurrentPassword(e.target.value)
                      }}
                      className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)'
                      }}
                    />
                  </label>
                )}

                <label className="flex flex-col gap-1 text-xs font-medium">
                  New Password
                  <input
                    id="lock-new-password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => {
                      setLockStatus(null)
                      setNewPassword(e.target.value)
                    }}
                    placeholder={
                      lockState.hasPassword
                        ? 'Leave blank to keep current password'
                        : 'Minimum 4 characters'
                    }
                    className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)'
                    }}
                  />
                </label>

                <label className="flex flex-col gap-1 text-xs font-medium">
                  Confirm Password
                  <input
                    id="lock-confirm-password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setLockStatus(null)
                      setConfirmPassword(e.target.value)
                    }}
                    className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)'
                    }}
                  />
                </label>

                {lockStatus && (
                  <div
                    role="alert"
                    data-testid="lock-settings-status"
                    className={cn(
                      'rounded-lg border px-3 py-2 text-xs font-medium',
                      lockStatus.type === 'success'
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : 'border-red-500/40 bg-red-500/10 text-red-300'
                    )}
                  >
                    {lockStatus.message}
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  {lockState.hasPassword && (
                    <>
                      <button
                        type="button"
                        data-testid="lock-clear-password-btn"
                        onClick={() => void handleClearLockPassword()}
                        className="touch-target cursor-pointer rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 text-xs font-medium text-red-400 hover:bg-red-500/20"
                      >
                        Remove Password
                      </button>
                      <button
                        type="button"
                        onClick={() => void lockState.lockNow()}
                        className="touch-target cursor-pointer rounded-xl border px-3.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        Lock Now
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleSaveLockSettings()}
                    className="touch-target cursor-pointer rounded-xl px-4 text-xs font-semibold text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    Save Lock Settings
                  </button>
                </div>
              </div>
            </section>

            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                Storage
              </h3>
              <SettingSwitchRow
                id="setting-backup-on-save"
                label="Auto-Backup on Save"
                description="Keep rotating backup copies before writing configuration updates."
                checked={settings.backupOnSave}
                onCheckedChange={(checked) => void updateSettings({ backupOnSave: checked })}
              />
            </section>

            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                Backup & Diagnostics
              </h3>
              <div
                className="flex flex-col gap-3 rounded-xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleExportBackup()}
                    className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <Icon icon="lucide:download" className="h-3.5 w-3.5" />
                    Export Backup
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleImportBackup()}
                    className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <Icon icon="lucide:upload" className="h-3.5 w-3.5" />
                    Import Backup
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleDiagnostics()}
                    className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <Icon icon="lucide:activity" className="h-3.5 w-3.5" />
                    {showDiagnostics ? 'Hide Diagnostics' : 'View Diagnostics'}
                  </button>
                </div>

                {bundleStatus && (
                  <div
                    role="alert"
                    className={cn(
                      'rounded-lg border px-3 py-2 text-xs font-medium',
                      bundleStatus.type === 'success'
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : 'border-red-500/40 bg-red-500/10 text-red-300'
                    )}
                  >
                    {bundleStatus.message}
                  </div>
                )}

                {showDiagnostics && diagnostics && (
                  <div
                    data-testid="diagnostics-panel"
                    className="flex flex-col gap-2 rounded-lg border p-3 text-[11px]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)'
                    }}
                  >
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                      <span>Electron: {diagnostics.electronVersion}</span>
                      <span>Chromium: {diagnostics.chromeVersion}</span>
                      <span>Node: {diagnostics.nodeVersion}</span>
                      <span>
                        Platform: {diagnostics.appInfo.platform} / {diagnostics.appInfo.arch}
                      </span>
                      <span>Memory RSS: {diagnostics.memoryUsageMb.rss} MB</span>
                      <span>Warm Views: {diagnostics.warmViewCount}</span>
                      <span className="truncate" title={diagnostics.logFilePath}>
                        Log: {diagnostics.logFilePath}
                      </span>
                    </div>
                    <pre className="max-h-36 overflow-auto rounded border p-2 font-mono text-[10px]" style={{ borderColor: 'var(--border-subtle)' }}>
                      {diagnostics.recentLogs.length > 0
                        ? diagnostics.recentLogs.join('\n')
                        : 'No log entries yet.'}
                    </pre>
                  </div>
                )}
              </div>
            </section>

            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                Software Updates
              </h3>
              <SettingSwitchRow
                id="setting-auto-updates"
                label="Auto-check for Updates"
                description="Check GitHub Releases automatically on startup and every 4 hours."
                checked={settings.autoCheckUpdates}
                onCheckedChange={(checked) => void updateSettings({ autoCheckUpdates: checked })}
              />
              <SettingSwitchRow
                id="setting-prerelease-updates"
                label="Include Pre-releases (Beta)"
                description="Receive beta/release-candidate builds when available."
                checked={settings.allowPrereleaseUpdates}
                onCheckedChange={(checked) =>
                  void updateSettings({ allowPrereleaseUpdates: checked })
                }
              />
              <div
                className="flex flex-col gap-3 rounded-xl border px-4 py-3"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium">HomeOS v{updater.currentVersion}</div>
                    <p className="text-xs" data-testid="updater-status-text" style={{ color: 'var(--text-muted)' }}>
                      {updater.status === 'unsupported'
                        ? 'Auto-updates are available in packaged builds.'
                        : updater.status === 'checking'
                          ? 'Checking for updates...'
                          : updater.status === 'not-available'
                            ? 'You are on the latest version.'
                            : updater.status === 'available'
                              ? updater.canAutoInstall
                                ? `Version ${updater.availableVersion} is available.`
                                : `Version ${updater.availableVersion} is available for manual download (.deb).`
                              : updater.status === 'downloading'
                                ? `Downloading (${updater.downloadPercent ?? 0}%)...`
                                : updater.status === 'downloaded'
                                  ? `Version ${updater.availableVersion} ready to install.`
                                  : updater.status === 'error'
                                    ? updater.error ?? 'Update check failed.'
                                    : 'Check GitHub Releases for updates.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {updater.status === 'available' && updater.canAutoInstall && (
                      <button
                        type="button"
                        onClick={() => void updater.downloadUpdate()}
                        className="touch-target cursor-pointer rounded-xl px-3.5 text-xs font-semibold text-white"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        Download Update
                      </button>
                    )}
                    {updater.status === 'downloaded' && updater.canAutoInstall && (
                      <button
                        type="button"
                        onClick={() => void updater.installUpdate()}
                        className="touch-target cursor-pointer rounded-xl bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                      >
                        Restart & Install
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={updater.status === 'checking' || updater.status === 'downloading'}
                      onClick={() => void updater.checkForUpdates()}
                      className="touch-target cursor-pointer rounded-xl border px-3.5 text-xs font-medium hover:bg-[var(--bg-hover)] disabled:opacity-50"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      Check for Updates
                    </button>
                  </div>
                </div>

                {updater.status === 'downloading' && (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-700/60">
                    <div
                      className="h-full transition-[width]"
                      style={{
                        width: `${updater.downloadPercent ?? 0}%`,
                        backgroundColor: 'var(--accent)'
                      }}
                    />
                  </div>
                )}

                {updater.releaseNotes && (
                  <p className="max-h-24 overflow-y-auto whitespace-pre-line rounded-lg border p-2 text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                    {updater.releaseNotes}
                  </p>
                )}

                {updater.status === 'available' && !updater.canAutoInstall && updater.releaseUrl && (
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Release page: <span className="font-mono">{updater.releaseUrl}</span>
                  </p>
                )}
              </div>
            </section>

            <section className="flex flex-col gap-3 border-t pt-5" style={{ borderColor: 'var(--border-subtle)' }}>
              <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                Application Actions
              </h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <ActionButton icon="lucide:refresh-cw" label="Reload" onClick={handleReload} />
                <ActionButton icon="lucide:rotate-cw" label="Force Reload" onClick={handleForceReload} />
                <ActionButton
                  icon="lucide:undo-2"
                  label="Reset Defaults"
                  onClick={() => void resetSettings()}
                />
                <ActionButton icon="lucide:power" label="Quit App" danger onClick={handleQuit} />
              </div>
            </section>
          </div>
        </Dialog.Content>
        <VirtualKeyboard floating />
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface SettingSwitchRowProps {
  id: string
  label: string
  description: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}

function SettingSwitchRow({
  id,
  label,
  description,
  checked,
  onCheckedChange
}: SettingSwitchRowProps): React.JSX.Element {
  return (
    <div
      className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border-subtle)'
      }}
    >
      <div>
        <label htmlFor={id} className="block cursor-pointer text-sm font-medium">
          {label}
        </label>
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {description}
        </p>
      </div>
      <Switch.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        className="relative h-7 w-12 shrink-0 cursor-pointer rounded-full border border-transparent transition-colors data-[state=checked]:bg-[var(--accent)] data-[state=unchecked]:bg-zinc-600"
      >
        <Switch.Thumb className="block h-5.5 w-5.5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[22px]" />
      </Switch.Root>
    </div>
  )
}

interface ActionButtonProps {
  icon: string
  label: string
  onClick: () => void
  danger?: boolean
}

function ActionButton({ icon, label, onClick, danger }: ActionButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'touch-target flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-medium transition-colors',
        danger
          ? 'border-red-500/40 bg-red-500/10 text-red-400 hover:bg-red-500/20'
          : 'hover:bg-[var(--bg-hover)]'
      )}
      style={!danger ? { borderColor: 'var(--border-subtle)' } : undefined}
    >
      <Icon icon={icon} className="h-4 w-4" />
      {label}
    </button>
  )
}
