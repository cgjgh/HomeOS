import { describe, expect, it } from 'vitest'
import { icons as lucideIcons } from '@iconify-json/lucide'
import {
  DEFAULT_WEATHER_CONFIG,
  SearchWeatherLocationsInputSchema,
  WeatherConfigSchema,
  WeatherLocationSchema,
  celsiusToFahrenheit,
  formatDayLabel,
  formatLocalTimeLabel,
  formatPrecipitation,
  formatTemperature,
  formatTemperatureShort,
  formatWeatherLocationLabel,
  formatWindDirection,
  formatWindSpeed,
  getWeatherCodeInfo
} from '@shared/weatherSchemas'

const ALL_WMO_CODES = [
  0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86,
  95, 96, 99, 999
]

describe('weatherSchemas', () => {
  it('parses safe defaults and validates coordinate bounds', () => {
    expect(DEFAULT_WEATHER_CONFIG.enabled).toBe(true)
    expect(DEFAULT_WEATHER_CONFIG.unitSystem).toBe('metric')
    expect(DEFAULT_WEATHER_CONFIG.refreshInterval).toBe('30m')
    expect(DEFAULT_WEATHER_CONFIG.location).toBeNull()
    expect(WeatherConfigSchema.parse({}).showOnLockScreen).toBe(true)

    expect(
      WeatherLocationSchema.safeParse({
        name: 'Denver',
        latitude: 39.74,
        longitude: -104.99
      }).success
    ).toBe(true)

    expect(
      WeatherLocationSchema.safeParse({
        name: 'Invalid',
        latitude: 95,
        longitude: 0
      }).success
    ).toBe(false)

    expect(
      WeatherLocationSchema.safeParse({
        name: 'Invalid',
        latitude: 0,
        longitude: -190
      }).success
    ).toBe(false)

    expect(SearchWeatherLocationsInputSchema.safeParse({ query: 'a' }).success).toBe(false)
    expect(SearchWeatherLocationsInputSchema.safeParse({ query: 'Denver' }).success).toBe(true)
  })

  it('maps every WMO code (day & night) to bundled offline Lucide icons', () => {
    for (const code of ALL_WMO_CODES) {
      for (const isDay of [true, false]) {
        const info = getWeatherCodeInfo(code, isDay)
        expect(info.label.length).toBeGreaterThan(0)
        expect(info.icon.startsWith('lucide:')).toBe(true)
        const iconName = info.icon.slice('lucide:'.length)
        expect(lucideIcons.icons[iconName], `Missing icon ${info.icon} for code ${code}`).toBeDefined()
      }
    }
    expect(getWeatherCodeInfo(0, true).icon).toBe('lucide:sun')
    expect(getWeatherCodeInfo(0, false).icon).toBe('lucide:moon')
  })

  it('formats metric and imperial values accurately', () => {
    expect(celsiusToFahrenheit(0)).toBe(32)
    expect(celsiusToFahrenheit(20)).toBe(68)
    expect(formatTemperature(0, 'metric')).toBe('0°C')
    expect(formatTemperature(0, 'imperial')).toBe('32°F')
    expect(formatTemperatureShort(10, 'imperial')).toBe('50°')
    expect(formatWindSpeed(100, 'metric')).toBe('100 km/h')
    expect(formatWindSpeed(100, 'imperial')).toBe('62 mph')
    expect(formatPrecipitation(25.4, 'metric')).toBe('25.4 mm')
    expect(formatPrecipitation(25.4, 'imperial')).toBe('1.00 in')
  })

  it('formats compass directions, location labels, local time, and UTC day labels', () => {
    expect(formatWindDirection(0)).toBe('N')
    expect(formatWindDirection(45)).toBe('NE')
    expect(formatWindDirection(180)).toBe('S')
    expect(formatWindDirection(359)).toBe('N')
    expect(formatWindDirection(-90)).toBe('W')

    expect(
      formatWeatherLocationLabel({
        name: 'Denver',
        region: 'Colorado',
        country: 'United States',
        countryCode: 'US'
      })
    ).toBe('Denver, Colorado, US')

    expect(
      formatWeatherLocationLabel({
        name: 'Singapore',
        region: 'Singapore',
        country: 'Singapore',
        countryCode: 'SG'
      })
    ).toBe('Singapore, SG')

    expect(formatLocalTimeLabel('2026-12-24T00:00')).toBe('12 AM')
    expect(formatLocalTimeLabel('2026-12-24T12:00')).toBe('12 PM')
    expect(formatLocalTimeLabel('2026-12-24T14:00')).toBe('2 PM')
    expect(formatLocalTimeLabel('2026-12-24T06:42')).toBe('6:42 AM')

    expect(formatDayLabel('2026-12-24', 0)).toBe('Today')
    expect(formatDayLabel('2026-12-25', 1)).toBe('Fri')
  })
})
