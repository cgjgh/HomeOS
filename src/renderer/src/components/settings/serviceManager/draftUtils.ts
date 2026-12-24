import yaml from 'js-yaml'
import {
  isAllowedServiceUrl,
  normalizeIconName,
  slugifyId,
  type Service,
  type ServiceGroup,
  type ServicesConfig
} from '@shared/servicesSchemas'

export const REFRESH_MAX_SEC = 86_400
export const ZOOM_MIN = 0.5
export const ZOOM_MAX = 2

/** Which item the detail pane is editing. */
export type Selection =
  | { kind: 'group'; groupId: string }
  | { kind: 'service'; groupId: string; serviceId: string }
  | null

export function cloneConfig(config: ServicesConfig): ServicesConfig {
  return {
    groups: config.groups.map((group) => ({
      ...group,
      services: group.services.map((service) => ({ ...service }))
    }))
  }
}

export function configsEqual(a: ServicesConfig, b: ServicesConfig): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** Same options the main process uses, so Visual → YAML output matches the saved file format. */
export function serializeDraftYaml(config: ServicesConfig): string {
  return yaml.dump(config, { indent: 2, lineWidth: -1, noRefs: true, sortKeys: false })
}

/** "New Group", "New Group 2", ... — first name not already used (case-insensitive). */
export function nextUniqueName(base: string, existingNames: Iterable<string>): string {
  const used = new Set(Array.from(existingNames, (n) => n.trim().toLowerCase()))
  if (!used.has(base.toLowerCase())) return base
  let i = 2
  while (used.has(`${base} ${i}`.toLowerCase())) i++
  return `${base} ${i}`
}

export function makeUniqueId(prefix: string, existing: Set<string>): string {
  const id = slugifyId(prefix)
  if (!existing.has(id)) return id
  let i = 2
  while (existing.has(`${id}-${i}`)) i++
  return `${id}-${i}`
}

export function moveItem<T>(items: T[], fromIndex: number, direction: -1 | 1): T[] {
  const toIndex = fromIndex + direction
  if (toIndex < 0 || toIndex >= items.length) return items
  const next = [...items]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  return next
}

export function createGroup(draft: ServicesConfig): ServiceGroup {
  const name = nextUniqueName(
    'New Group',
    draft.groups.map((g) => g.name)
  )
  return {
    id: makeUniqueId(name, new Set(draft.groups.map((g) => g.id))),
    name,
    icon: 'mdi:folder',
    services: []
  }
}

export function createService(draft: ServicesConfig, group: ServiceGroup): Service {
  const name = nextUniqueName(
    'New Service',
    group.services.map((s) => s.name)
  )
  const usedIds = new Set(draft.groups.flatMap((g) => g.services.map((s) => s.id)))
  return {
    id: makeUniqueId(`${group.id}-${name}`, usedIds),
    name,
    url: 'https://example.com',
    icon: 'mdi:application',
    description: '',
    pinned: false,
    zoomFactor: 1,
    refreshIntervalSec: 0,
    restrictToOrigin: false,
    healthCheck: true,
    healthUrl: ''
  }
}

export function normalizeDraft(draft: ServicesConfig): ServicesConfig {
  return {
    groups: draft.groups.map((group) => ({
      ...group,
      name: group.name.trim(),
      icon: normalizeIconName(group.icon),
      services: group.services.map((service) => ({
        ...service,
        name: service.name.trim(),
        url: service.url.trim(),
        icon: normalizeIconName(service.icon),
        healthUrl: service.healthUrl.trim()
      }))
    }))
  }
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export const groupFieldKey = (groupId: string, field: 'name'): string => `group:${groupId}:${field}`
export const serviceFieldKey = (
  serviceId: string,
  field: 'name' | 'url' | 'refresh' | 'healthUrl'
): string => `service:${serviceId}:${field}`

export interface DraftValidation {
  /** Inline error per field key (see groupFieldKey / serviceFieldKey). */
  fields: Record<string, string>
  /** Human-readable summary messages, in display order. */
  messages: string[]
  /** Group / service ids containing at least one error (for list markers). */
  invalidIds: Set<string>
}

export function validateDraft(draft: ServicesConfig): DraftValidation {
  const fields: Record<string, string> = {}
  const messages: string[] = []
  const invalidIds = new Set<string>()
  const groupNames = new Set<string>()

  const flag = (key: string, ids: string[], fieldMessage: string, summary: string): void => {
    if (!fields[key]) fields[key] = fieldMessage
    ids.forEach((id) => invalidIds.add(id))
    messages.push(summary)
  }

  for (const group of draft.groups) {
    const groupName = group.name.trim()
    const groupLabel = groupName || 'Untitled group'
    if (!groupName) {
      flag(groupFieldKey(group.id, 'name'), [group.id], 'Group name is required.', 'Every group must have a name.')
    } else if (groupNames.has(groupName.toLowerCase())) {
      flag(
        groupFieldKey(group.id, 'name'),
        [group.id],
        'Another group already uses this name.',
        `Duplicate group name "${groupName}".`
      )
    }
    groupNames.add(groupName.toLowerCase())

    const serviceNames = new Set<string>()
    for (const service of group.services) {
      const name = service.name.trim()
      const ids = [group.id, service.id]
      if (!name) {
        flag(
          serviceFieldKey(service.id, 'name'),
          ids,
          'Service name is required.',
          `Group "${groupLabel}": every service must have a name.`
        )
      } else if (serviceNames.has(name.toLowerCase())) {
        flag(
          serviceFieldKey(service.id, 'name'),
          ids,
          'Another service in this group already uses this name.',
          `Group "${groupLabel}": duplicate service name "${name}".`
        )
      }
      serviceNames.add(name.toLowerCase())

      const label = name || 'Untitled service'
      if (!isAllowedServiceUrl(service.url)) {
        flag(
          serviceFieldKey(service.id, 'url'),
          ids,
          'URL must start with http:// or https://.',
          `Service "${label}": URL must start with http:// or https://.`
        )
      }
      const refresh = service.refreshIntervalSec
      if (!Number.isInteger(refresh) || refresh < 0 || refresh > REFRESH_MAX_SEC) {
        flag(
          serviceFieldKey(service.id, 'refresh'),
          ids,
          `Enter whole seconds from 0 to ${REFRESH_MAX_SEC.toLocaleString()}.`,
          `Service "${label}": auto-refresh must be 0–${REFRESH_MAX_SEC} seconds.`
        )
      }
      if (service.healthUrl.trim() && !isAllowedServiceUrl(service.healthUrl)) {
        flag(
          serviceFieldKey(service.id, 'healthUrl'),
          ids,
          'Health URL must start with http:// or https://.',
          `Service "${label}": health URL must start with http:// or https://.`
        )
      }
    }
  }

  return { fields, messages, invalidIds }
}

/** Keep the current selection if it still exists in `config`, otherwise pick the first service/group. */
export function reconcileSelection(config: ServicesConfig, current: Selection): Selection {
  if (current) {
    const group = config.groups.find((g) => g.id === current.groupId)
    if (group) {
      if (current.kind === 'group') return current
      if (group.services.some((s) => s.id === current.serviceId)) return current
      return { kind: 'group', groupId: group.id }
    }
  }
  return defaultSelection(config)
}

export function defaultSelection(config: ServicesConfig): Selection {
  const group = config.groups[0]
  if (!group) return null
  const service = group.services[0]
  return service ? { kind: 'service', groupId: group.id, serviceId: service.id } : { kind: 'group', groupId: group.id }
}
