import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Switch from '@radix-ui/react-switch'
import { Icon } from '@iconify/react'
import type { KeyboardScale } from '@shared/schemas'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/stores/useAppStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { VirtualKeyboard } from '@/components/keyboard/VirtualKeyboard'

const SCALE_OPTIONS: { value: KeyboardScale; label: string }[] = [
  { value: 'compact', label: 'Compact' },
  { value: 'normal', label: 'Normal' },
  { value: 'large', label: 'Large' }
]

function isInsideVirtualKeyboard(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('[data-testid="virtual-keyboard"]'))
}

export function KeyboardSettingsDialog(): React.JSX.Element {
  const activeDialog = useAppStore((s) => s.activeDialog)
  const settings = useAppStore((s) => s.settings)
  const closeDialog = useAppStore((s) => s.closeDialog)
  const updateSettings = useAppStore((s) => s.updateSettings)

  const kbVisible = useKeyboardStore((s) => s.visible)
  const kbTargetMode = useKeyboardStore((s) => s.targetMode)
  const kbLayout = useKeyboardStore((s) => s.layout)

  const [testText, setTestText] = useState('')
  const [testNumber, setTestNumber] = useState('')

  const open = activeDialog === 'keyboard-settings'

  const handleResetDefaults = (): void => {
    void updateSettings({
      keyboardShowOnFocus: true,
      keyboardAutoHideOnBlur: true,
      keyboardAutoNumeric: true,
      keyboardScale: 'normal'
    })
  }

  return (
    <Dialog.Root open={open} onOpenChange={(nextOpen) => !nextOpen && closeDialog()}>
      <Dialog.Portal>
        <Dialog.Overlay className="app-no-drag fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
        <Dialog.Content
          data-testid="keyboard-settings-dialog"
          onPointerDownOutside={(e) => {
            if (isInsideVirtualKeyboard(e.target)) e.preventDefault()
          }}
          onInteractOutside={(e) => {
            if (isInsideVirtualKeyboard(e.target)) e.preventDefault()
          }}
          onFocusOutside={(e) => {
            if (isInsideVirtualKeyboard(e.target)) e.preventDefault()
          }}
          className={cn(
            'app-no-drag fixed left-1/2 z-50 flex w-[min(92vw,580px)] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border shadow-2xl outline-none',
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
              <Icon icon="lucide:keyboard" className="h-5 w-5" style={{ color: 'var(--accent)' }} />
              <Dialog.Title className="text-lg font-semibold">Virtual Keyboard Settings</Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close keyboard settings"
                className="touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
              >
                <Icon icon="lucide:x" className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>

          <div className="flex flex-col gap-5 overflow-y-auto p-6">
            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                Behavior
              </h3>

              <div
                className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <div>
                  <label htmlFor="kb-show-on-focus" className="block cursor-pointer text-sm font-medium">
                    Show on Focus
                  </label>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Automatically open the keyboard when focusing shell or embedded inputs.
                  </p>
                </div>
                <Switch.Root
                  id="kb-show-on-focus"
                  checked={settings.keyboardShowOnFocus}
                  onCheckedChange={(checked) => void updateSettings({ keyboardShowOnFocus: checked })}
                  className="relative h-7 w-12 shrink-0 cursor-pointer rounded-full border border-transparent transition-colors data-[state=checked]:bg-[var(--accent)] data-[state=unchecked]:bg-zinc-600"
                >
                  <Switch.Thumb className="block h-5.5 w-5.5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[22px]" />
                </Switch.Root>
              </div>

              <div
                className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <div>
                  <label htmlFor="kb-auto-hide-on-blur" className="block cursor-pointer text-sm font-medium">
                    Auto-Hide on Focus Loss
                  </label>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Automatically hide the keyboard when an input loses focus.
                  </p>
                </div>
                <Switch.Root
                  id="kb-auto-hide-on-blur"
                  checked={settings.keyboardAutoHideOnBlur}
                  onCheckedChange={(checked) => void updateSettings({ keyboardAutoHideOnBlur: checked })}
                  className="relative h-7 w-12 shrink-0 cursor-pointer rounded-full border border-transparent transition-colors data-[state=checked]:bg-[var(--accent)] data-[state=unchecked]:bg-zinc-600"
                >
                  <Switch.Thumb className="block h-5.5 w-5.5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[22px]" />
                </Switch.Root>
              </div>

              <div
                className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <div>
                  <label htmlFor="kb-auto-numeric" className="block cursor-pointer text-sm font-medium">
                    Auto Numeric Layout
                  </label>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Switch to the numeric keypad automatically for number and tel inputs.
                  </p>
                </div>
                <Switch.Root
                  id="kb-auto-numeric"
                  checked={settings.keyboardAutoNumeric}
                  onCheckedChange={(checked) => void updateSettings({ keyboardAutoNumeric: checked })}
                  className="relative h-7 w-12 shrink-0 cursor-pointer rounded-full border border-transparent transition-colors data-[state=checked]:bg-[var(--accent)] data-[state=unchecked]:bg-zinc-600"
                >
                  <Switch.Thumb className="block h-5.5 w-5.5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[22px]" />
                </Switch.Root>
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                Keyboard Size
              </h3>
              <div className="grid grid-cols-3 gap-2">
                {SCALE_OPTIONS.map((option) => {
                  const active = settings.keyboardScale === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => void updateSettings({ keyboardScale: option.value })}
                      className={cn(
                        'touch-target cursor-pointer rounded-xl border text-sm font-medium transition-colors',
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'hover:bg-[var(--bg-hover)]'
                      )}
                      style={!active ? { borderColor: 'var(--border-subtle)' } : undefined}
                    >
                      {option.label}
                    </button>
                  )
                })}
              </div>
            </section>

            <section className="flex flex-wrap gap-2 text-xs">
              <span
                className="rounded-full border px-3 py-1"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
              >
                Status: {kbVisible ? 'Visible' : 'Hidden'}
              </span>
              <span
                className="rounded-full border px-3 py-1"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
              >
                Target: {kbTargetMode ?? 'none'}
              </span>
              <span
                className="rounded-full border px-3 py-1"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
              >
                Layout: {kbLayout}
              </span>
            </section>

            <section className="flex flex-col gap-3 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
              <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                Test Keyboard
              </h3>
              <label className="flex flex-col gap-1 text-xs font-medium">
                Test Text Input
                <input
                  type="text"
                  value={testText}
                  onChange={(e) => setTestText(e.target.value)}
                  placeholder="Tap here to test QWERTY layout"
                  className="h-11 rounded-xl border px-3 text-sm outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)'
                  }}
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium">
                Test Numeric Input
                <input
                  type="number"
                  inputMode="numeric"
                  value={testNumber}
                  onChange={(e) => setTestNumber(e.target.value)}
                  placeholder="Tap here to test numeric layout"
                  className="h-11 rounded-xl border px-3 text-sm outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)'
                  }}
                />
              </label>
            </section>
          </div>

          <div
            className="flex items-center justify-end gap-2 border-t px-6 py-3.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={handleResetDefaults}
              className="touch-target cursor-pointer rounded-xl border px-4 text-xs font-medium hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Reset Defaults
            </button>
          </div>
        </Dialog.Content>
        <VirtualKeyboard floating />
      </Dialog.Portal>
    </Dialog.Root>
  )
}
