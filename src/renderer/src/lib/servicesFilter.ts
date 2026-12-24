import type { Service, ServiceGroup, ServicesConfig } from '@shared/servicesSchemas'

export interface PinnedServiceItem {
  groupId: string
  groupName: string
  service: Service
}

export const ICON_PRESETS: readonly string[] = [
  'mdi:home-assistant',
  'mdi:sitemap',
  'mdi:docker',
  'mdi:chart-line',
  'mdi:plex',
  'mdi:github',
  'mdi:server',
  'mdi:chip',
  'mdi:speedometer',
  'mdi:router-wireless',
  'mdi:database',
  'mdi:folder',
  'mdi:application',
  'mdi:email-arrow-right-outline',
  'mdi:lightning-bolt',
  'mdi:shield-lock',
  'mdi:home-automation',
  'mdi:apps',
  'mdi:web',
  'mdi:console'
]

export function getPinnedServices(config: ServicesConfig): PinnedServiceItem[] {
  const pinned: PinnedServiceItem[] = []
  for (const group of config.groups) {
    for (const service of group.services) {
      if (service.pinned) {
        pinned.push({
          groupId: group.id,
          groupName: group.name,
          service
        })
      }
    }
  }
  return pinned
}

export function filterServiceGroups(config: ServicesConfig, query: string): ServiceGroup[] {
  const q = query.trim().toLowerCase()
  if (!q) return config.groups

  const result: ServiceGroup[] = []
  for (const group of config.groups) {
    if (group.name.toLowerCase().includes(q)) {
      result.push(group)
      continue
    }

    const matchingServices = group.services.filter(
      (service) =>
        service.name.toLowerCase().includes(q) ||
        service.description.toLowerCase().includes(q) ||
        service.url.toLowerCase().includes(q)
    )

    if (matchingServices.length > 0) {
      result.push({ ...group, services: matchingServices })
    }
  }
  return result
}

export function findServiceById(
  config: ServicesConfig,
  serviceId: string
): { group: ServiceGroup; service: Service } | null {
  for (const group of config.groups) {
    const service = group.services.find((item) => item.id === serviceId)
    if (service) {
      return { group, service }
    }
  }
  return null
}

export function formatServiceHost(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}
