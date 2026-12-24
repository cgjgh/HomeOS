import * as Dialog from '@radix-ui/react-dialog'
import * as Switch from '@radix-ui/react-switch'
import { Icon } from '@iconify/react'
import type { ThemeMode } from '@shared/schemas'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/stores/useAppStore'
import { useViewStore } from '@/stores/useViewStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { VirtualKeyboard } from '@/components/keyboard/VirtualKeyboard'

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: string }[] = [
  { value: 'dark', label: 'Dark', icon: 'lucide:moon' },
  { value: 'light', label: 'Light', icon: 'lucide:sun' },
  { value: 'system', label: 'System', icon: 'lucide:monitor' }
]

export function AppSettingsDialog(): React.JSX.Element {
  const activeDialog = useAppStore((s) => s.activeDialog)
  const settings = useAppStore((s) => s.settings)
  const requiresRestart = useAppStore((s) => s.requiresRestart)
  const restartReasons = useAppStore((s) => s.restartReasons)
  const closeDialog = useAppStore((s) => s.closeDialog)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const resetSettings = useAppStore((s) => s.resetSettings)
  const trustedHosts = useViewStore((s) => s.trustedHosts)
  const revokeHost = useViewStore((s) => s.revokeHost)
  const refreshPoolStatus = useViewStore((s) => s.refreshPoolStatus)
  const kbVisible = useKeyboardStore((s) => s.visible)

  const open = activeDialog === 'app-settings'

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
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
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
            'fixed left-1/2 z-50 flex w-[min(92vw,600px)] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border shadow-2xl outline-none',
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
