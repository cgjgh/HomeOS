import { Icon } from '@iconify/react'
import {
  formatDayLabel,
  formatLocalTimeLabel,
  formatPrecipitation,
  formatTemperature,
  formatTemperatureShort,
  formatWeatherLocationLabel,
  formatWindDirection,
  formatWindSpeed,
  getWeatherCodeInfo,
  type WeatherLocation,
  type WeatherSnapshot,
  type WeatherUnitSystem
} from '@shared/weatherSchemas'
import { WeatherIcon } from '@/components/weather/WeatherIcon'
import { Button, SettingsSection } from './SettingsUI'

/** Number of days shown in the dialog's daily forecast list. */
export const WEATHER_DIALOG_DAYS = 6
const WEATHER_DIALOG_HOURS = 12

function formatLastUpdated(iso: string | null): string {
  if (!iso) return 'Never updated'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Never updated'
  return `Updated ${date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  })}`
}

function EmptyState({
  icon,
  spin = false,
  title,
  description,
  children
}: {
  icon: string
  spin?: boolean
  title: string
  description?: string
  children?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="settings-card flex flex-col items-center gap-3 border-dashed p-8 text-center">
      <Icon
        icon={icon}
        className={spin ? 'h-8 w-8 animate-spin' : 'h-8 w-8'}
        style={{ color: 'var(--accent)' }}
        aria-hidden
      />
      <div>
        <div className="text-sm font-semibold">{title}</div>
        {description && (
          <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            {description}
          </p>
        )}
      </div>
      {children}
    </div>
  )
}

function MetricCard({ icon, label, value }: { icon: string; label: string; value: string }): React.JSX.Element {
  return (
    <div
      className="flex flex-col gap-0.5 rounded-xl border px-3 py-2.5"
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
        <Icon icon={icon} className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden />
        {label}
      </div>
      <div className="truncate text-sm font-semibold tabular-nums">{value}</div>
    </div>
  )
}

export interface WeatherForecastPanelProps {
  location: WeatherLocation | null
  snapshot: WeatherSnapshot | null
  unitSystem: WeatherUnitSystem
  refreshing: boolean
  onRefresh: () => void
  onConfigure: () => void
}

/** Read-only forecast view: current conditions, hourly strip and daily list. */
export function WeatherForecastPanel({
  location,
  snapshot,
  unitSystem,
  refreshing,
  onRefresh,
  onConfigure
}: WeatherForecastPanelProps): React.JSX.Element {
  if (!location) {
    return (
      <EmptyState
        icon="lucide:map-pin"
        title="No location configured"
        description="Search for a city, detect your approximate location, or enter coordinates in Settings."
      >
        <Button variant="primary" icon="lucide:settings-2" onClick={onConfigure}>
          Configure Location
        </Button>
      </EmptyState>
    )
  }

  const current = snapshot?.current
  if (!snapshot || !current) {
    return (
      <EmptyState
        icon={refreshing ? 'lucide:refresh-cw' : 'lucide:cloud-off'}
        spin={refreshing}
        title={refreshing ? 'Fetching forecast…' : 'No forecast loaded yet'}
      >
        <Button variant="primary" loading={refreshing} onClick={onRefresh}>
          Refresh Forecast
        </Button>
      </EmptyState>
    )
  }

  const codeInfo = getWeatherCodeInfo(current.weatherCode, current.isDay)
  const today = snapshot.daily[0]
  const hours = snapshot.hourly.slice(0, WEATHER_DIALOG_HOURS)
  const days = snapshot.daily.slice(0, WEATHER_DIALOG_DAYS)

  return (
    <div className="flex flex-col gap-6">
      <div className="settings-card flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <WeatherIcon code={current.weatherCode} isDay={current.isDay} className="h-14 w-14" />
            <div>
              <div className="flex items-baseline gap-2.5">
                <span data-testid="weather-dialog-temp" className="text-4xl font-bold tracking-tight tabular-nums">
                  {formatTemperature(current.temperatureC, unitSystem)}
                </span>
                <span className="text-base font-medium">{codeInfo.label}</span>
              </div>
              <div className="mt-1 text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                {formatWeatherLocationLabel(location)}
              </div>
              <div className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                Feels like {formatTemperature(current.apparentTemperatureC, unitSystem)} ·{' '}
                {formatLastUpdated(snapshot.fetchedAt)}
              </div>
            </div>
          </div>
          <Button icon="lucide:refresh-cw" loading={refreshing} onClick={onRefresh}>
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <MetricCard icon="lucide:droplets" label="Humidity" value={`${Math.round(current.humidityPercent)}%`} />
          <MetricCard
            icon="lucide:wind"
            label="Wind"
            value={`${formatWindSpeed(current.windSpeedKmh, unitSystem)} ${formatWindDirection(current.windDirectionDeg)}`}
          />
          <MetricCard
            icon="lucide:umbrella"
            label="Precipitation"
            value={formatPrecipitation(current.precipitationMm, unitSystem)}
          />
          <MetricCard
            icon="lucide:gauge"
            label="Pressure"
            value={current.pressureHpa !== null ? `${Math.round(current.pressureHpa)} hPa` : '—'}
          />
          <MetricCard
            icon="lucide:sun"
            label="UV Index"
            value={current.uvIndex !== null ? String(Math.round(current.uvIndex)) : '—'}
          />
          <MetricCard
            icon="lucide:sunrise"
            label="Sunrise / Sunset"
            value={
              today?.sunrise && today?.sunset
                ? `${formatLocalTimeLabel(today.sunrise)} / ${formatLocalTimeLabel(today.sunset)}`
                : '—'
            }
          />
        </div>
      </div>

      {hours.length > 0 && (
        <SettingsSection title="Next 12 Hours">
          <div data-testid="weather-hourly-list" className="flex gap-2 overflow-x-auto pb-1">
            {hours.map((hour, index) => (
              <div
                key={hour.time}
                className="settings-card flex min-w-[68px] shrink-0 flex-col items-center gap-1 px-2.5 py-2.5 text-center"
              >
                <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  {index === 0 ? 'Now' : formatLocalTimeLabel(hour.time)}
                </span>
                <WeatherIcon code={hour.weatherCode} isDay={hour.isDay} className="h-5 w-5" />
                <span className="text-sm font-semibold tabular-nums">
                  {formatTemperatureShort(hour.temperatureC, unitSystem)}
                </span>
                <span className="text-[10px] text-blue-500 tabular-nums">
                  {hour.precipitationProbability !== null && hour.precipitationProbability > 0
                    ? `${Math.round(hour.precipitationProbability)}%`
                    : '—'}
                </span>
              </div>
            ))}
          </div>
        </SettingsSection>
      )}

      {days.length > 0 && (
        <SettingsSection title={`${days.length}-Day Forecast`}>
          <div
            data-testid="weather-daily-list"
            className="settings-card flex flex-col divide-y divide-[var(--border-subtle)]"
          >
            {days.map((day, index) => (
              <div key={day.date} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <div className="w-16 shrink-0 font-medium">{formatDayLabel(day.date, index)}</div>
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <WeatherIcon code={day.weatherCode} className="h-5 w-5 shrink-0" />
                  <span className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {getWeatherCodeInfo(day.weatherCode, true).label}
                  </span>
                </div>
                <div className="w-10 text-right text-xs font-medium text-blue-500 tabular-nums">
                  {day.precipitationProbabilityMax !== null && day.precipitationProbabilityMax > 0
                    ? `${Math.round(day.precipitationProbabilityMax)}%`
                    : ''}
                </div>
                <div className="w-20 text-right font-semibold tabular-nums">
                  {formatTemperatureShort(day.tempMaxC, unitSystem)}
                  <span className="ml-1.5 font-normal" style={{ color: 'var(--text-muted)' }}>
                    {formatTemperatureShort(day.tempMinC, unitSystem)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </SettingsSection>
      )}

      <div className="text-right text-[11px]" style={{ color: 'var(--text-muted)' }}>
        Weather data by Open-Meteo
      </div>
    </div>
  )
}
