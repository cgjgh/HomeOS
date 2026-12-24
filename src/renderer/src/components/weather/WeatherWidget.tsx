import { Icon } from '@iconify/react'
import {
  formatDayLabel,
  formatPrecipitation,
  formatTemperature,
  formatTemperatureShort,
  formatWeatherLocationLabel,
  formatWindDirection,
  formatWindSpeed,
  getWeatherCodeInfo
} from '@shared/weatherSchemas'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/stores/useAppStore'
import { useWeatherStore } from '@/stores/useWeatherStore'
import { WeatherIcon } from './WeatherIcon'

export function WeatherWidget(): React.JSX.Element | null {
  const requestProtectedDialog = useAppStore((s) => s.requestProtectedDialog)
  const enabled = useWeatherStore((s) => s.enabled)
  const showOnDashboard = useWeatherStore((s) => s.showOnDashboard)
  const location = useWeatherStore((s) => s.location)
  const unitSystem = useWeatherStore((s) => s.unitSystem)
  const lastSnapshot = useWeatherStore((s) => s.lastSnapshot)
  const lastError = useWeatherStore((s) => s.lastError)
  const refreshing = useWeatherStore((s) => s.refreshing)
  const refresh = useWeatherStore((s) => s.refresh)
  const updateConfig = useWeatherStore((s) => s.updateConfig)

  if (!enabled || !showOnDashboard) {
    return null
  }

  if (!location) {
    return (
      <section
        data-testid="weather-widget"
        data-weather-state="unconfigured"
        aria-label="Weather"
        className="wallpaper-glass flex flex-wrap items-center justify-between gap-4 rounded-2xl border px-4 py-3.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)'
        }}
      >
        <div className="flex items-center gap-3">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Icon icon="lucide:cloud-sun" className="h-6 w-6" />
          </div>
          <div>
            <div className="text-sm font-semibold">Weather</div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Add your location to show live conditions and a 5-day forecast (powered by Open-Meteo).
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => requestProtectedDialog('weather-settings')}
          className="touch-target flex cursor-pointer items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)'
          }}
        >
          <Icon icon="lucide:map-pin" className="h-4 w-4" style={{ color: 'var(--accent)' }} />
          Set Up Weather
        </button>
      </section>
    )
  }

  const locationLabel = formatWeatherLocationLabel(location)

  if (!lastSnapshot && refreshing) {
    return (
      <section
        data-testid="weather-widget"
        data-weather-state="loading"
        aria-label="Weather"
        className="wallpaper-glass flex items-center justify-between gap-4 rounded-2xl border px-4 py-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)'
        }}
      >
        <div className="flex items-center gap-3">
          <Icon icon="lucide:refresh-cw" className="h-5 w-5 animate-spin" style={{ color: 'var(--accent)' }} />
          <div>
            <div className="text-sm font-semibold">{locationLabel}</div>
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Loading weather forecast...
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-label="Weather settings"
          onClick={() => requestProtectedDialog('weather-settings')}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
        >
          <Icon icon="lucide:settings-2" className="h-4 w-4" />
        </button>
      </section>
    )
  }

  if (!lastSnapshot) {
    return (
      <section
        data-testid="weather-widget"
        data-weather-state="error"
        aria-label="Weather"
        className="wallpaper-glass flex flex-wrap items-center justify-between gap-4 rounded-2xl border px-4 py-3.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)'
        }}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <Icon icon="lucide:cloud-off" className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold">{locationLabel}</div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {lastError ?? 'No weather forecast cached yet.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refresh()}
            className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
          >
            <Icon icon="lucide:refresh-cw" className="h-3.5 w-3.5" />
            Retry
          </button>
          <button
            type="button"
            aria-label="Weather settings"
            onClick={() => requestProtectedDialog('weather-settings')}
            className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
          >
            <Icon icon="lucide:settings-2" className="h-3.5 w-3.5" />
            Settings
          </button>
        </div>
      </section>
    )
  }

  const { current, daily } = lastSnapshot
  const codeInfo = getWeatherCodeInfo(current.weatherCode, current.isDay)
  const today = daily[0]
  const nextUnit = unitSystem === 'metric' ? 'imperial' : 'metric'
  const precipDetail =
    today?.precipitationProbabilityMax !== null && today?.precipitationProbabilityMax !== undefined
      ? `${Math.round(today.precipitationProbabilityMax)}%`
      : formatPrecipitation(current.precipitationMm, unitSystem)

  return (
    <section
      data-testid="weather-widget"
      data-weather-state="ready"
      aria-label="Weather"
      className="wallpaper-glass flex flex-col gap-3 rounded-2xl border p-4 lg:flex-row lg:items-center lg:justify-between"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)'
      }}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-4">
        <div className="flex items-center gap-3">
          <div
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
            style={{ backgroundColor: 'var(--bg-elevated)' }}
          >
            <WeatherIcon code={current.weatherCode} isDay={current.isDay} className="h-7 w-7" />
          </div>
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span
                data-testid="weather-widget-temp"
                className="text-2xl leading-none font-bold tracking-tight tabular-nums"
              >
                {formatTemperature(current.temperatureC, unitSystem)}
              </span>
              <span className="truncate text-sm font-medium">{codeInfo.label}</span>
            </div>
            <div
              className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span className="flex items-center gap-1 truncate font-medium">
                <Icon icon="lucide:map-pin" className="h-3 w-3 shrink-0" style={{ color: 'var(--accent)' }} />
                {locationLabel}
              </span>
              <span>· Feels {formatTemperatureShort(current.apparentTemperatureC, unitSystem)}</span>
              {today && (
                <span>
                  · H {formatTemperatureShort(today.tempMaxC, unitSystem)} / L{' '}
                  {formatTemperatureShort(today.tempMinC, unitSystem)}
                </span>
              )}
            </div>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs tabular-nums"
          style={{ color: 'var(--text-secondary)' }}
        >
          <span className="inline-flex items-center gap-1" title="Humidity">
            <Icon icon="lucide:droplets" className="h-3.5 w-3.5 text-sky-400" />
            {Math.round(current.humidityPercent)}%
          </span>
          <span className="inline-flex items-center gap-1" title="Wind">
            <Icon icon="lucide:wind" className="h-3.5 w-3.5 text-teal-400" />
            {formatWindSpeed(current.windSpeedKmh, unitSystem)} {formatWindDirection(current.windDirectionDeg)}
          </span>
          <span className="inline-flex items-center gap-1" title="Precipitation">
            <Icon icon="lucide:umbrella" className="h-3.5 w-3.5 text-blue-400" />
            {precipDetail}
          </span>
          {current.uvIndex !== null ? (
            <span className="inline-flex items-center gap-1" title="UV Index">
              <Icon icon="lucide:sun" className="h-3.5 w-3.5 text-amber-400" />
              UV {Math.round(current.uvIndex)}
            </span>
          ) : current.pressureHpa !== null ? (
            <span className="inline-flex items-center gap-1" title="Surface Pressure">
              <Icon icon="lucide:gauge" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              {Math.round(current.pressureHpa)} hPa
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 lg:justify-end">
        {daily.length > 0 && (
          <div
            data-testid="weather-widget-forecast"
            className="flex items-center gap-1.5 overflow-x-auto"
          >
            {daily.slice(0, 5).map((day, index) => (
              <div
                key={day.date}
                className="flex min-w-[54px] flex-col items-center gap-0.5 rounded-xl border px-2 py-1.5 text-center"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  {formatDayLabel(day.date, index)}
                </span>
                <WeatherIcon code={day.weatherCode} className="h-4 w-4" />
                {day.precipitationProbabilityMax !== null && day.precipitationProbabilityMax > 0 ? (
                  <span className="text-[9px] font-medium text-blue-400 tabular-nums">
                    {Math.round(day.precipitationProbabilityMax)}%
                  </span>
                ) : (
                  <span className="h-[13px]" aria-hidden="true" />
                )}
                <span className="text-[11px] font-semibold tabular-nums">
                  {formatTemperatureShort(day.tempMaxC, unitSystem)}
                  <span className="ml-0.5 font-normal" style={{ color: 'var(--text-muted)' }}>
                    {formatTemperatureShort(day.tempMinC, unitSystem)}
                  </span>
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-1">
          {lastError && (
            <span
              data-testid="weather-cached-badge"
              title={`Showing cached forecast (${lastError})`}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/12 px-2 py-1 text-[10px] font-medium text-amber-300"
            >
              <Icon icon="lucide:triangle-alert" className="h-3 w-3 shrink-0" />
              Cached
            </span>
          )}
          <button
            type="button"
            onClick={() => void updateConfig({ unitSystem: nextUnit })}
            aria-label={`Switch weather units to ${nextUnit === 'imperial' ? 'Fahrenheit' : 'Celsius'}`}
            title="Toggle °C / °F"
            className="flex h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg border px-2 text-xs font-semibold hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
          >
            {unitSystem === 'metric' ? '°C' : '°F'}
          </button>
          <button
            type="button"
            aria-label="Refresh weather"
            onClick={() => void refresh()}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
          >
            <Icon
              icon="lucide:refresh-cw"
              className={cn('h-4 w-4', refreshing && 'animate-spin')}
            />
          </button>
          <button
            type="button"
            aria-label="Weather settings"
            onClick={() => requestProtectedDialog('weather-settings')}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
          >
            <Icon icon="lucide:settings-2" className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  )
}
