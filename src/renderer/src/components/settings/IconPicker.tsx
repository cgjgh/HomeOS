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

const PAGE_SIZE = 60

const PACK_OPTIONS: readonly { value: IconPackFilter; label: string }[] = [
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
          className={cn(
            'flex items-center gap-1 text-[11px]',
            trimmedInput && isValidOffline ? 'text-emerald-400' : 'text-[var(--text-muted)]'
          )}
        >
          {trimmedInput && isValidOffline ? (
            <>
              <Icon icon="lucide:check-circle-2" className="h-3 w-3" />
              Offline icon
            </>
          ) : (
            'Type name or search'
          )}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-label={`${expanded ? 'Hide' : 'Browse'} icons for ${label}`}
          aria-expanded={expanded}
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:border-[var(--accent)]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: expanded ? 'var(--accent)' : 'var(--border-subtle)'
          }}
        >
          <Icon icon={normalizedValue} className="h-5 w-5" />
        </button>

        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => handleInputChange(e.target.value)}
          placeholder={placeholder}
          className="h-10 min-w-0 flex-1 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)'
          }}
        />

        <button
          type="button"
          data-testid={`${testIdPrefix}-toggle`}
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className={cn(
            'flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors',
            expanded
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'hover:bg-[var(--bg-hover)]'
          )}
          style={
            !expanded
              ? {
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)'
                }
              : undefined
          }
        >
          <Icon icon={expanded ? 'lucide:chevron-up' : 'lucide:layout-grid'} className="h-3.5 w-3.5" />
          <span>{expanded ? 'Hide' : 'Browse'}</span>
        </button>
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
                  'flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition-colors',
                  selected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'hover:bg-[var(--bg-hover)]'
                )}
                style={!selected ? { borderColor: 'var(--border-subtle)' } : undefined}
              >
                <Icon icon={entry.name} className="h-4.5 w-4.5" />
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="h-9 cursor-pointer rounded-lg border px-2.5 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)'
            }}
          >
            +{totalOfflineCount.toLocaleString()} icons
          </button>
        </div>
      )}

      {expanded && (
        <div
          data-testid={`${testIdPrefix}-panel`}
          className="flex flex-col gap-2.5 rounded-xl border p-3"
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
              />
              <input
                type="search"
                data-testid={`${testIdPrefix}-search`}
                aria-label={`Search ${label}`}
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder={`Search ${totalOfflineCount.toLocaleString()} icons (e.g. docker, wifi, camera)...`}
                className="h-10 w-full rounded-lg border pr-8 pl-9 text-xs outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear icon search"
                  onClick={() => handleSearchChange('')}
                  className="absolute top-1/2 right-2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded hover:bg-[var(--bg-hover)]"
                >
                  <Icon icon="lucide:x" className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <span
              data-testid={`${testIdPrefix}-count`}
              className="shrink-0 text-[11px] tabular-nums"
              style={{ color: 'var(--text-muted)' }}
            >
              {searchResult.total.toLocaleString()}{' '}
              {searchResult.total === 1 ? 'match' : 'matches'}
            </span>
          </div>

          {/* Categories + Pack filter */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {ICON_CATEGORIES.map((cat) => {
                const active = !searchQuery.trim() && category === cat.id
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleCategoryChange(cat.id)}
                    className={cn(
                      'h-8 cursor-pointer rounded-lg border px-2.5 text-[11px] font-medium transition-colors',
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

            <div
              role="group"
              aria-label="Icon pack filter"
              className="flex rounded-lg border p-0.5"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)'
              }}
            >
              {PACK_OPTIONS.map((option) => {
                const active = pack === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handlePackChange(option.value)}
                    className={cn(
                      'h-7 cursor-pointer rounded-md px-2 text-[11px] font-medium transition-colors',
                      active ? 'bg-[var(--accent)] text-white' : 'hover:bg-[var(--bg-hover)]'
                    )}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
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
              className="grid max-h-56 grid-cols-3 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-5"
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
                      'flex min-h-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border px-1.5 py-2 text-center transition-colors',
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
            <button
              type="button"
              data-testid={`${testIdPrefix}-show-more`}
              onClick={() => setLimit((prev) => prev + PAGE_SIZE)}
              className="h-9 cursor-pointer rounded-lg border text-xs font-medium hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Show more ({remaining.toLocaleString()} remaining)
            </button>
          )}
        </div>
      )}
    </div>
  )
}
