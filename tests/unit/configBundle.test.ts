import { describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { DEFAULT_SERVICES_CONFIG } from '@shared/servicesSchemas'
import { DEFAULT_WALLPAPER_CONFIG } from '@shared/wallpaperSchemas'
import { DEFAULT_WEATHER_CONFIG } from '@shared/weatherSchemas'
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
      wallpaperConfig: {
        ...DEFAULT_WALLPAPER_CONFIG,
        homescreen: { ...DEFAULT_WALLPAPER_CONFIG.homescreen, mode: 'preset', presetId: 'aurora' }
      },
      wallpaperAssets: [
        {
          fileName: 'local-test.png',
          mimeType: 'image/png',
          dataBase64: 'iVBORw0KGgo='
        }
      ],
      weatherConfig: {
        ...DEFAULT_WEATHER_CONFIG,
        unitSystem: 'imperial',
        location: {
          name: 'Denver',
          region: 'Colorado',
          country: 'United States',
          countryCode: 'US',
          latitude: 39.7392,
          longitude: -104.9903,
          timezone: 'America/Denver'
        }
      },
      exportedAt: '2026-12-24T00:00:00.000Z'
    })

    const parsed = parseConfigBundle(JSON.stringify(bundle))
    expect(parsed.appSettings.theme).toBe('light')
    expect(parsed.appSettings.startupServiceId).toBe('plex')
    expect(parsed.servicesConfig.groups).toHaveLength(3)
    expect(parsed.trustedHosts).toHaveLength(1)
    expect(parsed.trustedHosts[0].host).toBe('10.0.60.120')
    expect(parsed.wallpaperConfig?.homescreen.presetId).toBe('aurora')
    expect(parsed.wallpaperAssets).toHaveLength(1)
    expect(parsed.wallpaperAssets?.[0].fileName).toBe('local-test.png')
    expect(parsed.weatherConfig?.unitSystem).toBe('imperial')
    expect(parsed.weatherConfig?.location?.name).toBe('Denver')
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
