import { useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import type { ServicesValidationResult } from '@shared/servicesSchemas'
import { cn } from '@/lib/cn'
import { Button, StatusBanner, type StatusMessage } from '@/components/settings/SettingsUI'

/** Line height of the editor text in px (text-xs + leading-relaxed). Keeps gutter and text aligned. */
const LINE_HEIGHT = 19.5
const PADDING_TOP = 12

export function YamlEditor({
  value,
  onChange,
  validation,
  validating,
  notice,
  onImport,
  onRevert,
  canRevert
}: {
  value: string
  onChange: (value: string) => void
  validation: ServicesValidationResult | null
  validating: boolean
  /** Extra message, e.g. why switching to the Visual Editor was blocked. */
  notice: StatusMessage
  onImport: () => void
  onRevert: () => void
  canRevert: boolean
}): React.JSX.Element {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const lineCount = value.split('\n').length
  const errorLine = validation && !validation.valid ? validation.line : undefined

  const jumpToLine = (line: number): void => {
    const el = textareaRef.current
    if (!el) return
    const lines = value.split('\n')
    const start = lines.slice(0, line - 1).reduce((sum, l) => sum + l.length + 1, 0)
    const end = start + (lines[line - 1]?.length ?? 0)
    el.focus()
    el.setSelectionRange(start, end)
    el.scrollTop = Math.max(0, (line - 3) * LINE_HEIGHT)
  }

  const tone = validating ? 'pending' : validation?.valid ? 'valid' : validation ? 'invalid' : 'idle'

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-4">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          Validated live against the HomeOS schema (syntax, URLs, duplicate names).
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" icon="lucide:file-up" onClick={onImport}>
            Import YAML
          </Button>
          <Button variant="secondary" icon="lucide:undo-2" onClick={onRevert} disabled={!canRevert}>
            Reset to Saved
          </Button>
        </div>
      </div>

      <StatusBanner status={notice} className="shrink-0" />

      <div
        data-testid="yaml-validation-banner"
        role="status"
        aria-live="polite"
        className={cn(
          'banner flex shrink-0 flex-wrap items-center justify-between gap-2',
          tone === 'valid' && 'banner-success',
          tone === 'invalid' && 'banner-error',
          (tone === 'pending' || tone === 'idle') && 'banner-info'
        )}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <Icon
            icon={
              tone === 'pending'
                ? 'lucide:loader-circle'
                : tone === 'valid'
                  ? 'lucide:circle-check'
                  : tone === 'invalid'
                    ? 'lucide:circle-alert'
                    : 'lucide:info'
            }
            className={cn('h-4 w-4 shrink-0', tone === 'pending' && 'animate-spin')}
            aria-hidden
          />
          <span className="min-w-0 break-words">
            {validating
              ? 'Validating YAML...'
              : validation?.valid && validation.stats
                ? `Valid YAML · ${validation.stats.totalGroups} groups · ${validation.stats.totalServices} services · ${validation.stats.pinnedServices} pinned`
                : validation?.error
                  ? validation.error
                  : 'Edit YAML below to validate against the HomeOS schema.'}
          </span>
        </span>
        {errorLine !== undefined && !validating && (
          <button
            type="button"
            onClick={() => jumpToLine(errorLine)}
            className="btn btn-secondary px-3 font-mono text-[11px]"
          >
            Go to line {errorLine}
            {validation?.column !== undefined ? `, col ${validation.column}` : ''}
          </button>
        )}
      </div>

      <div
        className="relative flex min-h-24 flex-1 overflow-hidden rounded-xl border focus-within:border-[var(--accent)]"
        style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
      >
        <div
          aria-hidden
          className="pointer-events-none w-11 shrink-0 overflow-hidden border-r text-right font-mono text-[11px] select-none"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          <div style={{ transform: `translateY(${PADDING_TOP - scrollTop}px)` }}>
            {Array.from({ length: lineCount }, (_, i) => (
              <div
                key={i}
                className={cn('pr-2', errorLine === i + 1 && 'bg-red-500/25 font-bold text-red-400')}
                style={{ height: LINE_HEIGHT, lineHeight: `${LINE_HEIGHT}px` }}
              >
                {i + 1}
              </div>
            ))}
          </div>
        </div>
        <textarea
          ref={textareaRef}
          data-testid="yaml-editor"
          aria-label="Services YAML editor"
          aria-invalid={validation && !validation.valid ? true : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          className="min-h-0 min-w-0 flex-1 resize-none bg-transparent px-3 font-mono text-xs whitespace-pre outline-none"
          style={{
            color: 'var(--text-primary)',
            lineHeight: `${LINE_HEIGHT}px`,
            paddingTop: PADDING_TOP,
            paddingBottom: PADDING_TOP
          }}
        />
      </div>

      {validation && !validation.valid && validation.issues && validation.issues.length > 1 && (
        <ul className="banner banner-error max-h-28 shrink-0 list-inside list-disc overflow-y-auto" aria-label="YAML issues">
          {validation.issues.map((issue, idx) => (
            <li key={idx}>
              {issue.path ? `${issue.path}: ` : ''}
              {issue.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
