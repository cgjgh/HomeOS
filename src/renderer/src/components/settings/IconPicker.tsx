import { useMemo, useState } from 'react'
import { Icon } from '@iconify/react'
import { normalizeIconName } from '@shared/servicesSchemas'
import { cn } from '@/lib/cn'
import {
  ICON_CATEGORIES,
  getOfflineIconCount,
  hasOfflineIcon,
  searchIcons,
  type IconCategoryId,
  type IconPackFilter
} from '@/lib/iconCatalog'
import { Button, SegmentedControl, type SegmentOption } from './SettingsUI'

const PAGE_SIZE = 60

const PACK_OPTIONS: SegmentOption<IconPackFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'mdi', label: 'MDI' },
  { value: 'lucide', label: 'Lucide' }
]

export interface IconPickerProps {
  id: string
  label: string
  value: string
  onChange: (icon: string) => void
  placeholder?: string
  defaultExpanded?: boolean
  showQuickPresets?: boolean
  testIdPrefix?: string
}

export function IconPicker({
  id,
  label,
  value,
  onChange,
  placeholder = 'mdi:application',
  defaultExpanded = false,
  showQuickPresets = false,
  testIdPrefix = 'icon-picker'
}: IconPickerProps): React.JSX.Element {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const [searchQuery, setSearchQuery] = useState('')
  const [category, setCategory] = useState<IconCategoryId>('popular')
  const [pack, setPack] = useState<IconPackFilter>('all')
  const [limit, setLimit] = useState(PAGE_SIZE)

  const totalOfflineCount = useMemo(() => getOfflineIconCount(), [])
  const normalizedValue = normalizeIconName(value)
  const isValidOffline = useMemo(() => hasOfflineIcon(normalizedValue), [normalizedValue])
  const trimmedInput = value.trim()

  const searchResult = useMemo(
    () => searchIcons(searchQuery, { pack, category, limit }),
    [searchQuery, pack, category, limit]
  )

  const quickPresets = useMemo(
    () => searchIcons('', { category: 'popular', limit: 8 }).items,
    []
  )

  const handleInputChange = (nextRaw: string): void => {
    onChange(nextRaw)
    const trimmed = nextRaw.trim()
    if (!trimmed) {
      setSearchQuery('')
      return
    }
    if (!hasOfflineIcon(trimmed)) {
      setSearchQuery(trimmed)
      setLimit(PAGE_SIZE)
      setExpanded(true)
    }
  }

  const handleSelectIcon = (iconName: string): void => {
    onChange(iconName)
  }

  const handleCategoryChange = (nextCategory: IconCategoryId): void => {
    setCategory(nextCategory)
    setSearchQuery('')
    setLimit(PAGE_SIZE)
  }

  const handlePackChange = (nextPack: IconPackFilter): void => {
    setPack(nextPack)
    setLimit(PAGE_SIZE)
  }

  const handleSearchChange = (next: string): void => {
    setSearchQuery(next)
    setLimit(PAGE_SIZE)
  }

  const remaining = Math.max(0, searchResult.total - searchResult.items.length)

  return (
    <div className="flex flex-col gap-2" data-testid={testIdPrefix}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium">
          {label}
        </label>
        <span
          aria-live="polite"
          className="flex items-center gap-1 text-[11px]"
          style={{
            color: trimmedInput && isValidOffline ? 'var(--success)' : 'var(--text-muted)'
          }}
        >
          {trimmedInput && isValidOffline ? (
            <>
              <Icon icon="lucide:check-circle-2" className="h-3 w-3" aria-hidden />
              Offline icon
            </>
          ) : (
            'Type name or search'
          )}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <div
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)'
          }}
        >
          <Icon icon={normalizedValue} className="h-5 w-5" />
        </div>

        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => handleInputChange(e.target.value)}
          placeholder={placeholder}
          className="settings-field min-w-0 flex-1"
        />

        <Button
          data-testid={`${testIdPrefix}-toggle`}
          variant={expanded ? 'primary' : 'secondary'}
          aria-expanded={expanded}
          aria-controls={`${testIdPrefix}-panel`}
          icon={expanded ? 'lucide:chevron-up' : 'lucide:layout-grid'}
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? 'Hide' : 'Browse'}
        </Button>
      </div>

      {showQuickPresets && !expanded && (
        <div className="flex flex-wrap items-center gap-1.5">
          {quickPresets.map((entry) => {
            const selected = normalizedValue === entry.name
            return (
              <button
                key={entry.name}
                type="button"
                title={entry.name}
                aria-label={`Choose icon ${entry.name}`}
                aria-pressed={selected}
                onClick={() => handleSelectIcon(entry.name)}
                className={cn(
                  'flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border transition-colors',
                  selected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'hover:bg-[var(--bg-hover)]'
                )}
                style={!selected ? { borderColor: 'var(--border-subtle)' } : undefined}
              >
                <Icon icon={entry.name} className="h-5 w-5" />
              </button>
            )
          })}
          <Button variant="secondary" className="text-xs" onClick={() => setExpanded(true)}>
            +{totalOfflineCount.toLocaleString()} icons
          </Button>
        </div>
      )}

      {expanded && (
        <div
          id={`${testIdPrefix}-panel`}
          data-testid={`${testIdPrefix}-panel`}
          className="flex flex-col gap-3 rounded-xl border p-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)'
          }}
        >
          {/* Search + Match Count */}
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Icon
                icon="lucide:search"
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
                style={{ color: 'var(--text-muted)' }}
                aria-hidden
              />
              <input
                type="search"
                data-testid={`${testIdPrefix}-search`}
                aria-label={`Search ${label}`}
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder={`Search ${totalOfflineCount.toLocaleString()} icons (e.g. docker, wifi, camera)...`}
                className="settings-field pr-11 pl-9"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear icon search"
                  onClick={() => handleSearchChange('')}
                  className="btn btn-ghost btn-icon absolute top-0 right-0"
                >
                  <Icon icon="lucide:x" className="h-4 w-4" />
                </button>
              )}
            </div>

            <span
              data-testid={`${testIdPrefix}-count`}
              aria-live="polite"
              className="shrink-0 text-xs tabular-nums"
              style={{ color: 'var(--text-muted)' }}
            >
              {searchResult.total.toLocaleString()}{' '}
              {searchResult.total === 1 ? 'match' : 'matches'}
            </span>
          </div>

          {/* Categories + Pack filter */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {ICON_CATEGORIES.map((cat) => {
                const active = !searchQuery.trim() && category === cat.id
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleCategoryChange(cat.id)}
                    className={cn(
                      'min-h-11 cursor-pointer rounded-xl border px-3 text-xs font-medium transition-colors',
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'hover:bg-[var(--bg-hover)]'
                    )}
                    style={!active ? { borderColor: 'var(--border-subtle)' } : undefined}
                  >
                    {cat.label}
                  </button>
                )
              })}
            </div>

            <SegmentedControl
              ariaLabel="Icon pack filter"
              options={PACK_OPTIONS}
              value={pack}
              onChange={handlePackChange}
              className="shrink-0"
            />
          </div>

          {/* Results Grid */}
          {searchResult.items.length === 0 ? (
            <div
              className="rounded-lg border border-dashed px-3 py-6 text-center text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              No matching icons found — try another keyword or clear filters.
            </div>
          ) : (
            <div
              data-testid={`${testIdPrefix}-grid`}
              className="grid max-h-60 grid-cols-3 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-4 md:grid-cols-5"
            >
              {searchResult.items.map((entry) => {
                const selected = normalizedValue === entry.name
                return (
                  <button
                    key={entry.name}
                    type="button"
                    title={entry.name}
                    aria-label={`Choose icon ${entry.name}`}
                    aria-pressed={selected}
                    onClick={() => handleSelectIcon(entry.name)}
                    className={cn(
                      'flex min-h-[60px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-center transition-colors',
                      selected
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'hover:bg-[var(--bg-hover)]'
                    )}
                    style={!selected ? { borderColor: 'var(--border-subtle)' } : undefined}
                  >
                    <Icon icon={entry.name} className="h-5 w-5 shrink-0" />
                    <span className="w-full truncate text-[10px] leading-tight">
                      {entry.shortName}
                    </span>
                    {pack === 'all' && (
                      <span
                        className="rounded px-1 text-[9px] leading-tight uppercase"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-muted)'
                        }}
                      >
                        {entry.prefix}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}

          {remaining > 0 && (
            <Button
              variant="secondary"
              data-testid={`${testIdPrefix}-show-more`}
              onClick={() => setLimit((prev) => prev + PAGE_SIZE)}
              className="w-full"
            >
              Show more ({remaining.toLocaleString()} remaining)
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
