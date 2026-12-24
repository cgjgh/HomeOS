import {
  WeatherLocationSchema,
  WeatherSnapshotSchema,
  type WeatherDailyItem,
  type WeatherHourlyItem,
  type WeatherLocation,
  type WeatherSnapshot
} from '@shared/weatherSchemas'

export interface WeatherEndpoints {
  forecastBaseUrl: string
  geocodingBaseUrl: string
  geoIpUrls: string[]
}

export const DEFAULT_WEATHER_ENDPOINTS: WeatherEndpoints = {
  forecastBaseUrl: 'https://api.open-meteo.com',
  geocodingBaseUrl: 'https://geocoding-api.open-meteo.com',
  geoIpUrls: ['https://get.geojs.io/v1/ip/geo.json', 'https://ipwho.is/']
}

export function createEndpointsFromBaseUrl(baseUrl: string): WeatherEndpoints {
  const normalized = baseUrl.trim().replace(/\/+$/, '')
  return {
    forecastBaseUrl: normalized,
    geocodingBaseUrl: normalized,
    geoIpUrls: [`${normalized}/ip-geo`]
  }
}

export interface WeatherRequestOptions {
  fetchFn?: typeof fetch
  timeoutMs?: number
  endpoints?: WeatherEndpoints
}

const DEFAULT_TIMEOUT_MS = 12_000
const MAX_JSON_BYTES = 1 * 1024 * 1024
const USER_AGENT = 'HomeOS-Kiosk/1.0'

async function readResponseBytesWithLimit(response: Response, maxBytes: number): Promise<Buffer> {
  const declaredLength = response.headers.get('content-length')
  if (declaredLength) {
    const parsedLength = Number(declaredLength)
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      throw new Error('Weather response exceeded maximum allowed size.')
    }
  }

  if (!response.body) {
    const arrayBuf = await response.arrayBuffer()
    if (arrayBuf.byteLength > maxBytes) {
      throw new Error('Weather response exceeded maximum allowed size.')
    }
    return Buffer.from(arrayBuf)
  }

  const reader = response.body.getReader()
  const chunks: Buffer[] = []
  let total = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined)
        throw new Error('Weather response exceeded maximum allowed size.')
      }
      chunks.push(Buffer.from(value))
    }
  } finally {
    reader.releaseLock()
  }

  return Buffer.concat(chunks, total)
}

async function fetchJsonWithLimit(
  url: string,
  fetchFn: typeof fetch,
  timeoutMs: number
): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  let response: Response
  try {
    response = await fetchFn(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json'
      }
    })
  } catch (error) {
    clearTimeout(timer)
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Weather request timed out.')
    }
    throw error
  }

  try {
    if (!response.ok) {
      throw new Error(`Weather service returned HTTP ${response.status}.`)
    }
    const bytes = await readResponseBytesWithLimit(response, MAX_JSON_BYTES)
    try {
      return JSON.parse(bytes.toString('utf8'))
    } catch {
      throw new Error('Weather service did not return valid JSON.')
    }
  } finally {
    clearTimeout(timer)
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function asOptionalString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function arrayItem(arr: unknown, index: number): unknown {
  return Array.isArray(arr) ? arr[index] : undefined
}

export async function fetchOpenMeteoForecast(
  location: WeatherLocation,
  options: WeatherRequestOptions = {}
): Promise<WeatherSnapshot> {
  const fetchFn = options.fetchFn ?? fetch
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const endpoints = options.endpoints ?? DEFAULT_WEATHER_ENDPOINTS

  const url = new URL('/v1/forecast', endpoints.forecastBaseUrl)
  url.searchParams.set('latitude', String(location.latitude))
  url.searchParams.set('longitude', String(location.longitude))
  url.searchParams.set('timezone', location.timezone || 'auto')
  url.searchParams.set('forecast_days', '6')
  url.searchParams.set(
    'current',
    [
      'temperature_2m',
      'relative_humidity_2m',
      'apparent_temperature',
      'is_day',
      'precipitation',
      'weather_code',
      'surface_pressure',
      'wind_speed_10m',
      'wind_direction_10m'
    ].join(',')
  )
  url.searchParams.set(
    'hourly',
    ['temperature_2m', 'precipitation_probability', 'weather_code', 'is_day', 'uv_index'].join(',')
  )
  url.searchParams.set(
    'daily',
    [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'sunrise',
      'sunset',
      'uv_index_max',
      'precipitation_probability_max'
    ].join(',')
  )

  const payload = asRecord(await fetchJsonWithLimit(url.toString(), fetchFn, timeoutMs))
  const current = payload ? asRecord(payload.current) : null
  if (!payload || !current) {
    throw new Error('Weather forecast response is missing current conditions.')
  }

  const temperatureC = asFiniteNumber(current.temperature_2m)
  if (temperatureC === null) {
    throw new Error('Weather forecast response is missing current temperature.')
  }

  const apparentTemperatureC = asFiniteNumber(current.apparent_temperature) ?? temperatureC
  const humidityPercent = clamp(asFiniteNumber(current.relative_humidity_2m) ?? 0, 0, 100)
  const windSpeedKmh = Math.max(0, asFiniteNumber(current.wind_speed_10m) ?? 0)
  const windDirectionDeg = clamp(asFiniteNumber(current.wind_direction_10m) ?? 0, 0, 360)
  const pressureHpa = asFiniteNumber(current.surface_pressure)
  const precipitationMm = Math.max(0, asFiniteNumber(current.precipitation) ?? 0)
  const weatherCode = Math.trunc(asFiniteNumber(current.weather_code) ?? 0)
  const isDay = asFiniteNumber(current.is_day) !== 0
  const currentTime = asOptionalString(current.time) ?? ''
  const currentHourPrefix = currentTime.slice(0, 13)

  const hourlyBlock = asRecord(payload.hourly)
  const hourlyTimes = Array.isArray(hourlyBlock?.time) ? hourlyBlock.time : []
  let startIndex = 0
  if (currentHourPrefix.length >= 13 && hourlyTimes.length > 0) {
    const foundIndex = hourlyTimes.findIndex(
      (item) => typeof item === 'string' && item.slice(0, 13) >= currentHourPrefix
    )
    startIndex = foundIndex >= 0 ? foundIndex : 0
  }

  const currentUvRaw = asFiniteNumber(arrayItem(hourlyBlock?.uv_index, startIndex))
  const uvIndex = currentUvRaw !== null ? Math.max(0, currentUvRaw) : null

  const hourly: WeatherHourlyItem[] = []
  for (let i = startIndex; i < hourlyTimes.length && hourly.length < 12; i++) {
    const time = asOptionalString(hourlyTimes[i])
    const temp = asFiniteNumber(arrayItem(hourlyBlock?.temperature_2m, i))
    if (!time || temp === null) continue
    const precipProbRaw = asFiniteNumber(arrayItem(hourlyBlock?.precipitation_probability, i))
    const codeRaw = asFiniteNumber(arrayItem(hourlyBlock?.weather_code, i))
    const isDayRaw = asFiniteNumber(arrayItem(hourlyBlock?.is_day, i))
    hourly.push({
      time,
      temperatureC: temp,
      precipitationProbability: precipProbRaw !== null ? clamp(precipProbRaw, 0, 100) : null,
      weatherCode: Math.trunc(codeRaw ?? weatherCode),
      isDay: isDayRaw === null ? true : isDayRaw !== 0
    })
  }

  const dailyBlock = asRecord(payload.daily)
  const dailyDates = Array.isArray(dailyBlock?.time) ? dailyBlock.time : []
  const daily: WeatherDailyItem[] = []
  for (let i = 0; i < dailyDates.length && daily.length < 6; i++) {
    const date = asOptionalString(dailyDates[i])
    const tempMaxC = asFiniteNumber(arrayItem(dailyBlock?.temperature_2m_max, i))
    const tempMinC = asFiniteNumber(arrayItem(dailyBlock?.temperature_2m_min, i))
    if (!date || tempMaxC === null || tempMinC === null) continue
    const codeRaw = asFiniteNumber(arrayItem(dailyBlock?.weather_code, i))
    const precipMaxRaw = asFiniteNumber(arrayItem(dailyBlock?.precipitation_probability_max, i))
    const uvMaxRaw = asFiniteNumber(arrayItem(dailyBlock?.uv_index_max, i))
    daily.push({
      date,
      weatherCode: Math.trunc(codeRaw ?? weatherCode),
      tempMaxC,
      tempMinC,
      precipitationProbabilityMax: precipMaxRaw !== null ? clamp(precipMaxRaw, 0, 100) : null,
      sunrise: asOptionalString(arrayItem(dailyBlock?.sunrise, i)),
      sunset: asOptionalString(arrayItem(dailyBlock?.sunset, i)),
      uvIndexMax: uvMaxRaw !== null ? Math.max(0, uvMaxRaw) : null
    })
  }

  return WeatherSnapshotSchema.parse({
    fetchedAt: new Date().toISOString(),
    timezone: asOptionalString(payload.timezone) ?? location.timezone ?? 'UTC',
    locationName: location.name,
    current: {
      temperatureC,
      apparentTemperatureC,
      humidityPercent,
      windSpeedKmh,
      windDirectionDeg,
      pressureHpa,
      precipitationMm,
      weatherCode,
      isDay,
      uvIndex
    },
    hourly,
    daily
  })
}

export async function searchOpenMeteoLocations(
  query: string,
  options: WeatherRequestOptions = {}
): Promise<WeatherLocation[]> {
  const trimmed = query.trim()
  if (trimmed.length < 2) {
    return []
  }
  const fetchFn = options.fetchFn ?? fetch
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const endpoints = options.endpoints ?? DEFAULT_WEATHER_ENDPOINTS

  const url = new URL('/v1/search', endpoints.geocodingBaseUrl)
  url.searchParams.set('name', trimmed)
  url.searchParams.set('count', '8')
  url.searchParams.set('language', 'en')
  url.searchParams.set('format', 'json')

  const payload = asRecord(await fetchJsonWithLimit(url.toString(), fetchFn, timeoutMs))
  const results = payload && Array.isArray(payload.results) ? payload.results : []

  const locations: WeatherLocation[] = []
  for (const item of results) {
    const rec = asRecord(item)
    if (!rec) continue
    const candidate = {
      name: asOptionalString(rec.name),
      region: asOptionalString(rec.admin1),
      country: asOptionalString(rec.country),
      countryCode: asOptionalString(rec.country_code),
      latitude: asFiniteNumber(rec.latitude),
      longitude: asFiniteNumber(rec.longitude),
      timezone: asOptionalString(rec.timezone) ?? 'auto'
    }
    const parsed = WeatherLocationSchema.safeParse(candidate)
    if (parsed.success) {
      locations.push(parsed.data)
    }
  }
  return locations
}

export async function detectLocationByIp(
  options: WeatherRequestOptions = {}
): Promise<WeatherLocation> {
  const fetchFn = options.fetchFn ?? fetch
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const endpoints = options.endpoints ?? DEFAULT_WEATHER_ENDPOINTS

  const errors: string[] = []
  for (const url of endpoints.geoIpUrls) {
    try {
      const rec = asRecord(await fetchJsonWithLimit(url, fetchFn, timeoutMs))
      if (!rec) {
        throw new Error('Empty geolocation response.')
      }
      if (rec.success === false) {
        throw new Error(asOptionalString(rec.message) ?? 'IP geolocation provider declined request.')
      }

      const timezoneField = rec.timezone
      const timezoneRec = asRecord(timezoneField)
      const timezone =
        asOptionalString(timezoneField) ?? asOptionalString(timezoneRec?.id) ?? 'auto'

      const name =
        asOptionalString(rec.city) ??
        asOptionalString(rec.region) ??
        asOptionalString(rec.country) ??
        'Detected Location'

      const latitude = asFiniteNumber(rec.latitude)
      const longitude = asFiniteNumber(rec.longitude)
      if (latitude === null || longitude === null) {
        throw new Error('Geolocation response did not include coordinates.')
      }

      return WeatherLocationSchema.parse({
        name,
        region: asOptionalString(rec.region),
        country: asOptionalString(rec.country),
        countryCode: asOptionalString(rec.country_code),
        latitude,
        longitude,
        timezone
      })
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error))
    }
  }

  throw new Error(
    `Could not detect location automatically${errors.length > 0 ? `: ${errors[0]}` : '.'}`
  )
}
