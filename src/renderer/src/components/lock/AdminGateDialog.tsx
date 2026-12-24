import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Icon } from '@iconify/react'
import { cn } from '@/lib/cn'
import { useAppStore, type DialogId } from '@/stores/useAppStore'
import { useLockStore } from '@/stores/useLockStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { VirtualKeyboard } from '@/components/keyboard/VirtualKeyboard'
import { PinPad } from './PinPad'

const DIALOG_LABELS: Record<Exclude<DialogId, null>, string> = {
  'app-settings': 'Application Settings',
  'service-manager': 'Service Manager',
  'keyboard-settings': 'Keyboard Settings',
  'network-settings': 'Network Settings',
  'power-controls': 'Power Controls',
  'hardware-controls': 'Hardware Controls',
  'wallpaper-settings': 'Wallpaper Settings',
  'weather-settings': 'Weather Settings'
}

export function AdminGateDialog(): React.JSX.Element {
  const pendingDialog = useAppStore((s) => s.pendingProtectedDialog)
  const pendingAction = useAppStore((s) => s.pendingProtectedAction)
  const resolveProtectedDialog = useAppStore((s) => s.resolveProtectedDialog)
  const cancelProtectedDialog = useAppStore((s) => s.cancelProtectedDialog)

  const verifyPassword = useLockStore((s) => s.verifyPassword)
  const lockoutUntil = useLockStore((s) => s.lockoutUntil)
  const pinPadMode = useLockStore((s) => s.pinPadMode)

  const toggleKeyboard = useKeyboardStore((s) => s.toggleManual)
  const kbVisible = useKeyboardStore((s) => s.visible)

  const inputRef = useRef<HTMLInputElement | null>(null)
  const [password, setPassword] = useState('')
  const [usePinPad, setUsePinPad] = useState(pinPadMode)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const open = pendingDialog !== null || pendingAction !== null
  const isKeyboardDocked = kbVisible && !usePinPad
  const promptDescription = pendingDialog
    ? `Enter PIN or password to open ${DIALOG_LABELS[pendingDialog]}.`
    : pendingAction
      ? `Enter PIN or password to ${pendingAction.description}.`
      : 'Enter PIN or password to continue.'

  useEffect(() => {
    if (!open) return
    setPassword('')
    setErrorMessage(null)
    setUsePinPad(useLockStore.getState().pinPadMode)
    setNowMs(Date.now())
    if (!useLockStore.getState().pinPadMode) {
      window.setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [open])

  useEffect(() => {
    if (!open || !lockoutUntil || lockoutUntil <= Date.now()) return
    const timer = window.setInterval(() => setNowMs(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [open, lockoutUntil])

  const remainingMs = lockoutUntil ? Math.max(0, lockoutUntil - nowMs) : 0
  const isLockedOut = remainingMs > 0
  const remainingSec = Math.ceil(remainingMs / 1000)

  const attemptVerify = async (): Promise<void> => {
    if (!password) {
      setErrorMessage('Enter the admin password or PIN.')
      return
    }
    if (isLockedOut || submitting) return

    setSubmitting(true)
    setErrorMessage(null)
    const result = await verifyPassword(password)
    setSubmitting(false)

    if (result.unlocked) {
      setPassword('')
      resolveProtectedDialog()
    } else {
      setErrorMessage(result.error ?? 'Incorrect password.')
      setPassword('')
      setNowMs(Date.now())
      if (!usePinPad) window.setTimeout(() => inputRef.current?.focus(), 0)
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && cancelProtectedDialog()}>
      <Dialog.Portal>
        <Dialog.Overlay className="app-no-drag fixed inset-0 z-50 bg-black/70 backdrop-blur-sm" />
        <Dialog.Content
          data-testid="admin-gate-dialog"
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
            'app-no-drag fixed left-1/2 z-50 flex w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-2xl border p-6 shadow-2xl outline-none',
            !isKeyboardDocked && 'top-1/2 max-h-[calc(100vh-24px)]'
          )}
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
            ...(isKeyboardDocked
              ? {
                  top: 'calc((100vh - var(--vk-height, 280px)) / 2)',
                  maxHeight: 'calc(100vh - var(--vk-height, 280px) - 24px)'
                }
              : {})
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Icon icon="lucide:shield-check" className="h-5 w-5" />
              </div>
              <div>
                <Dialog.Title className="text-base font-semibold">Admin Verification</Dialog.Title>
                <Dialog.Description className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {promptDescription}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Cancel admin verification"
                className="touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
              >
                <Icon icon="lucide:x" className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setUsePinPad((prev) => !prev)}
              className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Icon icon={usePinPad ? 'lucide:keyboard' : 'lucide:grid-3x3'} className="h-3.5 w-3.5" />
              {usePinPad ? 'Use Keyboard' : 'Use PIN Pad'}
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              void attemptVerify()
            }}
            className="flex flex-col gap-3"
          >
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  if (errorMessage) setErrorMessage(null)
                }}
                placeholder={usePinPad ? 'PIN' : 'Admin password or PIN'}
                aria-label="Admin password"
                disabled={submitting}
                className="h-12 min-w-0 flex-1 rounded-xl border px-4 text-center text-sm tracking-widest outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: errorMessage ? 'var(--danger)' : 'var(--border-subtle)'
                }}
              />
              {!usePinPad && (
                <button
                  type="button"
                  data-keyboard-toggle="true"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => toggleKeyboard()}
                  aria-label="Toggle admin keyboard"
                  className="touch-target flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <Icon icon="lucide:keyboard" className="h-5 w-5" />
                </button>
              )}
            </div>

            {(errorMessage || isLockedOut) && (
              <div
                role="alert"
                data-testid="admin-gate-error"
                className="rounded-xl border border-red-500/40 bg-red-500/12 px-3.5 py-2 text-center text-xs font-medium text-red-300"
              >
                {isLockedOut
                  ? `Too many failed attempts. Try again in ${remainingSec}s.`
                  : errorMessage}
              </div>
            )}

            {usePinPad ? (
              <PinPad
                value={password}
                disabled={submitting || isLockedOut}
                submitLabel={isLockedOut ? `Locked (${remainingSec}s)` : submitting ? 'Verifying...' : 'Verify'}
                onChange={(next) => {
                  setPassword(next)
                  if (errorMessage) setErrorMessage(null)
                }}
                onSubmit={() => void attemptVerify()}
              />
            ) : (
              <button
                type="submit"
                disabled={submitting || isLockedOut}
                className="touch-target h-11 w-full cursor-pointer rounded-xl text-sm font-semibold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {isLockedOut ? `Locked (${remainingSec}s)` : submitting ? 'Verifying...' : 'Verify'}
              </button>
            )}
          </form>
        </Dialog.Content>
        {!usePinPad && <VirtualKeyboard floating />}
      </Dialog.Portal>
    </Dialog.Root>
  )
}
