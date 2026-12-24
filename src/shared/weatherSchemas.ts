import { z } from 'zod'

export const WeatherUnitSystemSchema = z.enum(['metric', 'imperial'])
export type WeatherUnitSystem = z.infer<typeof WeatherUnitSystemSchema>

export const WeatherRefreshIntervalSchema = z.enum(['manual', '15m', '30m', '1h', '3h'])
export type WeatherRefreshInterval = z.infer<typeof WeatherRefreshIntervalSchema>

export const WEATHER_REFRESH_INTERVAL_MS: Record<WeatherRefreshInterval, number | null> = {
  manual: null,
  '15m': 15 * 60 * 1000,
  '30m': 30 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '3h': 3 * 60 * 60 * 1000
}

export const WeatherLocationSchema = z.object({
  name: z.string().trim().min(1).max(120),
  region: z.string().trim().max(120).nullable().default(null),
  country: z.string().trim().max(120).nullable().default(null),
  countryCode: z.string().trim().max(8).nullable().default(null),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  timezone: z.string().trim().min(1).max(80).default('auto')
})
export type WeatherLocation = z.infer<typeof WeatherLocationSchema>

export const WeatherCurrentSchema = z.object({
  temperatureC: z.number().finite(),
  apparentTemperatureC: z.number().finite(),
  humidityPercent: z.number().finite().min(0).max(100),
  windSpeedKmh: z.number().finite().min(0),
  windDirectionDeg: z.number().finite().min(0).max(360),
  pressureHpa: z.number().finite().nullable().default(null),
  precipitationMm: z.number().finite().min(0).default(0),
  weatherCode: z.number().int(),
  isDay: z.boolean(),
  uvIndex: z.number().finite().min(0).nullable().default(null)
})
export type WeatherCurrent = z.infer<typeof WeatherCurrentSchema>

export const WeatherHourlyItemSchema = z.object({
  time: z.string().min(1),
  temperatureC: z.number().finite(),
  precipitationProbability: z.number().finite().min(0).max(100).nullable().default(null),
  weatherCode: z.number().int(),
  isDay: z.boolean().default(true)
})
export type WeatherHourlyItem = z.infer<typeof WeatherHourlyItemSchema>

export const WeatherDailyItemSchema = z.object({
  date: z.string().min(1),
  weatherCode: z.number().int(),
  tempMaxC: z.number().finite(),
  tempMinC: z.number().finite(),
  precipitationProbabilityMax: z.number().finite().min(0).max(100).nullable().default(null),
  sunrise: z.string().nullable().default(null),
  sunset: z.string().nullable().default(null),
  uvIndexMax: z.number().finite().min(0).nullable().default(null)
})
export type WeatherDailyItem = z.infer<typeof WeatherDailyItemSchema>

export const WeatherSnapshotSchema = z.object({
  fetchedAt: z.string().min(1),
  timezone: z.string().min(1).default('UTC'),
  locationName: z.string().min(1),
  current: WeatherCurrentSchema,
  hourly: z.array(WeatherHourlyItemSchema).max(24).default([]),
  daily: z.array(WeatherDailyItemSchema).max(7).default([])
})
export type WeatherSnapshot = z.infer<typeof WeatherSnapshotSchema>

export const WeatherConfigSchema = z.object({
  enabled: z.boolean().default(true),
  location: WeatherLocationSchema.nullable().default(null),
  unitSystem: WeatherUnitSystemSchema.default('metric'),
  refreshInterval: WeatherRefreshIntervalSchema.default('30m'),
  showOnDashboard: z.boolean().default(true),
  showInTopBar: z.boolean().default(true),
  showOnLockScreen: z.boolean().default(true),
  lastSnapshot: WeatherSnapshotSchema.nullable().default(null),
  lastError: z.string().nullable().default(null)
})
export type WeatherConfig = z.infer<typeof WeatherConfigSchema>

export const DEFAULT_WEATHER_CONFIG: WeatherConfig = WeatherConfigSchema.parse({})

export interface WeatherPublicState extends WeatherConfig {
  refreshing: boolean
}

export const UpdateWeatherConfigInputSchema = z
  .object({
    enabled: z.boolean(),
    location: WeatherLocationSchema.nullable(),
    unitSystem: WeatherUnitSystemSchema,
    refreshInterval: WeatherRefreshIntervalSchema,
    showOnDashboard: z.boolean(),
    showInTopBar: z.boolean(),
    showOnLockScreen: z.boolean()
  })
  .partial()
export type UpdateWeatherConfigInput = z.infer<typeof UpdateWeatherConfigInputSchema>

export const SearchWeatherLocationsInputSchema = z.object({
  query: z.string().trim().min(2, 'Enter at least 2 characters to search.').max(100)
})
export type SearchWeatherLocationsInput = z.infer<typeof SearchWeatherLocationsInputSchema>

export type WeatherIconTone = 'sun' | 'night' | 'cloud' | 'rain' | 'snow' | 'storm' | 'fog'

export interface WeatherCodeInfo {
  label: string
  icon: string
  tone: WeatherIconTone
}

export function getWeatherCodeInfo(code: number, isDay = true): WeatherCodeInfo {
  switch (code) {
    case 0:
      return {
        label: 'Clear Sky',
        icon: isDay ? 'lucide:sun' : 'lucide:moon',
        tone: isDay ? 'sun' : 'night'
      }
    case 1:
      return {
        label: 'Mostly Clear',
        icon: isDay ? 'lucide:cloud-sun' : 'lucide:cloud-moon',
        tone: isDay ? 'sun' : 'night'
      }
    case 2:
      return {
        label: 'Partly Cloudy',
        icon: isDay ? 'lucide:cloud-sun' : 'lucide:cloud-moon',
        tone: isDay ? 'cloud' : 'night'
      }
    case 3:
      return { label: 'Overcast', icon: 'lucide:cloudy', tone: 'cloud' }
    case 45:
      return { label: 'Fog', icon: 'lucide:cloud-fog', tone: 'fog' }
    case 48:
      return { label: 'Rime Fog', icon: 'lucide:cloud-fog', tone: 'fog' }
    case 51:
      return { label: 'Light Drizzle', icon: 'lucide:cloud-drizzle', tone: 'rain' }
    case 53:
      return { label: 'Moderate Drizzle', icon: 'lucide:cloud-drizzle', tone: 'rain' }
    case 55:
      return { label: 'Dense Drizzle', icon: 'lucide:cloud-drizzle', tone: 'rain' }
    case 56:
      return { label: 'Freezing Drizzle', icon: 'lucide:cloud-drizzle', tone: 'snow' }
    case 57:
      return { label: 'Dense Freezing Drizzle', icon: 'lucide:cloud-drizzle', tone: 'snow' }
    case 61:
      return { label: 'Light Rain', icon: 'lucide:cloud-rain', tone: 'rain' }
    case 63:
      return { label: 'Moderate Rain', icon: 'lucide:cloud-rain', tone: 'rain' }
    case 65:
      return { label: 'Heavy Rain', icon: 'lucide:cloud-rain-wind', tone: 'rain' }
    case 66:
      return { label: 'Freezing Rain', icon: 'lucide:cloud-snow', tone: 'snow' }
    case 67:
      return { label: 'Heavy Freezing Rain', icon: 'lucide:cloud-snow', tone: 'snow' }
    case 71:
      return { label: 'Light Snow', icon: 'lucide:cloud-snow', tone: 'snow' }
    case 73:
      return { label: 'Moderate Snow', icon: 'lucide:cloud-snow', tone: 'snow' }
    case 75:
      return { label: 'Heavy Snow', icon: 'lucide:snowflake', tone: 'snow' }
    case 77:
      return { label: 'Snow Grains', icon: 'lucide:snowflake', tone: 'snow' }
    case 80:
      return { label: 'Light Rain Showers', icon: 'lucide:cloud-rain', tone: 'rain' }
    case 81:
      return { label: 'Rain Showers', icon: 'lucide:cloud-rain', tone: 'rain' }
    case 82:
      return { label: 'Heavy Rain Showers', icon: 'lucide:cloud-rain-wind', tone: 'rain' }
    case 85:
      return { label: 'Light Snow Showers', icon: 'lucide:cloud-snow', tone: 'snow' }
    case 86:
      return { label: 'Heavy Snow Showers', icon: 'lucide:cloud-snow', tone: 'snow' }
    case 95:
      return { label: 'Thunderstorm', icon: 'lucide:cloud-lightning', tone: 'storm' }
    case 96:
      return { label: 'Thunderstorm with Hail', icon: 'lucide:cloud-lightning', tone: 'storm' }
    case 99:
      return { label: 'Severe Thunderstorm with Hail', icon: 'lucide:cloud-lightning', tone: 'storm' }
    default:
      return { label: 'Unknown', icon: 'lucide:cloud', tone: 'cloud' }
  }
}

export function celsiusToFahrenheit(c: number): number {
  return (c * 9) / 5 + 32
}

export function formatTemperature(tempC: number, unitSystem: WeatherUnitSystem): string {
  const value = unitSystem === 'imperial' ? celsiusToFahrenheit(tempC) : tempC
  const suffix = unitSystem === 'imperial' ? '°F' : '°C'
  return `${Math.round(value)}${suffix}`
}

export function formatTemperatureShort(tempC: number, unitSystem: WeatherUnitSystem): string {
  const value = unitSystem === 'imperial' ? celsiusToFahrenheit(tempC) : tempC
  return `${Math.round(value)}°`
}

export function formatWindSpeed(kmh: number, unitSystem: WeatherUnitSystem): string {
  if (unitSystem === 'imperial') {
    return `${Math.round(kmh * 0.621371)} mph`
  }
  return `${Math.round(kmh)} km/h`
}

const COMPASS_DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const

export function formatWindDirection(deg: number): string {
  if (!Number.isFinite(deg)) return 'N'
  const normalized = ((deg % 360) + 360) % 360
  const index = Math.round(normalized / 45) % 8
  return COMPASS_DIRECTIONS[index]
}

export function formatPrecipitation(mm: number, unitSystem: WeatherUnitSystem): string {
  if (unitSystem === 'imperial') {
    return `${(mm / 25.4).toFixed(2)} in`
  }
  return `${mm.toFixed(1)} mm`
}

export function formatWeatherLocationLabel(
  location: Pick<WeatherLocation, 'name' | 'region' | 'country' | 'countryCode'>
): string {
  const parts: string[] = []
  const seen = new Set<string>()
  for (const raw of [location.name, location.region, location.countryCode ?? location.country]) {
    const trimmed = raw?.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    parts.push(trimmed)
    if (parts.length >= 3) break
  }
  return parts.join(', ')
}

export function formatLocalTimeLabel(isoLocal: string): string {
  const match = /T(\d{1,2}):(\d{2})/.exec(isoLocal)
  if (!match) return isoLocal
  const hour24 = Number(match[1])
  const minute = Number(match[2])
  if (!Number.isFinite(hour24) || !Number.isFinite(minute)) return isoLocal
  const period = hour24 >= 12 ? 'PM' : 'AM'
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12
  if (minute === 0) {
    return `${hour12} ${period}`
  }
  return `${hour12}:${String(minute).padStart(2, '0')} ${period}`
}

export function formatDayLabel(dateStr: string, index: number): string {
  if (index === 0) return 'Today'
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) return dateStr
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (Number.isNaN(date.getTime())) return dateStr
  return date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
}
