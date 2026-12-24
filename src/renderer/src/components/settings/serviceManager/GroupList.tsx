import { Icon } from '@iconify/react'
import { normalizeIconName, type ServicesConfig } from '@shared/servicesSchemas'
import { cn } from '@/lib/cn'
import { Button } from '@/components/settings/SettingsUI'
import type { Selection } from './draftUtils'

/**
 * Master list: groups, each with its services nested underneath.
 * Selecting a row opens it in the detail pane. Destructive actions live in the detail pane.
 */
export function GroupList({
  draft,
  selection,
  invalidIds,
  onSelect,
  onAddGroup,
  onAddService,
  onMoveGroup,
  onMoveService
}: {
  draft: ServicesConfig
  selection: Selection
  invalidIds: Set<string>
  onSelect: (selection: Selection) => void
  onAddGroup: () => void
  onAddService: (groupId: string) => void
  onMoveGroup: (index: number, direction: -1 | 1) => void
  onMoveService: (groupId: string, index: number, direction: -1 | 1) => void
}): React.JSX.Element {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-4 pb-2">
        <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
          Groups ({draft.groups.length})
        </h3>
        <Button variant="primary" icon="lucide:plus" onClick={onAddGroup}>
          Add Group
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
        {draft.groups.length === 0 ? (
          <p
            className="rounded-xl border border-dashed p-4 text-center text-xs"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            No groups yet. Tap Add Group to create one.
          </p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Service groups">
            {draft.groups.map((group, groupIdx) => {
              const groupSelected = selection?.kind === 'group' && selection.groupId === group.id
              return (
                <li key={group.id} className="settings-card flex flex-col gap-1 p-1.5">
                  <ListRow
                    icon={group.icon}
                    label={group.name || 'Untitled group'}
                    meta={`${group.services.length}`}
                    metaLabel={`${group.services.length} services`}
                    selected={groupSelected}
                    invalid={invalidIds.has(group.id)}
                    bold
                    onSelect={() => onSelect({ kind: 'group', groupId: group.id })}
                    moveLabel={`group ${group.name}`}
                    canMoveUp={groupIdx > 0}
                    canMoveDown={groupIdx < draft.groups.length - 1}
                    onMove={(dir) => onMoveGroup(groupIdx, dir)}
                  />

                  {group.services.length > 0 && (
                    <ul className="ml-3 flex flex-col gap-1 border-l pl-2" style={{ borderColor: 'var(--border-subtle)' }}>
                      {group.services.map((service, serviceIdx) => (
                        <li key={service.id}>
                          <ListRow
                            icon={service.icon}
                            label={service.name || 'Untitled service'}
                            pinned={service.pinned}
                            selected={selection?.kind === 'service' && selection.serviceId === service.id}
                            invalid={invalidIds.has(service.id)}
                            onSelect={() =>
                              onSelect({ kind: 'service', groupId: group.id, serviceId: service.id })
                            }
                            moveLabel={`service ${service.name}`}
                            canMoveUp={serviceIdx > 0}
                            canMoveDown={serviceIdx < group.services.length - 1}
                            onMove={(dir) => onMoveService(group.id, serviceIdx, dir)}
                          />
                        </li>
                      ))}
                    </ul>
                  )}

                  <button
                    type="button"
                    onClick={() => onAddService(group.id)}
                    aria-label={`Add service to ${group.name || 'group'}`}
                    className="settings-row-button ml-3 flex min-h-11 items-center gap-2 rounded-lg px-3 text-xs font-medium"
                    style={{ color: 'var(--accent)' }}
                  >
                    <Icon icon="lucide:plus" className="h-4 w-4" aria-hidden />
                    Add Service
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

function ListRow({
  icon,
  label,
  meta,
  metaLabel,
  pinned,
  selected,
  invalid,
  bold,
  onSelect,
  moveLabel,
  canMoveUp,
  canMoveDown,
  onMove
}: {
  icon: string
  label: string
  meta?: string
  metaLabel?: string
  pinned?: boolean
  selected: boolean
  invalid: boolean
  bold?: boolean
  onSelect: () => void
  moveLabel: string
  canMoveUp: boolean
  canMoveDown: boolean
  onMove: (direction: -1 | 1) => void
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex items-center gap-0.5 rounded-lg border',
        selected ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-transparent'
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
        className="settings-row-button flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left"
      >
        <Icon icon={normalizeIconName(icon)} className="h-4 w-4 shrink-0" aria-hidden />
        <span className={cn('truncate text-sm', bold ? 'font-semibold' : 'font-medium')}>{label}</span>
        {invalid && (
          <Icon
            icon="lucide:circle-alert"
            className="h-4 w-4 shrink-0 text-red-400"
            role="img"
            aria-label="Has errors"
          />
        )}
        {pinned && (
          <Icon icon="mdi:pin" className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" role="img" aria-label="Pinned" />
        )}
        {meta && (
          <span className="ml-auto shrink-0 text-[11px]" style={{ color: 'var(--text-muted)' }} aria-label={metaLabel}>
            {meta}
          </span>
        )}
      </button>
      <button
        type="button"
        aria-label={`Move ${moveLabel} up`}
        disabled={!canMoveUp}
        onClick={() => onMove(-1)}
        className="btn btn-ghost btn-icon"
      >
        <Icon icon="lucide:chevron-up" className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label={`Move ${moveLabel} down`}
        disabled={!canMoveDown}
        onClick={() => onMove(1)}
        className="btn btn-ghost btn-icon"
      >
        <Icon icon="lucide:chevron-down" className="h-4 w-4" />
      </button>
    </div>
  )
}
