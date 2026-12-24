import { Icon } from '@iconify/react'

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const

export interface PinPadProps {
  value: string
  disabled?: boolean
  submitLabel?: string
  onChange: (nextValue: string) => void
  onSubmit: () => void
}

export function PinPad({
  value,
  disabled = false,
  submitLabel = 'Unlock',
  onChange,
  onSubmit
}: PinPadProps): React.JSX.Element {
  const appendDigit = (digit: string): void => {
    if (disabled || value.length >= 32) return
    onChange(`${value}${digit}`)
  }

  const handleBackspace = (): void => {
    if (disabled || value.length === 0) return
    onChange(value.slice(0, -1))
  }

  const handleClear = (): void => {
    if (disabled) return
    onChange('')
  }

  return (
    <div data-testid="pin-pad" className="flex w-full flex-col gap-3">
      <div
        className="grid grid-cols-3 gap-2"
        role="group"
        aria-label="Numeric PIN pad"
      >
        {DIGITS.map((digit) => (
          <button
            key={digit}
            type="button"
            disabled={disabled}
            onClick={() => appendDigit(digit)}
            className="flex min-h-14 cursor-pointer items-center justify-center rounded-2xl border text-xl font-semibold tabular-nums transition-colors hover:bg-[var(--bg-hover)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)'
            }}
          >
            {digit}
          </button>
        ))}

        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={handleClear}
          aria-label="Clear PIN"
          className="flex min-h-14 cursor-pointer items-center justify-center rounded-2xl border text-sm font-medium transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)'
          }}
        >
          Clear
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => appendDigit('0')}
          className="flex min-h-14 cursor-pointer items-center justify-center rounded-2xl border text-xl font-semibold tabular-nums transition-colors hover:bg-[var(--bg-hover)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)'
          }}
        >
          0
        </button>

        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={handleBackspace}
          aria-label="Delete last digit"
          className="flex min-h-14 cursor-pointer items-center justify-center rounded-2xl border transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)'
          }}
        >
          <Icon icon="lucide:delete" className="h-5 w-5" />
        </button>
      </div>

      <button
        type="button"
        disabled={disabled || value.length === 0}
        onClick={onSubmit}
        className="touch-target h-12 w-full cursor-pointer rounded-xl text-sm font-semibold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
        style={{ backgroundColor: 'var(--accent)' }}
      >
        {submitLabel}
      </button>
    </div>
  )
}
