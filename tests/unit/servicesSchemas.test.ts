import { describe, expect, it } from 'vitest'
import {
  computeServicesStats,
  DEFAULT_SERVICES_CONFIG,
  isAllowedServiceUrl,
  normalizeIconName,
  ServicesConfigSchema,
  slugifyId
} from '@shared/servicesSchemas'

describe('servicesSchemas', () => {
  it('normalizes legacy and bare icon names to Iconify format', () => {
    expect(normalizeIconName('')).toBe('mdi:application')
    expect(normalizeIconName('mdi-home-assistant')).toBe('mdi:home-assistant')
    expect(normalizeIconName('lucide:globe')).toBe('lucide:globe')
    expect(normalizeIconName('server')).toBe('mdi:server')
  })

  it('slugifies IDs safely', () => {
    expect(slugifyId('Home & Automation')).toBe('home-automation')
    expect(slugifyId('Weidmüller PLC!')).toBe('weidm-ller-plc')
    expect(slugifyId('   ')).toBe('item')
  })

  it('allows only http and https URLs', () => {
    expect(isAllowedServiceUrl('http://10.0.10.200:1880')).toBe(true)
    expect(isAllowedServiceUrl('https://demo.home-assistant.io/lovelace')).toBe(true)
    expect(isAllowedServiceUrl('javascript:alert(1)')).toBe(false)
    expect(isAllowedServiceUrl('file:///etc/passwd')).toBe(false)
    expect(isAllowedServiceUrl('data:text/html,hi')).toBe(false)
    expect(isAllowedServiceUrl('ftp://example.com')).toBe(false)
    expect(isAllowedServiceUrl('not-a-url')).toBe(false)
  })

  it('auto-generates unique slug IDs when omitted and normalizes icons', () => {
    const parsed = ServicesConfigSchema.parse({
      groups: [
        {
          name: 'PLC Lab',
          icon: 'mdi-chip',
          services: [
            { name: 'Node-RED', url: 'http://10.0.10.200:1880', icon: 'mdi-sitemap', pinned: true },
            { name: 'Portainer', url: 'http://10.0.10.200:9000' }
          ]
        },
        {
          name: 'PLC Lab 2',
          services: [
            { name: 'Node-RED', url: 'http://10.0.60.178:1880' }
          ]
        }
      ]
    })

    expect(parsed.groups[0].id).toBe('plc-lab')
    expect(parsed.groups[0].icon).toBe('mdi:chip')
    expect(parsed.groups[0].services[0].id).toBe('plc-lab-node-red')
    expect(parsed.groups[0].services[0].icon).toBe('mdi:sitemap')
    expect(parsed.groups[0].services[1].icon).toBe('mdi:application')
    expect(parsed.groups[0].services[1].pinned).toBe(false)
    // Same service name allowed across different groups
    expect(parsed.groups[1].services[0].id).toBe('plc-lab-2-node-red')
  })

  it('rejects duplicate group names (case-insensitive)', () => {
    const res = ServicesConfigSchema.safeParse({
      groups: [
        { name: 'Media', services: [] },
        { name: 'media', services: [] }
      ]
    })
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.error.issues[0].message).toContain('Duplicate group name')
    }
  })

  it('rejects duplicate service names within the same group', () => {
    const res = ServicesConfigSchema.safeParse({
      groups: [
        {
          name: 'Ops',
          services: [
            { name: 'Grafana', url: 'https://grafana.example.com' },
            { name: 'grafana', url: 'https://grafana2.example.com' }
          ]
        }
      ]
    })
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.error.issues[0].message).toContain('Duplicate service name')
    }
  })

  it('rejects unsafe service URLs', () => {
    const res = ServicesConfigSchema.safeParse({
      groups: [
        {
          name: 'Unsafe',
          services: [{ name: 'Bad', url: 'javascript:alert(1)' }]
        }
      ]
    })
    expect(res.success).toBe(false)
  })

  it('validates DEFAULT_SERVICES_CONFIG and computes accurate stats', () => {
    const stats = computeServicesStats(DEFAULT_SERVICES_CONFIG)
    expect(stats).toEqual({
      totalGroups: 3,
      totalServices: 6,
      pinnedServices: 3
    })
  })

  it('defaults, rounds, and bounds per-service zoomFactor', () => {
    const parsed = ServicesConfigSchema.parse({
      groups: [
        {
          name: 'HMI',
          services: [
            { name: 'DefaultZoom', url: 'http://10.0.10.1' },
            { name: 'RoundedZoom', url: 'http://10.0.10.2', zoomFactor: 1.256 }
          ]
        }
      ]
    })
    expect(parsed.groups[0].services[0].zoomFactor).toBe(1)
    expect(parsed.groups[0].services[1].zoomFactor).toBe(1.26)

    expect(
      ServicesConfigSchema.safeParse({
        groups: [{ name: 'Bad', services: [{ name: 'Low', url: 'http://10.0.10.1', zoomFactor: 0.4 }] }]
      }).success
    ).toBe(false)
    expect(
      ServicesConfigSchema.safeParse({
        groups: [{ name: 'Bad', services: [{ name: 'High', url: 'http://10.0.10.1', zoomFactor: 2.5 }] }]
      }).success
    ).toBe(false)
  })

  it('defaults restrictToOrigin, healthCheck, and validates optional healthUrl', () => {
    const parsed = ServicesConfigSchema.parse({
      groups: [
        {
          name: 'Ops',
          services: [
            { name: 'Default', url: 'http://10.0.10.1' },
            {
              name: 'Custom',
              url: 'http://10.0.10.2',
              restrictToOrigin: true,
              healthCheck: false,
              healthUrl: 'http://10.0.10.2/api/health'
            }
          ]
        }
      ]
    })

    expect(parsed.groups[0].services[0].restrictToOrigin).toBe(false)
    expect(parsed.groups[0].services[0].healthCheck).toBe(true)
    expect(parsed.groups[0].services[0].healthUrl).toBe('')
    expect(parsed.groups[0].services[1].restrictToOrigin).toBe(true)
    expect(parsed.groups[0].services[1].healthCheck).toBe(false)
    expect(parsed.groups[0].services[1].healthUrl).toBe('http://10.0.10.2/api/health')

    expect(
      ServicesConfigSchema.safeParse({
        groups: [
          {
            name: 'Bad',
            services: [{ name: 'BadHealth', url: 'http://10.0.10.1', healthUrl: 'ftp://bad' }]
          }
        ]
      }).success
    ).toBe(false)
  })
})
