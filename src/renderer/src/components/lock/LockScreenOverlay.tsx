import { useEffect, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import { useClock } from '@/hooks/useClock'
import { useLockStore } from '@/stores/useLockStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { VirtualKeyboard } from '@/components/keyboard/VirtualKeyboard'

export function LockScreenOverlay(): React.JSX.Element {
  const { time, date } = useClock()
  const unlock = useLockStore((s) => s.unlock)
  const lockoutUntil = useLockStore((s) => s.lockoutUntil)
  const failedAttempts = useLockStore((s) => s.failedAttempts)
  const toggleKeyboard = useKeyboardStore((s) => s.toggleManual)
  const kbVisible = useKeyboardStore((s) => s.visible)

  const inputRef = useRef<HTMLInputElement | null>(null)
  const [password, setPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!lockoutUntil || lockoutUntil <= Date.now()) return
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 250)
    return () => window.clearInterval(timer)
  }, [lockoutUntil])

  const remainingMs = lockoutUntil ? Math.max(0, lockoutUntil - nowMs) : 0
  const isLockedOut = remainingMs > 0
  const remainingSec = Math.ceil(remainingMs / 1000)

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!password) {
      setErrorMessage('Enter your password to unlock.')
      return
    }
    if (isLockedOut) return

    setSubmitting(true)
    setErrorMessage(null)
    const result = await unlock(password)
    setSubmitting(false)

    if (!result.unlocked) {
      setErrorMessage(result.error ?? 'Incorrect password.')
      setPassword('')
      setNowMs(Date.now())
      inputRef.current?.focus()
    }
  }

  return (
    <div
      data-testid="lock-screen-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="HomeOS Locked"
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center p-6 backdrop-blur-xl"
      style={{
        backgroundColor: 'rgba(9, 9, 11, 0.92)',
        color: 'var(--text-primary)'
      }}
    >
      <div
        className={`flex w-full max-w-md flex-col items-center gap-6 rounded-3xl border p-8 shadow-2xl ${
          kbVisible ? 'mb-[260px]' : ''
        }`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)'
        }}
      >
        <div className="flex flex-col items-center text-center">
          <div className="text-5xl font-bold tracking-tight tabular-nums">{time}</div>
          <div className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            {date}
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-medium" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}>
          <Icon icon="lucide:lock" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
          HomeOS is locked
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex w-full flex-col gap-3">
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                if (errorMessage) setErrorMessage(null)
              }}
              placeholder="Enter password or PIN"
              aria-label="Unlock password"
              autoComplete="current-password"
              disabled={submitting}
              className="h-12 min-w-0 flex-1 rounded-xl border px-4 text-sm outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: errorMessage ? 'var(--danger)' : 'var(--border-subtle)'
              }}
            />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleKeyboard()}
              aria-label="Toggle lock keyboard"
              className="touch-target flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Icon icon="lucide:keyboard" className="h-5 w-5" />
            </button>
          </div>

          {(errorMessage || isLockedOut) && (
            <div
              role="alert"
              data-testid="lock-error"
              className="rounded-xl border border-red-500/40 bg-red-500/12 px-3.5 py-2.5 text-center text-xs font-medium text-red-300"
            >
              {isLockedOut
                ? `Too many failed attempts. Try again in ${remainingSec}s.`
                : errorMessage}
            </div>
          )}

          {failedAttempts > 0 && !isLockedOut && !errorMessage && (
            <div className="text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Failed attempts: {failedAttempts}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || isLockedOut}
            className="touch-target h-12 w-full cursor-pointer rounded-xl text-sm font-semibold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {isLockedOut ? `Locked (${remainingSec}s)` : submitting ? 'Unlocking...' : 'Unlock'}
          </button>
        </form>
      </div>

      <VirtualKeyboard floating />
    </div>
  )
}
