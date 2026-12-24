import * as path from 'node:path'
import {
  DEFAULT_WEATHER_CONFIG,
  WEATHER_REFRESH_INTERVAL_MS,
  WeatherConfigSchema,
  type UpdateWeatherConfigInput,
  type WeatherConfig,
  type WeatherLocation,
  type WeatherPublicState
} from '@shared/weatherSchemas'
import { ConfigStore } from '../config/configStore'
import {
  detectLocationByIp,
  fetchOpenMeteoForecast,
  searchOpenMeteoLocations,
  type WeatherEndpoints
} from './weatherClient'

const FAILURE_BACKOFF_MAX_MS = 5 * 60 * 1000

export interface WeatherManagerOptions {
  store: ConfigStore<WeatherConfig>
  shouldBackup?: () => boolean
  isTestMode?: boolean
  fetchFn?: typeof fetch
  endpoints?: WeatherEndpoints
  onStateChanged?: (state: WeatherPublicState) => void
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void
}

function sameCoordinates(a: WeatherLocation | null, b: WeatherLocation | null): boolean {
  if (a === null && b === null) return true
  if (a === null || b === null) return false
  return a.latitude === b.latitude && a.longitude === b.longitude
}

export class WeatherManager {
  private readonly store: ConfigStore<WeatherConfig>
  private readonly shouldBackup: () => boolean
  private readonly isTestMode: boolean
  private readonly fetchFn?: typeof fetch
  private readonly endpoints?: WeatherEndpoints
  private readonly onStateChanged?: (state: WeatherPublicState) => void
  private readonly onLog?: (level: 'info' | 'warn' | 'error', message: string) => void

  private config: WeatherConfig = structuredClone(DEFAULT_WEATHER_CONFIG)
  private refreshing = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private inFlight: Promise<WeatherPublicState> | null = null

  constructor(options: WeatherManagerOptions) {
    this.store = options.store
    this.shouldBackup = options.shouldBackup ?? (() => true)
    this.isTestMode = options.isTestMode ?? false
    this.fetchFn = options.fetchFn
    this.endpoints = options.endpoints
    this.onStateChanged = options.onStateChanged
    this.onLog = options.onLog
  }

  public load(): WeatherPublicState {
    const loaded = this.store.load()
    this.config = loaded.data
    this.scheduleRefresh()
    return this.getPublicState()
  }

  public getConfig(): WeatherConfig {
    return {
      ...structuredClone(this.config),
      lastSnapshot: null,
      lastError: null
    }
  }

  public getPublicState(): WeatherPublicState {
    return {
      ...structuredClone(this.config),
      refreshing: this.refreshing
    }
  }

  public updateConfig(input: UpdateWeatherConfigInput): WeatherPublicState {
    const prevLocation = this.config.location
    const nextLocation = input.location !== undefined ? input.location : prevLocation
    const locationChanged = !sameCoordinates(prevLocation, nextLocation)

    const nextConfig: WeatherConfig = {
      ...this.config,
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      ...(input.location !== undefined ? { location: input.location } : {}),
      ...(input.unitSystem !== undefined ? { unitSystem: input.unitSystem } : {}),
      ...(input.refreshInterval !== undefined ? { refreshInterval: input.refreshInterval } : {}),
      ...(input.showOnDashboard !== undefined ? { showOnDashboard: input.showOnDashboard } : {}),
      ...(input.showInTopBar !== undefined ? { showInTopBar: input.showInTopBar } : {}),
      ...(input.showOnLockScreen !== undefined ? { showOnLockScreen: input.showOnLockScreen } : {})
    }

    if (locationChanged || nextLocation === null) {
      nextConfig.lastSnapshot = null
      nextConfig.lastError = null
    }
    if (input.enabled === false) {
      nextConfig.lastError = null
    }

    this.config = WeatherConfigSchema.parse(nextConfig)
    this.persistConfig()
    this.scheduleRefresh()
    return this.emitState()
  }

  public async refresh(): Promise<WeatherPublicState> {
    if (this.inFlight) {
      return this.inFlight
    }

    const promise = this.doRefresh().finally(() => {
      this.inFlight = null
    })
    this.inFlight = promise
    return promise
  }

  private async doRefresh(): Promise<WeatherPublicState> {
    const requestedLocation = this.config.location
    if (!this.config.enabled || !requestedLocation) {
      return this.getPublicState()
    }

    this.refreshing = true
    this.config.lastError = null
    this.emitState()

    try {
      const snapshot = await fetchOpenMeteoForecast(requestedLocation, {
        fetchFn: this.fetchFn,
        endpoints: this.endpoints
      })

      // Guard against stale response if user changed location while request was in flight
      if (!sameCoordinates(this.config.location, requestedLocation)) {
        return this.getPublicState()
      }

      this.config.lastSnapshot = snapshot
      this.config.lastError = null
      this.persistConfig()
      this.onLog?.('info', `Updated weather for "${requestedLocation.name}"`)
    } catch (error) {
      if (!sameCoordinates(this.config.location, requestedLocation)) {
        return this.getPublicState()
      }
      const message = error instanceof Error ? error.message : 'Failed to fetch weather forecast.'
      this.config.lastError = message
      this.persistConfig()
      this.onLog?.('warn', `Failed to update weather: ${message}`)
    } finally {
      this.refreshing = false
      this.scheduleRefresh()
    }

    return this.emitState()
  }

  public searchLocations(query: string): Promise<WeatherLocation[]> {
    return searchOpenMeteoLocations(query, {
      fetchFn: this.fetchFn,
      endpoints: this.endpoints
    })
  }

  public detectLocation(): Promise<WeatherLocation> {
    return detectLocationByIp({
      fetchFn: this.fetchFn,
      endpoints: this.endpoints
    })
  }

  public replaceConfig(nextConfig: WeatherConfig): WeatherPublicState {
    this.config = WeatherConfigSchema.parse(nextConfig)
    this.persistConfig()
    this.scheduleRefresh()
    return this.emitState()
  }

  public dispose(): void {
    this.clearTimer()
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  private scheduleRefresh(): void {
    this.clearTimer()
    if (this.isTestMode || !this.config.enabled || !this.config.location) {
      return
    }

    const intervalMs = WEATHER_REFRESH_INTERVAL_MS[this.config.refreshInterval]
    if (!intervalMs) {
      return
    }

    let delayMs: number
    if (this.config.lastError) {
      delayMs = Math.min(intervalMs, FAILURE_BACKOFF_MAX_MS)
    } else if (!this.config.lastSnapshot) {
      delayMs = 5_000
    } else {
      const elapsed = Date.now() - Date.parse(this.config.lastSnapshot.fetchedAt)
      if (!Number.isFinite(elapsed) || elapsed >= intervalMs) {
        delayMs = 5_000
      } else {
        delayMs = Math.max(5_000, intervalMs - elapsed)
      }
    }

    this.timer = setTimeout(() => {
      this.timer = null
      void this.refresh()
    }, delayMs)
  }

  private persistConfig(): void {
    this.store.save(this.config, { backup: this.shouldBackup() })
  }

  private emitState(): WeatherPublicState {
    const publicState = this.getPublicState()
    this.onStateChanged?.(publicState)
    return publicState
  }
}

export function createWeatherManager(
  userDataDir: string,
  options: Omit<WeatherManagerOptions, 'store'> = {}
): WeatherManager {
  const store = new ConfigStore<WeatherConfig>({
    filePath: path.join(userDataDir, 'config', 'weather.json'),
    format: 'json',
    schema: WeatherConfigSchema,
    defaults: DEFAULT_WEATHER_CONFIG,
    maxBackups: 10
  })

  return new WeatherManager({
    store,
    ...options
  })
}
