/**
 * Shared building blocks for every settings / system dialog.
 *
 * Conventions (keep dialogs consistent):
 * - Every dialog is wrapped in <SettingsDialogShell>; it owns the overlay, header,
 *   close/back buttons, virtual-keyboard-aware sizing, Dialog.Description and the
 *   optional dirty-state close guard.
 * - Settings rows are cards: <SettingSwitchRow>, <SettingRow>, <SettingLinkRow>.
 *   The whole switch row is tappable.
 * - Destructive actions always go through `useConfirm()`.
 * - Inline feedback uses <StatusBanner>; errors are `role="alert"`, success is `role="status"`.
 * - All interactive controls are at least 44×44px (`.btn`, `.touch-target`, `.settings-field`).
 */
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode
} from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Switch from '@radix-ui/react-switch'
import { Icon } from '@iconify/react'
import { cn } from '@/lib/cn'
import { useThrottledCallback } from '@/hooks/useThrottledCallback'
import { DIALOG_TITLES, useAppStore, type OpenDialogId } from '@/stores/useAppStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { VirtualKeyboard } from '@/components/keyboard/VirtualKeyboard'

// ---------------------------------------------------------------------------
// Virtual keyboard helpers
// ---------------------------------------------------------------------------

export function isInsideVirtualKeyboard(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('[data-testid="virtual-keyboard"]'))
}

type OutsideEvent = { target: EventTarget | null; preventDefault: () => void }

/** Radix Dialog.Content props that stop taps on the floating keyboard from dismissing the dialog. */
export const keepOpenForVirtualKeyboard = {
  onPointerDownOutside: (e: OutsideEvent): void => {
    if (isInsideVirtualKeyboard(e.target)) e.preventDefault()
  },
  onInteractOutside: (e: OutsideEvent): void => {
    if (isInsideVirtualKeyboard(e.target)) e.preventDefault()
  },
  onFocusOutside: (e: OutsideEvent): void => {
    if (isInsideVirtualKeyboard(e.target)) e.preventDefault()
  }
}

/** Max height for a dialog docked to the top of the screen while the virtual keyboard is open. */
export const KEYBOARD_DOCKED_MAX_HEIGHT = 'calc(100vh - var(--vk-height, 300px) - 24px)'

// ---------------------------------------------------------------------------
// Dialog shell
// ---------------------------------------------------------------------------

const SIZE_CLASSES = {
  sm: 'w-[min(94vw,460px)]',
  md: 'w-[min(94vw,600px)]',
  lg: 'w-[min(94vw,760px)]',
  xl: 'w-[min(96vw,960px)]'
} as const

export interface SettingsDialogShellProps {
  dialogId: OpenDialogId
  title: string
  /** Short, visible subtitle; also wired to aria-describedby. */
  description: string
  icon: string
  iconTone?: 'accent' | 'danger'
  /** Accessible label for the ✕ button (e.g. "Close settings"). */
  closeLabel: string
  testId?: string
  size?: keyof typeof SIZE_CLASSES
  /** Use a fixed height (good for tabbed dialogs so switching tabs doesn't resize). */
  fixedHeight?: boolean
  /** Render the floating virtual keyboard (dialogs with text inputs). */
  withKeyboard?: boolean
  /**
   * Called before the dialog is dismissed (Esc, overlay tap, ✕, back).
   * Return false to keep it open, e.g. after the user declines to discard changes.
   */
  onBeforeClose?: () => boolean | Promise<boolean>
  /** Optional Radix Escape handler (e.g. dismiss a dropdown before closing the dialog). */
  onEscapeKeyDown?: (event: KeyboardEvent) => void
  /** Extra header content rendered before the close button (e.g. status chip). */
  headerExtra?: ReactNode
  footer?: ReactNode
  /** Set false when children manage their own scrolling regions. */
  scrollBody?: boolean
  bodyClassName?: string
  children: ReactNode
}

export function SettingsDialogShell({
  dialogId,
  title,
  description,
  icon,
  iconTone = 'accent',
  closeLabel,
  testId,
  size = 'md',
  fixedHeight = false,
  withKeyboard = false,
  onBeforeClose,
  onEscapeKeyDown,
  headerExtra,
  footer,
  scrollBody = true,
  bodyClassName,
  children
}: SettingsDialogShellProps): React.JSX.Element {
  const activeDialog = useAppStore((s) => s.activeDialog)
  const dialogParent = useAppStore((s) => s.dialogParent)
  const closeDialog = useAppStore((s) => s.closeDialog)
  const closeAllDialogs = useAppStore((s) => s.closeAllDialogs)
  const kbVisible = useKeyboardStore((s) => s.visible)
  const bodyRef = useRef<HTMLDivElement | null>(null)

  const open = activeDialog === dialogId
  const parent = open ? dialogParent : null

  const guardedClose = useCallback(
    async (closeAll: boolean): Promise<void> => {
      if (onBeforeClose && !(await onBeforeClose())) return
      if (closeAll) closeAllDialogs()
      else closeDialog()
    },
    [onBeforeClose, closeAllDialogs, closeDialog]
  )

  // Keep the focused field visible above the virtual keyboard.
  useEffect(() => {
    if (!open || !kbVisible) return
    const timer = window.setTimeout(() => {
      const active = document.activeElement
      if (active instanceof HTMLElement && bodyRef.current?.contains(active)) {
        active.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
      }
    }, 60)
    return () => window.clearTimeout(timer)
  }, [open, kbVisible])

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && void guardedClose(false)}>
      <Dialog.Portal>
        <Dialog.Overlay className="app-no-drag fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
        <Dialog.Content
          data-testid={testId}
          onEscapeKeyDown={onEscapeKeyDown}
          {...keepOpenForVirtualKeyboard}
          className={cn(
            'app-no-drag fixed left-1/2 z-50 flex -translate-x-1/2 flex-col overflow-hidden rounded-2xl border shadow-2xl outline-none',
            SIZE_CLASSES[size],
            kbVisible ? 'top-3' : 'top-1/2 -translate-y-1/2',
            !kbVisible && (fixedHeight ? 'h-[min(88vh,780px)]' : 'max-h-[88vh]')
          )}
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
            ...(kbVisible
              ? fixedHeight
                ? { height: KEYBOARD_DOCKED_MAX_HEIGHT }
                : { maxHeight: KEYBOARD_DOCKED_MAX_HEIGHT }
              : {})
          }}
        >
          <header
            className="flex shrink-0 items-center gap-2 border-b py-3 pr-3 pl-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {parent && (
              <button
                type="button"
                onClick={() => void guardedClose(false)}
                aria-label={`Back to ${DIALOG_TITLES[parent]}`}
                title={`Back to ${DIALOG_TITLES[parent]}`}
                className="btn btn-ghost btn-icon -ml-1"
              >
                <Icon icon="lucide:chevron-left" className="h-5 w-5" />
              </button>
            )}
            <Icon
              icon={icon}
              className={cn('h-5 w-5 shrink-0', iconTone === 'danger' && 'text-red-400')}
              style={iconTone === 'accent' ? { color: 'var(--accent)' } : undefined}
            />
            <div className="min-w-0 flex-1">
              <Dialog.Title className="truncate text-lg leading-tight font-semibold">{title}</Dialog.Title>
              <Dialog.Description
                className="truncate text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                {description}
              </Dialog.Description>
            </div>
            {headerExtra}
            <button
              type="button"
              aria-label={closeLabel}
              onClick={() => void guardedClose(true)}
              className="btn btn-ghost btn-icon"
            >
              <Icon icon="lucide:x" className="h-5 w-5" />
            </button>
          </header>

          <div
            ref={bodyRef}
            className={cn(
              'flex min-h-0 flex-1 flex-col',
              scrollBody ? 'gap-6 overflow-y-auto overscroll-contain p-5' : 'overflow-hidden',
              bodyClassName
            )}
          >
            {children}
          </div>

          {footer && (
            <footer
              className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-5 py-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {footer}
            </footer>
          )}
        </Dialog.Content>
        {withKeyboard && <VirtualKeyboard floating />}
      </Dialog.Portal>
    </Dialog.Root>
  )
}

// ---------------------------------------------------------------------------
// Layout primitives
// ---------------------------------------------------------------------------

export function SettingsSection({
  title,
  description,
  action,
  children,
  className
}: {
  title: string
  description?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}): React.JSX.Element {
  const id = useId()
  return (
    <section aria-labelledby={id} className={cn('flex flex-col gap-2.5', className)}>
      <div className="flex items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <h3
            id={id}
            className="text-xs font-semibold tracking-wider uppercase"
            style={{ color: 'var(--text-muted)' }}
          >
            {title}
          </h3>
          {description && (
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              {description}
            </p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function RowText({
  label,
  description,
  htmlFor,
  labelId,
  descriptionId,
  badge
}: {
  label: ReactNode
  description?: ReactNode
  htmlFor?: string
  labelId?: string
  descriptionId?: string
  badge?: ReactNode
}): React.JSX.Element {
  return (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2">
        {htmlFor ? (
          <label id={labelId} htmlFor={htmlFor} className="cursor-pointer text-sm font-medium">
            {label}
          </label>
        ) : (
          <span id={labelId} className="text-sm font-medium">
            {label}
          </span>
        )}
        {badge}
      </div>
      {description && (
        <p id={descriptionId} className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
          {description}
        </p>
      )}
    </div>
  )
}

/** Small pill used to flag rows, e.g. "Restart required". */
export function RowBadge({
  children,
  tone = 'muted'
}: {
  children: ReactNode
  tone?: 'muted' | 'warning' | 'accent'
}): React.JSX.Element {
  return (
    <span
      className={cn(
        'rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase',
        tone === 'warning' && 'border-amber-500/40 bg-amber-500/10 text-amber-500',
        tone === 'accent' && 'border-transparent bg-[var(--accent-soft)] text-[var(--accent)]'
      )}
      style={tone === 'muted' ? { borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' } : undefined}
    >
      {children}
    </span>
  )
}

/** Generic card row: label + description on the left, a control on the right (or below when stacked). */
export function SettingRow({
  label,
  description,
  htmlFor,
  badge,
  stacked = false,
  children,
  testId
}: {
  label: ReactNode
  description?: ReactNode
  htmlFor?: string
  badge?: ReactNode
  stacked?: boolean
  children?: ReactNode
  testId?: string
}): React.JSX.Element {
  return (
    <div
      data-testid={testId}
      className={cn(
        'settings-card flex min-h-[64px] gap-3 px-4 py-3',
        stacked ? 'flex-col' : 'flex-wrap items-center justify-between sm:flex-nowrap'
      )}
    >
      <RowText label={label} description={description} htmlFor={htmlFor} badge={badge} />
      {children && <div className={cn('flex items-center gap-2', !stacked && 'shrink-0')}>{children}</div>}
    </div>
  )
}

export function ToggleSwitch({
  id,
  checked,
  onCheckedChange,
  disabled,
  ...aria
}: {
  id?: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  'aria-label'?: string
  'aria-describedby'?: string
}): React.JSX.Element {
  return (
    <Switch.Root
      id={id}
      checked={checked}
      disabled={disabled}
      onCheckedChange={onCheckedChange}
      {...aria}
      className="relative h-8 w-14 shrink-0 cursor-pointer rounded-full border border-transparent transition-colors disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-[var(--accent)] data-[state=unchecked]:bg-zinc-500/60"
    >
      <Switch.Thumb className="block h-6 w-6 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[26px]" />
    </Switch.Root>
  )
}

/** A switch row where the entire card is tappable. */
export function SettingSwitchRow({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  disabled = false,
  badge,
  testId
}: {
  id: string
  label: string
  description?: ReactNode
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  badge?: ReactNode
  testId?: string
}): React.JSX.Element {
  const descriptionId = description ? `${id}-description` : undefined
  return (
    <div
      data-testid={testId}
      onClick={(e) => {
        if (disabled) return
        // Label and switch clicks are handled natively; only toggle for taps elsewhere on the card.
        if ((e.target as Element).closest('button, label, a, input, select, textarea')) return
        onCheckedChange(!checked)
      }}
      className={cn(
        'settings-card flex min-h-[64px] items-center justify-between gap-4 px-4 py-3',
        disabled ? 'opacity-60' : 'settings-row-button'
      )}
    >
      <RowText
        label={label}
        description={description}
        htmlFor={id}
        descriptionId={descriptionId}
        badge={badge}
      />
      <ToggleSwitch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-describedby={descriptionId}
      />
    </div>
  )
}

/** A row that navigates to another dialog / page. */
export function SettingLinkRow({
  icon,
  label,
  description,
  onClick,
  value,
  testId
}: {
  icon: string
  label: string
  description?: string
  onClick: () => void
  /** Optional current value shown before the chevron. */
  value?: ReactNode
  testId?: string
}): React.JSX.Element {
  const descriptionId = useId()
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      aria-label={label}
      aria-describedby={description ? descriptionId : undefined}
      className="settings-card settings-row-button flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left"
    >
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
      >
        <Icon icon={icon} className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        {description && (
          <span id={descriptionId} className="mt-0.5 block text-xs" style={{ color: 'var(--text-muted)' }}>
            {description}
          </span>
        )}
      </span>
      {value && (
        <span className="max-w-40 shrink-0 truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
          {value}
        </span>
      )}
      <Icon icon="lucide:chevron-right" className="h-5 w-5 shrink-0" style={{ color: 'var(--text-muted)' }} />
    </button>
  )
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-solid' | 'warning-solid'

export function Button({
  variant = 'secondary',
  icon,
  loading = false,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  icon?: string
  loading?: boolean
}): React.JSX.Element {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn('btn', `btn-${variant}`, !children && 'btn-icon', className)}
      {...rest}
    >
      {loading ? (
        <Icon icon="lucide:loader-2" className="h-4 w-4 animate-spin" aria-hidden />
      ) : (
        icon && <Icon icon={icon} className="h-4 w-4" aria-hidden />
      )}
      {children}
    </button>
  )
}

export interface SegmentOption<T extends string> {
  value: T
  label: string
  icon?: string
}

/** Single-choice button group (theme, units, sizes...). Buttons expose aria-pressed. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  disabled,
  className
}: {
  options: SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  disabled?: boolean
  className?: string
}): React.JSX.Element {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn('grid gap-2', className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'btn min-w-0 px-2 font-medium',
              active
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'btn-secondary'
            )}
          >
            {option.icon && <Icon icon={option.icon} className="h-4 w-4 shrink-0" aria-hidden />}
            <span className="truncate">{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/** −/+ stepper: touch friendly replacement for `<input type="number">` on bounded integers. */
export function NumberStepper({
  id,
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  format = (v) => String(v),
  disabled
}: {
  id: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
  /** Used for the −/+ button labels, e.g. "warm view pool size". */
  label: string
  format?: (value: number) => string
  disabled?: boolean
}): React.JSX.Element {
  const clamp = (v: number): number => Math.min(max, Math.max(min, v))
  return (
    <div className="flex items-center gap-1.5" role="group" aria-labelledby={`${id}-label`}>
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        disabled={disabled || value <= min}
        onClick={() => onChange(clamp(value - step))}
        className="btn btn-secondary btn-icon"
      >
        <Icon icon="lucide:minus" className="h-4 w-4" />
      </button>
      <output
        id={id}
        aria-live="polite"
        className="min-w-14 text-center text-sm font-semibold tabular-nums"
      >
        {format(value)}
      </output>
      <button
        type="button"
        aria-label={`Increase ${label}`}
        disabled={disabled || value >= max}
        onClick={() => onChange(clamp(value + step))}
        className="btn btn-secondary btn-icon"
      >
        <Icon icon="lucide:plus" className="h-4 w-4" />
      </button>
    </div>
  )
}

/**
 * Touch-friendly range slider. Updates the UI instantly and commits through a
 * throttled callback (leading + trailing) so dragging doesn't flood IPC.
 */
export function RangeSlider({
  id,
  value,
  min = 0,
  max = 100,
  step = 1,
  disabled,
  onPreview,
  onCommit,
  throttleMs = 120,
  ariaValueText,
  testId
}: {
  id: string
  value: number
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  onPreview?: (value: number) => void
  onCommit: (value: number) => void
  throttleMs?: number
  ariaValueText?: string
  testId?: string
}): React.JSX.Element {
  const [local, setLocal] = useState(value)
  const draggingRef = useRef(false)
  const { call, flush } = useThrottledCallback(onCommit, throttleMs)

  useEffect(() => {
    if (!draggingRef.current) setLocal(value)
  }, [value])

  const pct = max === min ? 0 : ((local - min) / (max - min)) * 100
  const endDrag = (): void => {
    draggingRef.current = false
    flush()
  }

  return (
    <input
      id={id}
      data-testid={testId}
      type="range"
      min={min}
      max={max}
      step={step}
      value={local}
      disabled={disabled}
      aria-valuetext={ariaValueText}
      onPointerDown={() => {
        draggingRef.current = true
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onBlur={endDrag}
      onChange={(e) => {
        const next = Number(e.target.value)
        setLocal(next)
        onPreview?.(next)
        call(next)
      }}
      className="touch-range"
      style={{ ['--range-pct' as string]: `${pct}%` }}
    />
  )
}

// ---------------------------------------------------------------------------
// Forms
// ---------------------------------------------------------------------------

/** Accessibility props for a field with optional hint and error. */
export function fieldA11y(
  id: string,
  { error, hint }: { error?: string | null; hint?: boolean }
): { id: string; 'aria-invalid': boolean | undefined; 'aria-describedby': string | undefined } {
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ')
  return {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy || undefined
  }
}

/** Label + control + hint + inline error, stacked. Pair with `fieldA11y(id, ...)` on the control. */
export function Field({
  id,
  label,
  hint,
  error,
  children,
  className
}: {
  id: string
  label: ReactNode
  hint?: ReactNode
  error?: string | null
  children: ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="flex items-center gap-1 text-xs font-medium text-red-400">
          <Icon icon="lucide:circle-alert" className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {hint}
          </p>
        )
      )}
    </div>
  )
}

export type StatusMessage = {
  type: 'success' | 'error' | 'warning' | 'info'
  message: string
} | null

/** Inline feedback. Errors are announced assertively, everything else politely. */
export function StatusBanner({
  status,
  testId,
  onDismiss,
  className
}: {
  status: StatusMessage
  testId?: string
  onDismiss?: () => void
  className?: string
}): React.JSX.Element | null {
  if (!status) return null
  const icon =
    status.type === 'success'
      ? 'lucide:circle-check'
      : status.type === 'error'
        ? 'lucide:circle-alert'
        : status.type === 'warning'
          ? 'lucide:triangle-alert'
          : 'lucide:info'
  return (
    <div
      role={status.type === 'error' ? 'alert' : 'status'}
      data-testid={testId}
      className={cn('banner flex items-start gap-2', `banner-${status.type}`, className)}
    >
      <Icon icon={icon} className="mt-px h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 break-words">{status.message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="-my-2 -mr-2 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-black/10"
        >
          <Icon icon="lucide:x" className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tabs (WAI-ARIA tabs pattern with arrow-key navigation)
// ---------------------------------------------------------------------------

export interface TabDef<T extends string> {
  id: T
  label: string
  icon?: string
  badge?: ReactNode
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  idPrefix,
  ariaLabel,
  orientation = 'horizontal',
  className
}: {
  tabs: TabDef<T>[]
  value: T
  onChange: (value: T) => void
  idPrefix: string
  ariaLabel: string
  orientation?: 'horizontal' | 'vertical' | 'responsive'
  className?: string
}): React.JSX.Element {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    const index = tabs.findIndex((t) => t.id === value)
    let next = index
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % tabs.length
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = tabs.length - 1
    else return
    e.preventDefault()
    const target = tabs[next]
    onChange(target.id)
    refs.current[target.id]?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      aria-orientation={orientation === 'vertical' ? 'vertical' : 'horizontal'}
      onKeyDown={handleKeyDown}
      className={cn(
        'no-scrollbar flex gap-1',
        orientation === 'vertical' && 'flex-col',
        orientation === 'horizontal' && 'overflow-x-auto',
        orientation === 'responsive' && 'overflow-x-auto sm:flex-col sm:overflow-x-visible',
        className
      )}
    >
      {tabs.map((tab) => {
        const active = tab.id === value
        return (
          <button
            key={tab.id}
            ref={(el) => {
              refs.current[tab.id] = el
            }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${tab.id}`}
            aria-selected={active}
            aria-controls={`${idPrefix}-panel-${tab.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={cn(
              'flex min-h-11 shrink-0 cursor-pointer items-center gap-2.5 rounded-xl px-3 text-sm font-medium whitespace-nowrap transition-colors',
              active ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'hover:bg-[var(--bg-hover)]'
            )}
            style={active ? undefined : { color: 'var(--text-secondary)' }}
          >
            {tab.icon && <Icon icon={tab.icon} className="h-4.5 w-4.5 shrink-0" aria-hidden />}
            <span className="flex-1 text-left">{tab.label}</span>
            {tab.badge}
          </button>
        )
      })}
    </div>
  )
}

export function TabPanel({
  idPrefix,
  tabId,
  children,
  className
}: {
  idPrefix: string
  tabId: string
  children: ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <div
      role="tabpanel"
      id={`${idPrefix}-panel-${tabId}`}
      aria-labelledby={`${idPrefix}-tab-${tabId}`}
      tabIndex={-1}
      className={cn('outline-none', className)}
    >
      {children}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Confirmation dialog
// ---------------------------------------------------------------------------

export interface ConfirmOptions {
  title: string
  message: ReactNode
  confirmLabel: string
  cancelLabel?: string
  tone?: 'danger' | 'warning' | 'primary'
  /** When set, the user must type their password; `confirmWithPassword` resolves to it. */
  passwordLabel?: string
}

interface ConfirmRequest extends ConfirmOptions {
  resolve: (result: { confirmed: boolean; password: string }) => void
}

/**
 * Promise-based confirmation modal. Render `confirmDialog` once in the component tree.
 *
 *   const { confirm, confirmDialog } = useConfirm()
 *   if (await confirm({ title: 'Delete?', message: '...', confirmLabel: 'Delete', tone: 'danger' })) { ... }
 */
export function useConfirm(): {
  confirm: (options: ConfirmOptions) => Promise<boolean>
  confirmWithPassword: (options: ConfirmOptions & { passwordLabel: string }) => Promise<string | null>
  confirmDialog: ReactNode
} {
  const [request, setRequest] = useState<ConfirmRequest | null>(null)

  const ask = useCallback(
    (options: ConfirmOptions) =>
      new Promise<{ confirmed: boolean; password: string }>((resolve) => {
        setRequest({ ...options, resolve })
      }),
    []
  )

  const confirm = useCallback(
    async (options: ConfirmOptions) => (await ask(options)).confirmed,
    [ask]
  )

  const confirmWithPassword = useCallback(
    async (options: ConfirmOptions & { passwordLabel: string }) => {
      const result = await ask(options)
      return result.confirmed ? result.password : null
    },
    [ask]
  )

  const finish = (confirmed: boolean, password = ''): void => {
    request?.resolve({ confirmed, password })
    setRequest(null)
  }

  const confirmDialog = request ? (
    <ConfirmDialog request={request} onFinish={finish} />
  ) : null

  return { confirm, confirmWithPassword, confirmDialog }
}

function ConfirmDialog({
  request,
  onFinish
}: {
  request: ConfirmRequest
  onFinish: (confirmed: boolean, password?: string) => void
}): React.JSX.Element {
  const [password, setPassword] = useState('')
  const passwordId = useId()
  const tone = request.tone ?? 'danger'
  const needsPassword = Boolean(request.passwordLabel)
  const kbVisible = useKeyboardStore((s) => s.visible)

  return (
    <Dialog.Root open onOpenChange={(next) => !next && onFinish(false)}>
      <Dialog.Portal>
        <Dialog.Overlay className="app-no-drag fixed inset-0 z-[55] bg-black/50" />
        <Dialog.Content
          role="alertdialog"
          data-testid="confirm-dialog"
          {...keepOpenForVirtualKeyboard}
          className={cn(
            'app-no-drag fixed left-1/2 z-[60] flex w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-2xl border p-5 shadow-2xl outline-none',
            !(kbVisible && needsPassword) && 'top-1/2 max-h-[calc(100vh-24px)]'
          )}
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
            ...(kbVisible && needsPassword
              ? {
                  top: 'calc((100vh - var(--vk-height, 280px)) / 2)',
                  maxHeight: 'calc(100vh - var(--vk-height, 280px) - 24px)'
                }
              : {})
          }}
        >
          <div className="flex items-start gap-3">
            <span
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
                tone === 'danger' && 'bg-red-500/15 text-red-400',
                tone === 'warning' && 'bg-amber-500/15 text-amber-400',
                tone === 'primary' && 'bg-[var(--accent-soft)] text-[var(--accent)]'
              )}
            >
              <Icon
                icon={tone === 'primary' ? 'lucide:circle-help' : 'lucide:triangle-alert'}
                className="h-5 w-5"
              />
            </span>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-base font-semibold">{request.title}</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
                {request.message}
              </Dialog.Description>
            </div>
          </div>

          {needsPassword && (
            <Field id={passwordId} label={request.passwordLabel}>
              <input
                id={passwordId}
                type="password"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && password) onFinish(true, password)
                }}
                className="settings-field"
              />
            </Field>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => onFinish(false)} autoFocus={!needsPassword}>
              {request.cancelLabel ?? 'Cancel'}
            </Button>
            <Button
              variant={tone === 'danger' ? 'danger-solid' : tone === 'warning' ? 'warning-solid' : 'primary'}
              disabled={needsPassword && !password}
              onClick={() => onFinish(true, password)}
            >
              {request.confirmLabel}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

// ---------------------------------------------------------------------------
// Dirty-state guard
// ---------------------------------------------------------------------------

/**
 * Returns an `onBeforeClose` handler for SettingsDialogShell that asks before
 * discarding unsaved changes.
 */
export function useDiscardChangesGuard(
  isDirty: boolean,
  confirm: (options: ConfirmOptions) => Promise<boolean>
): () => Promise<boolean> {
  return useCallback(async () => {
    if (!isDirty) return true
    return confirm({
      title: 'Discard unsaved changes?',
      message: 'You have changes that have not been saved. Closing now will discard them.',
      confirmLabel: 'Discard Changes',
      cancelLabel: 'Keep Editing',
      tone: 'warning'
    })
  }, [isDirty, confirm])
}

/** Small "Unsaved changes" chip for dialog headers / footers. */
export function UnsavedChip({ show }: { show: boolean }): React.JSX.Element | null {
  if (!show) return null
  return (
    <span
      role="status"
      data-testid="unsaved-changes-chip"
      className="flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-500"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden />
      Unsaved changes
    </span>
  )
}
