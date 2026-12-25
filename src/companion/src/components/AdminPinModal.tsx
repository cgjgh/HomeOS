import { useState } from 'react'

export function AdminPinModal({
  message,
  onSubmit,
  onCancel
}: {
  message: string
  onSubmit: (pin: string) => void
  onCancel: () => void
}): React.JSX.Element {
  const [pin, setPin] = useState('')

  return (
    <div
      data-testid="companion-admin-pin-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Admin PIN required"
    >
      <form
        className="c-card flex w-full max-w-sm flex-col gap-4 p-5 shadow-2xl"
        onSubmit={(e) => {
          e.preventDefault()
          if (pin.trim()) onSubmit(pin)
        }}
      >
        <div>
          <h2 className="text-base font-semibold">Admin PIN Required</h2>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
            {message}
          </p>
        </div>
        <input
          type="password"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          placeholder="Enter admin PIN or password"
          aria-label="Admin PIN"
          autoFocus
          className="c-input"
        />
        <div className="flex justify-end gap-2">
          <button type="button" className="c-btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="c-btn c-btn-primary" disabled={!pin.trim()}>
            Verify
          </button>
        </div>
      </form>
    </div>
  )
}
