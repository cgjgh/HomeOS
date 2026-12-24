import { describe, expect, it, vi } from 'vitest'
import {
  createEndpointsFromBaseUrl,
  detectLocationByIp,
  fetchOpenMeteoForecast,
  searchOpenMeteoLocations
} from '@main/weather/weatherClient'
import type { WeatherLocation } from '@shared/weatherSchemas'

const DENVER: WeatherLocation = {
  name: 'Denver',
  region: 'Colorado',
  country: 'United States',
  countryCode: 'US',
  latitude: 39.7392,
  longitude: -104.9903,
  timezone: 'America/Denver'
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

describe('weatherClient', () => {
  it('fetches and parses Open-Meteo forecast aligned to current hour', async () => {
    const mockFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        timezone: 'America/Denver',
        current: {
          time: '2026-12-24T10:15',
          temperature_2m: 5.4,
          relative_humidity_2m: 42,
          apparent_temperature: 2.8,
          is_day: 1,
          precipitation: 0.2,
          weather_code: 2,
          surface_pressure: 1012.3,
          wind_speed_10m: 18.5,
          wind_direction_10m: 270
        },
        hourly: {
          time: [
            '2026-12-24T08:00',
            '2026-12-24T09:00',
            '2026-12-24T10:00',
            '2026-12-24T11:00',
            '2026-12-24T12:00'
          ],
          temperature_2m: [1, 3, 5, 7, 8],
          precipitation_probability: [0, 5, 10, 20, 15],
          weather_code: [3, 2, 2, 1, 0],
          is_day: [1, 1, 1, 1, 1],
          uv_index: [0, 1, 3.2, 4.1, 4.5]
        },
        daily: {
          time: ['2026-12-24', '2026-12-25'],
          weather_code: [2, 61],
          temperature_2m_max: [9, 6],
          temperature_2m_min: [-2, -1],
          sunrise: ['2026-12-24T07:18', '2026-12-25T07:19'],
          sunset: ['2026-12-24T16:40', '2026-12-25T16:41'],
          uv_index_max: [4.5, 2.0],
          precipitation_probability_max: [20, 80]
        }
      })
    )

    const snapshot = await fetchOpenMeteoForecast(DENVER, { fetchFn: mockFetch })
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(snapshot.locationName).toBe('Denver')
    expect(snapshot.current.temperatureC).toBe(5.4)
    expect(snapshot.current.uvIndex).toBe(3.2)
    expect(snapshot.hourly).toHaveLength(3)
    expect(snapshot.hourly[0].time).toBe('2026-12-24T10:00')
    expect(snapshot.daily).toHaveLength(2)
    expect(snapshot.daily[1].precipitationProbabilityMax).toBe(80)
  })

  it('throws readable errors on HTTP failure or timeout', async () => {
    const httpFail = vi.fn<typeof fetch>(async () => jsonResponse({ error: true }, 503))
    await expect(fetchOpenMeteoForecast(DENVER, { fetchFn: httpFail })).rejects.toThrow(/HTTP 503/)

    const abortFail = vi.fn<typeof fetch>(async () => {
      const err = new Error('Aborted')
      err.name = 'AbortError'
      throw err
    })
    await expect(fetchOpenMeteoForecast(DENVER, { fetchFn: abortFail })).rejects.toThrow(/timed out/i)
  })

  it('searches Open-Meteo geocoding and handles missing results array', async () => {
    const foundFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        results: [
          {
            name: 'Denver',
            admin1: 'Colorado',
            country: 'United States',
            country_code: 'US',
            latitude: 39.7392,
            longitude: -104.9903,
            timezone: 'America/Denver'
          },
          { name: 'BrokenEntry', latitude: 'nope', longitude: 10 }
        ]
      })
    )

    const results = await searchOpenMeteoLocations('Denver', { fetchFn: foundFetch })
    expect(results).toHaveLength(1)
    expect(results[0].name).toBe('Denver')
    expect(results[0].region).toBe('Colorado')

    const emptyFetch = vi.fn<typeof fetch>(async () => jsonResponse({ generationtime_ms: 0.4 }))
    expect(await searchOpenMeteoLocations('zzzzz', { fetchFn: emptyFetch })).toEqual([])
    expect(await searchOpenMeteoLocations('a', { fetchFn: emptyFetch })).toEqual([])
  })

  it('detects location by IP with fallback between geojs and ipwho formats', async () => {
    const fallbackFetch = vi.fn<typeof fetch>(async (url) => {
      if (String(url).includes('geojs')) {
        return jsonResponse({ error: 'down' }, 500)
      }
      return jsonResponse({
        success: true,
        city: 'Chicago',
        region: 'Illinois',
        country: 'United States',
        country_code: 'US',
        latitude: 41.8781,
        longitude: -87.6298,
        timezone: { id: 'America/Chicago' }
      })
    })

    const detected = await detectLocationByIp({ fetchFn: fallbackFetch })
    expect(detected.name).toBe('Chicago')
    expect(detected.timezone).toBe('America/Chicago')

    const primaryFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        city: 'Seattle',
        region: 'Washington',
        country: 'United States',
        country_code: 'US',
        latitude: '47.6062',
        longitude: '-122.3321',
        timezone: 'America/Los_Angeles'
      })
    )
    const primary = await detectLocationByIp({
      fetchFn: primaryFetch,
      endpoints: createEndpointsFromBaseUrl('http://127.0.0.1:12345')
    })
    expect(primary.name).toBe('Seattle')
    expect(primary.latitude).toBe(47.6062)

    const totalFail = vi.fn<typeof fetch>(async () => jsonResponse({ success: false, message: 'blocked' }))
    await expect(detectLocationByIp({ fetchFn: totalFail })).rejects.toThrow(/could not detect location/i)
  })
})
