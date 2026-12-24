import { z } from 'zod'

export function normalizeIconName(icon: string): string {
  const trimmed = icon.trim()
  if (!trimmed) return 'mdi:application'
  if (trimmed.startsWith('mdi-')) {
    return `mdi:${trimmed.slice(4)}`
  }
  if (!trimmed.includes(':')) {
    return `mdi:${trimmed}`
  }
  return trimmed
}

export function slugifyId(text: string): string {
  const slug = text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'item'
}

export function isAllowedServiceUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim())
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export const ServiceInputSchema = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1, 'Service name is required'),
  url: z
    .string()
    .trim()
    .refine(isAllowedServiceUrl, 'Must be a valid http:// or https:// URL'),
  icon: z.string().trim().default('mdi:application').transform(normalizeIconName),
  description: z.string().default(''),
  pinned: z.boolean().default(false),
  zoomFactor: z
    .number()
    .finite()
    .min(0.5)
    .max(2.0)
    .default(1)
    .transform((n) => Number(n.toFixed(2))),
  refreshIntervalSec: z.number().int().min(0).max(86_400).default(0),
  restrictToOrigin: z.boolean().default(false),
  healthCheck: z.boolean().default(true),
  healthUrl: z
    .string()
    .trim()
    .default('')
    .refine(
      (value) => value === '' || isAllowedServiceUrl(value),
      'Health URL must be empty or a valid http:// or https:// URL'
    )
})

export const ServiceGroupInputSchema = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1, 'Group name is required'),
  icon: z.string().trim().default('mdi:folder').transform(normalizeIconName),
  services: z.array(ServiceInputSchema).default([])
})

export interface Service {
  id: string
  name: string
  url: string
  icon: string
  description: string
  pinned: boolean
  zoomFactor: number
  refreshIntervalSec: number
  restrictToOrigin: boolean
  healthCheck: boolean
  healthUrl: string
}

export interface ServiceGroup {
  id: string
  name: string
  icon: string
  services: Service[]
}

export interface ServicesConfig {
  groups: ServiceGroup[]
}

type RawServicesConfig = {
  groups: Array<{
    id?: string
    name: string
    icon: string
    services: Array<{
      id?: string
      name: string
      url: string
      icon: string
      description: string
      pinned: boolean
      zoomFactor: number
      refreshIntervalSec: number
      restrictToOrigin: boolean
      healthCheck: boolean
      healthUrl: string
    }>
  }>
}

function allocateUniqueId(preferred: string | undefined, fallbackName: string, used: Set<string>): string {
  const base = preferred ? preferred.trim() : slugifyId(fallbackName)
  if (!used.has(base)) {
    used.add(base)
    return base
  }
  let counter = 2
  while (used.has(`${base}-${counter}`)) {
    counter++
  }
  const unique = `${base}-${counter}`
  used.add(unique)
  return unique
}

export function normalizeServicesConfig(raw: RawServicesConfig): ServicesConfig {
  const usedGroupIds = new Set<string>()
  const usedServiceIds = new Set<string>()

  // Reserve explicit IDs first so auto-generated slugs never collide with explicit ones
  for (const group of raw.groups) {
    if (group.id) usedGroupIds.add(group.id.trim())
    for (const service of group.services) {
      if (service.id) usedServiceIds.add(service.id.trim())
    }
  }

  const assignedGroupIds = new Set<string>()
  const assignedServiceIds = new Set<string>()

  const groups: ServiceGroup[] = raw.groups.map((group) => {
    const groupId = group.id
      ? group.id.trim()
      : allocateUniqueId(undefined, group.name, usedGroupIds)
    assignedGroupIds.add(groupId)

    const services: Service[] = group.services.map((service) => {
      const serviceId = service.id
        ? service.id.trim()
        : allocateUniqueId(undefined, `${group.name}-${service.name}`, usedServiceIds)
      assignedServiceIds.add(serviceId)

      return {
        id: serviceId,
        name: service.name.trim(),
        url: service.url.trim(),
        icon: normalizeIconName(service.icon),
        description: service.description,
        pinned: service.pinned,
        zoomFactor: service.zoomFactor,
        refreshIntervalSec: service.refreshIntervalSec,
        restrictToOrigin: service.restrictToOrigin,
        healthCheck: service.healthCheck,
        healthUrl: service.healthUrl
      }
    })

    return {
      id: groupId,
      name: group.name.trim(),
      icon: normalizeIconName(group.icon),
      services
    }
  })

  return { groups }
}

export const ServicesConfigSchema: z.ZodType<ServicesConfig, z.ZodTypeDef, unknown> = z
  .object({
    groups: z.array(ServiceGroupInputSchema).default([])
  })
  .superRefine((data, ctx) => {
    const groupNames = new Set<string>()
    const groupIds = new Set<string>()
    const serviceIds = new Set<string>()

    data.groups.forEach((group, groupIndex) => {
      const normalizedGroupName = group.name.trim().toLowerCase()
      if (groupNames.has(normalizedGroupName)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['groups', groupIndex, 'name'],
          message: `Duplicate group name "${group.name}"`
        })
      } else {
        groupNames.add(normalizedGroupName)
      }

      if (group.id) {
        const trimmedId = group.id.trim()
        if (groupIds.has(trimmedId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['groups', groupIndex, 'id'],
            message: `Duplicate group id "${trimmedId}"`
          })
        } else {
          groupIds.add(trimmedId)
        }
      }

      const serviceNamesInGroup = new Set<string>()
      group.services.forEach((service, serviceIndex) => {
        const normalizedServiceName = service.name.trim().toLowerCase()
        if (serviceNamesInGroup.has(normalizedServiceName)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['groups', groupIndex, 'services', serviceIndex, 'name'],
            message: `Duplicate service name "${service.name}" in group "${group.name}"`
          })
        } else {
          serviceNamesInGroup.add(normalizedServiceName)
        }

        if (service.id) {
          const trimmedServiceId = service.id.trim()
          if (serviceIds.has(trimmedServiceId)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['groups', groupIndex, 'services', serviceIndex, 'id'],
              message: `Duplicate service id "${trimmedServiceId}"`
            })
          } else {
            serviceIds.add(trimmedServiceId)
          }
        }
      })
    })
  })
  .transform((data) => normalizeServicesConfig(data))

export interface ServicesStats {
  totalGroups: number
  totalServices: number
  pinnedServices: number
}

export interface ServicesValidationIssue {
  path: string
  message: string
}

export interface ServicesValidationResult {
  valid: boolean
  data?: ServicesConfig
  error?: string
  line?: number
  column?: number
  issues?: ServicesValidationIssue[]
  stats?: ServicesStats
}

export interface ServicesLoadResult {
  config: ServicesConfig
  rawYaml: string
  filePath: string
  recovered: boolean
  recoveryMessage?: string
  stats: ServicesStats
}

export interface ServicesSaveResult {
  config: ServicesConfig
  rawYaml: string
  filePath: string
  stats: ServicesStats
}

export const ServicesSaveInputSchema = z.union([
  z.object({ config: ServicesConfigSchema }),
  z.object({ rawYaml: z.string() })
])
export type ServicesSaveInput = { config: ServicesConfig } | { rawYaml: string }

export const ServicesValidateYamlInputSchema = z.object({
  rawYaml: z.string()
})

export const ServicesImportFileInputSchema = z
  .object({
    filePath: z.string().trim().min(1).optional()
  })
  .optional()
export type ServicesImportFileInput = z.infer<typeof ServicesImportFileInputSchema>

export interface ServicesImportFileResult {
  canceled: boolean
  filePath?: string
  rawYaml?: string
  validation?: ServicesValidationResult
}

export type ServiceHealthStatus = 'online' | 'offline' | 'unknown'

export interface ServiceHealthEntry {
  status: ServiceHealthStatus
  latencyMs?: number
  statusCode?: number
  checkedAt: number
}

export type ServiceHealthMap = Record<string, ServiceHealthEntry>

export function computeServicesStats(config: ServicesConfig): ServicesStats {
  const totalGroups = config.groups.length
  let totalServices = 0
  let pinnedServices = 0

  for (const group of config.groups) {
    totalServices += group.services.length
    for (const service of group.services) {
      if (service.pinned) pinnedServices++
    }
  }

  return { totalGroups, totalServices, pinnedServices }
}

export const DEFAULT_SERVICES_CONFIG: ServicesConfig = ServicesConfigSchema.parse({
  groups: [
    {
      id: 'home-automation',
      name: 'Home & Automation',
      icon: 'mdi:home-automation',
      services: [
        {
          id: 'home-assistant',
          name: 'Home Assistant',
          url: 'https://demo.home-assistant.io',
          icon: 'mdi:home-assistant',
          description: 'Smart home control & dashboards',
          pinned: true
        },
        {
          id: 'node-red',
          name: 'Node-RED',
          url: 'https://flows.nodered.org',
          icon: 'mdi:sitemap',
          description: 'Flow-based automation & telemetry',
          pinned: true
        }
      ]
    },
    {
      id: 'infrastructure',
      name: 'Infrastructure',
      icon: 'mdi:server',
      services: [
        {
          id: 'portainer',
          name: 'Portainer',
          url: 'https://www.portainer.io',
          icon: 'mdi:docker',
          description: 'Container management UI',
          pinned: false
        },
        {
          id: 'grafana',
          name: 'Grafana',
          url: 'https://play.grafana.org',
          icon: 'mdi:chart-line',
          description: 'Metrics & observability panels',
          pinned: false
        }
      ]
    },
    {
      id: 'media-productivity',
      name: 'Media & Productivity',
      icon: 'mdi:apps',
      services: [
        {
          id: 'plex',
          name: 'Plex',
          url: 'https://app.plex.tv',
          icon: 'mdi:plex',
          description: 'Media streaming hub',
          pinned: true
        },
        {
          id: 'github',
          name: 'GitHub',
          url: 'https://github.com',
          icon: 'mdi:github',
          description: 'Source repositories & CI',
          pinned: false
        }
      ]
    }
  ]
})
