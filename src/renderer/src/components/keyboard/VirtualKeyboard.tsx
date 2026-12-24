import { useEffect, useRef } from 'react'
import { Icon } from '@iconify/react'
import type { KeyboardScale } from '@shared/schemas'
import type { KeyboardLayout } from '@shared/keyboardSchemas'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/stores/useAppStore'
import { getLastShellTarget, useKeyboardStore } from '@/stores/useKeyboardStore'

interface KeyDef {
  key: string
  label?: string
  ariaLabel?: string
  wide?: boolean
  grow?: number
  accent?: boolean
  icon?: string
}

const DEFAULT_ROWS: KeyDef[][] = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'].map((k) => ({ key: k })),
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'].map((k) => ({ key: k })),
  [
    { key: '{shift}', label: 'Shift', ariaLabel: 'Shift', wide: true, icon: 'lucide:arrow-big-up' },
    ...['z', 'x', 'c', 'v', 'b', 'n', 'm'].map((k) => ({ key: k })),
    { key: '{bksp}', label: 'Bksp', ariaLabel: 'Backspace', wide: true, icon: 'lucide:delete' }
  ],
  [
    { key: '{symbols}', label: '?123', ariaLabel: 'Symbols layout', wide: true },
    { key: '{num}', label: '123', ariaLabel: 'Numeric layout', wide: true },
    { key: '{space}', label: 'Space', ariaLabel: 'Space', grow: 4 },
    { key: '.' },
    { key: '-' },
    { key: '{enter}', label: 'Enter', ariaLabel: 'Enter', wide: true, accent: true, icon: 'lucide:corner-down-left' }
  ]
]

const SHIFT_ROWS: KeyDef[][] = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'].map((k) => ({ key: k })),
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'].map((k) => ({ key: k })),
  [
    { key: '{shift}', label: 'Shift', ariaLabel: 'Shift', wide: true, accent: true, icon: 'lucide:arrow-big-up-dash' },
    ...['Z', 'X', 'C', 'V', 'B', 'N', 'M'].map((k) => ({ key: k })),
    { key: '{bksp}', label: 'Bksp', ariaLabel: 'Backspace', wide: true, icon: 'lucide:delete' }
  ],
  [
    { key: '{symbols}', label: '?123', ariaLabel: 'Symbols layout', wide: true },
    { key: '{num}', label: '123', ariaLabel: 'Numeric layout', wide: true },
    { key: '{space}', label: 'Space', ariaLabel: 'Space', grow: 4 },
    { key: '.' },
    { key: '_' },
    { key: '{enter}', label: 'Enter', ariaLabel: 'Enter', wide: true, accent: true, icon: 'lucide:corner-down-left' }
  ]
]

const SYMBOL_ROWS: KeyDef[][] = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((k) => ({ key: k })),
  ['@', '#', '$', '%', '&', '*', '-', '_', '+', '='].map((k) => ({ key: k })),
  [
    ...['(', ')', ':', ';', '/', '?', '!', "'", '"'].map((k) => ({ key: k })),
    { key: '{bksp}', label: 'Bksp', ariaLabel: 'Backspace', wide: true, icon: 'lucide:delete' }
  ],
  [
    { key: '{abc}', label: 'ABC', ariaLabel: 'Letters layout', wide: true },
    { key: '{num}', label: '123', ariaLabel: 'Numeric layout', wide: true },
    { key: '{space}', label: 'Space', ariaLabel: 'Space', grow: 4 },
    { key: '.' },
    { key: ',' },
    { key: '{enter}', label: 'Enter', ariaLabel: 'Enter', wide: true, accent: true, icon: 'lucide:corner-down-left' }
  ]
]

const NUMERIC_ROWS: KeyDef[][] = [
  [
    { key: '7' },
    { key: '8' },
    { key: '9' },
    { key: '{bksp}', label: 'Bksp', ariaLabel: 'Backspace', icon: 'lucide:delete' }
  ],
  [{ key: '4' }, { key: '5' }, { key: '6' }, { key: ':' }],
  [{ key: '1' }, { key: '2' }, { key: '3' }, { key: '-' }],
  [
    { key: '{abc}', label: 'ABC', ariaLabel: 'Letters layout' },
    { key: '0' },
    { key: '.' },
    { key: '{enter}', label: 'Enter', ariaLabel: 'Enter', accent: true, icon: 'lucide:corner-down-left' }
  ]
]

const SCALE_CLASSES: Record<KeyboardScale, { keyHeight: string; fontSize: string }> = {
  compact: { keyHeight: 'h-10', fontSize: 'text-sm' },
  normal: { keyHeight: 'h-12', fontSize: 'text-base' },
  large: { keyHeight: 'h-14', fontSize: 'text-lg' }
}

function getRows(layout: KeyboardLayout): KeyDef[][] {
  switch (layout) {
    case 'shift':
      return SHIFT_ROWS
    case 'symbols':
      return SYMBOL_ROWS
    case 'numeric':
      return NUMERIC_ROWS
    default:
      return DEFAULT_ROWS
  }
}

export interface VirtualKeyboardProps {
  floating?: boolean
  getShellTarget?: () => HTMLElement | null
}

export function VirtualKeyboard({
  floating = false,
  getShellTarget = getLastShellTarget
}: VirtualKeyboardProps): React.JSX.Element | null {
  const visible = useKeyboardStore((s) => s.visible)
  const targetMode = useKeyboardStore((s) => s.targetMode)
  const layout = useKeyboardStore((s) => s.layout)
  const capsLock = useKeyboardStore((s) => s.capsLock)
  const pressKey = useKeyboardStore((s) => s.pressKey)
  const setLayout = useKeyboardStore((s) => s.setLayout)
  const hide = useKeyboardStore((s) => s.hide)
  const scale = useAppStore((s) => s.settings.keyboardScale)
  const sectionRef = useRef<HTMLElement | null>(null)

  // Publish the rendered keyboard height so dialogs can size themselves above it.
  useEffect(() => {
    const el = sectionRef.current
    if (!visible || !el) return
    const root = document.documentElement
    const publish = (): void => {
      const rect = el.getBoundingClientRect()
      if (rect.height > 0) {
        const bottomGap = floating ? Math.max(0, window.innerHeight - rect.bottom) : 0
        root.style.setProperty('--vk-height', `${Math.ceil(rect.height + bottomGap)}px`)
      }
    }
    publish()
    window.addEventListener('resize', publish)
    if (typeof ResizeObserver === 'undefined') {
      return () => {
        window.removeEventListener('resize', publish)
        root.style.removeProperty('--vk-height')
      }
    }
    const observer = new ResizeObserver(publish)
    observer.observe(el)
    return () => {
      window.removeEventListener('resize', publish)
      observer.disconnect()
      root.style.removeProperty('--vk-height')
    }
  }, [visible, scale, layout, floating])

  if (!visible) return null

  const rows = getRows(layout)
  const size = SCALE_CLASSES[scale]

  return (
    <section
      ref={sectionRef}
      data-testid="virtual-keyboard"
      data-layout={layout}
      data-target={targetMode ?? 'none'}
      data-floating={floating ? 'true' : 'false'}
      aria-label="Virtual keyboard"
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => e.stopPropagation()}
      className={cn(
        'app-no-drag wallpaper-glass pointer-events-auto shrink-0 shadow-2xl select-none',
        floating
          ? cn(
              'fixed bottom-3 left-1/2 z-[70] -translate-x-1/2 rounded-2xl border px-3 pt-2.5 pb-3',
              layout === 'numeric'
                ? 'w-[min(calc(100vw-24px),28rem)]'
                : 'w-[min(calc(100vw-24px),56rem)]'
            )
          : 'relative z-30 border-t px-2 pt-2 pb-2.5'
      )}
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
        pointerEvents: 'auto'
      }}
    >
      {/* Utility header */}
      <div
        className={cn(
          'mx-auto mb-2 flex items-center justify-between gap-2 px-1',
          layout === 'numeric' ? 'max-w-md' : 'max-w-4xl'
        )}
      >
        <div className="flex items-center gap-1.5">
          {capsLock && (
            <span className="rounded-lg bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--accent)]">
              CAPS
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {(['default', 'symbols', 'numeric'] as const).map((mode) => {
            const active = layout === mode || (mode === 'default' && layout === 'shift')
            const label = mode === 'default' ? 'ABC' : mode === 'symbols' ? '?123' : '123'
            return (
              <button
                key={mode}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setLayout(mode)}
                className={cn(
                  'h-8 cursor-pointer rounded-lg border px-2.5 text-xs font-medium transition-colors',
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'hover:bg-[var(--bg-hover)]'
                )}
                style={!active ? { borderColor: 'var(--border-subtle)' } : undefined}
              >
                {label}
              </button>
            )
          })}

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void pressKey('{clear}', getShellTarget())}
            aria-label="Clear input"
            className="h-8 cursor-pointer rounded-lg border px-2.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            Clear
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => hide()}
            aria-label="Hide virtual keyboard"
            className="flex h-8 w-9 cursor-pointer items-center justify-center rounded-lg border hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Icon icon="lucide:chevron-down" className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Key rows */}
      <div
        className={cn(
          'mx-auto flex flex-col gap-1.5',
          layout === 'numeric' ? 'max-w-md' : 'max-w-4xl'
        )}
      >
        {rows.map((row, rowIndex) => (
          <div key={rowIndex} className="flex items-stretch justify-center gap-1.5">
            {row.map((def) => {
              const displayLabel = def.label ?? def.key
              const isShiftCaps = def.key === '{shift}' && capsLock
              return (
                <button
                  key={`${rowIndex}-${def.key}`}
                  type="button"
                  aria-label={def.ariaLabel ?? displayLabel}
                  data-key={def.key}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void pressKey(def.key, getShellTarget())}
                  style={{
                    flexGrow: def.grow ?? (def.wide ? 1.5 : 1),
                    flexBasis: 0,
                    backgroundColor:
                      def.accent || isShiftCaps ? 'var(--accent)' : 'var(--bg-elevated)',
                    borderColor:
                      def.accent || isShiftCaps ? 'var(--accent)' : 'var(--border-subtle)',
                    color: def.accent || isShiftCaps ? '#ffffff' : 'var(--text-primary)'
                  }}
                  className={cn(
                    size.keyHeight,
                    size.fontSize,
                    'flex cursor-pointer items-center justify-center gap-1 rounded-xl border font-medium shadow-xs transition-colors active:opacity-80'
                  )}
                >
                  {def.icon && <Icon icon={def.icon} className="h-4 w-4 shrink-0" />}
                  {!def.icon && <span>{displayLabel}</span>}
                  {def.icon && def.label && (
                    <span className="hidden text-xs font-semibold sm:inline">{def.label}</span>
                  )}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </section>
  )
}
