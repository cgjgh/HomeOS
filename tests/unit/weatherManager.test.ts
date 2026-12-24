import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWeatherManager } from '@main/weather/weatherManager'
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

const TOKYO: WeatherLocation = {
  name: 'Tokyo',
  region: 'Tokyo',
  country: 'Japan',
  countryCode: 'JP',
  latitude: 35.6895,
  longitude: 139.6917,
  timezone: 'Asia/Tokyo'
}

function makeForecastResponse(tempC: number): Response {
  return new Response(
    JSON.stringify({
      timezone: 'UTC',
      current: {
        time: '2026-12-24T10:00',
        temperature_2m: tempC,
        relative_humidity_2m: 50,
        apparent_temperature: tempC - 1,
        is_day: 1,
        precipitation: 0,
        weather_code: 0,
        surface_pressure: 1015,
        wind_speed_10m: 12,
        wind_direction_10m: 180
      },
      hourly: {
        time: ['2026-12-24T10:00'],
        temperature_2m: [tempC],
        precipitation_probability: [0],
        weather_code: [0],
        is_day: [1],
        uv_index: [2]
      },
      daily: {
        time: ['2026-12-24'],
        weather_code: [0],
        temperature_2m_max: [tempC + 3],
        temperature_2m_min: [tempC - 4],
        sunrise: ['2026-12-24T07:00'],
        sunset: ['2026-12-24T17:00'],
        uv_index_max: [3],
        precipitation_probability_max: [10]
      }
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  )
}

const tempDirs: string[] = []
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-weather-unit-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('WeatherManager', () => {
  it('persists config and snapshot, preserves cached snapshot on failure, and clears on location change', async () => {
    const dir = makeTempDir()
    let shouldFail = false
    const mockFetch = vi.fn<typeof fetch>(async () => {
      if (shouldFail) {
        return new Response('boom', { status: 502 })
      }
      return makeForecastResponse(11)
    })

    const manager = createWeatherManager(dir, { isTestMode: true, fetchFn: mockFetch })
    manager.load()
    manager.updateConfig({ location: DENVER, unitSystem: 'imperial' })

    const refreshed = await manager.refresh()
    expect(refreshed.lastError).toBeNull()
    expect(refreshed.lastSnapshot?.current.temperatureC).toBe(11)

    // Reload from disk to confirm persistence
    const reloaded = createWeatherManager(dir, { isTestMode: true, fetchFn: mockFetch })
    const loadedState = reloaded.load()
    expect(loadedState.location?.name).toBe('Denver')
    expect(loadedState.unitSystem).toBe('imperial')
    expect(loadedState.lastSnapshot?.current.temperatureC).toBe(11)

    // Failing refresh preserves offline cached snapshot
    shouldFail = true
    const afterFailure = await reloaded.refresh()
    expect(afterFailure.lastError).toMatch(/HTTP 502/)
    expect(afterFailure.lastSnapshot?.current.temperatureC).toBe(11)

    // Changing location clears stale snapshot and error
    const afterMove = reloaded.updateConfig({ location: TOKYO })
    expect(afterMove.lastSnapshot).toBeNull()
    expect(afterMove.lastError).toBeNull()

    // Exported bundle config omits transient snapshot/error
    const exported = reloaded.getConfig()
    expect(exported.location?.name).toBe('Tokyo')
    expect(exported.lastSnapshot).toBeNull()
    expect(exported.lastError).toBeNull()

    manager.dispose()
    reloaded.dispose()
  })

  it('deduplicates concurrent refreshes and guards against stale location responses', async () => {
    const dir = makeTempDir()
    let resolveFetch!: (res: Response) => void
    const mockFetch = vi.fn<typeof fetch>(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        })
    )

    const manager = createWeatherManager(dir, { isTestMode: true, fetchFn: mockFetch })
    manager.load()
    manager.updateConfig({ location: DENVER })

    const p1 = manager.refresh()
    const p2 = manager.refresh()
    expect(mockFetch).toHaveBeenCalledTimes(1)

    // Change location while request is in flight -> stale snapshot must be ignored
    manager.updateConfig({ location: TOKYO })
    resolveFetch(makeForecastResponse(22))
    await Promise.all([p1, p2])

    expect(manager.getPublicState().location?.name).toBe('Tokyo')
    expect(manager.getPublicState().lastSnapshot).toBeNull()
    manager.dispose()
  })
})
