import { describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { DEFAULT_SERVICES_CONFIG } from '@shared/servicesSchemas'
import { createConfigBundle, parseConfigBundle } from '@main/config/configBundle'
import { serializeServicesYaml } from '@main/services/servicesValidator'

describe('configBundle', () => {
  it('round-trips a valid config backup bundle', () => {
    const bundle = createConfigBundle({
      appSettings: { ...DEFAULT_APP_SETTINGS, theme: 'light', startupServiceId: 'plex' },
      servicesYaml: serializeServicesYaml(DEFAULT_SERVICES_CONFIG),
      trustedHosts: [
        {
          host: '10.0.60.120',
          fingerprint: 'sha256/abc',
          addedAt: '2026-12-24T00:00:00.000Z',
          label: 'PLC'
        }
      ],
      exportedAt: '2026-12-24T00:00:00.000Z'
    })

    const parsed = parseConfigBundle(JSON.stringify(bundle))
    expect(parsed.appSettings.theme).toBe('light')
    expect(parsed.appSettings.startupServiceId).toBe('plex')
    expect(parsed.servicesConfig.groups).toHaveLength(3)
    expect(parsed.trustedHosts).toHaveLength(1)
    expect(parsed.trustedHosts[0].host).toBe('10.0.60.120')
  })

  it('rejects malformed JSON, unsupported versions, and invalid services YAML', () => {
    expect(() => parseConfigBundle('{nope')).toThrow(/not valid json/i)

    expect(() =>
      parseConfigBundle(
        JSON.stringify({
          version: 99,
          exportedAt: '2026-12-24T00:00:00.000Z',
          appSettings: DEFAULT_APP_SETTINGS,
          servicesYaml: 'groups: []',
          trustedHosts: []
        })
      )
    ).toThrow(/invalid backup bundle/i)

    expect(() =>
      parseConfigBundle(
        JSON.stringify({
          version: 1,
          exportedAt: '2026-12-24T00:00:00.000Z',
          appSettings: DEFAULT_APP_SETTINGS,
          servicesYaml: 'groups: [broken',
          trustedHosts: []
        })
      )
    ).toThrow(/invalid services yaml/i)
  })
})
