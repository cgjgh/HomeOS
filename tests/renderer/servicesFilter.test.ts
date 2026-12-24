import { describe, expect, it } from 'vitest'
import { DEFAULT_SERVICES_CONFIG } from '@shared/servicesSchemas'
import {
  filterServiceGroups,
  findServiceById,
  formatServiceHost,
  getPinnedServices
} from '@/lib/servicesFilter'

describe('servicesFilter', () => {
  it('extracts pinned services across all groups', () => {
    const pinned = getPinnedServices(DEFAULT_SERVICES_CONFIG)
    expect(pinned.map((p) => p.service.name)).toEqual(['Home Assistant', 'Node-RED', 'Plex'])
  })

  it('returns all groups when query is blank', () => {
    expect(filterServiceGroups(DEFAULT_SERVICES_CONFIG, '   ')).toEqual(DEFAULT_SERVICES_CONFIG.groups)
  })

  it('returns full group when group name matches', () => {
    const filtered = filterServiceGroups(DEFAULT_SERVICES_CONFIG, 'infra')
    expect(filtered).toHaveLength(1)
    expect(filtered[0].name).toBe('Infrastructure')
    expect(filtered[0].services).toHaveLength(2)
  })

  it('filters by service name, description, and URL', () => {
    expect(filterServiceGroups(DEFAULT_SERVICES_CONFIG, 'node-red')[0].services.map((s) => s.id)).toEqual([
      'node-red'
    ])
    expect(filterServiceGroups(DEFAULT_SERVICES_CONFIG, 'observability')[0].services.map((s) => s.id)).toEqual([
      'grafana'
    ])
    expect(filterServiceGroups(DEFAULT_SERVICES_CONFIG, 'github.com')[0].services.map((s) => s.id)).toEqual([
      'github'
    ])
  })

  it('returns empty array when nothing matches', () => {
    expect(filterServiceGroups(DEFAULT_SERVICES_CONFIG, 'nonexistent-xyz')).toEqual([])
  })

  it('finds service by id and formats host safely', () => {
    const match = findServiceById(DEFAULT_SERVICES_CONFIG, 'plex')
    expect(match?.group.name).toBe('Media & Productivity')
    expect(match?.service.name).toBe('Plex')
    expect(findServiceById(DEFAULT_SERVICES_CONFIG, 'missing')).toBeNull()

    expect(formatServiceHost('http://10.0.10.200:1880/dashboard')).toBe('10.0.10.200:1880')
    expect(formatServiceHost('not-a-url')).toBe('not-a-url')
  })
})
