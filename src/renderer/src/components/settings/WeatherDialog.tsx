import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Switch from '@radix-ui/react-switch'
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
  type WeatherRefreshInterval,
  type WeatherUnitSystem
} from '@shared/weatherSchemas'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/stores/useAppStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { useWeatherStore } from '@/stores/useWeatherStore'
import { WeatherIcon } from '@/components/weather/WeatherIcon'
import { VirtualKeyboard } from '@/components/keyboard/VirtualKeyboard'

type DialogTab = 'forecast' | 'settings'

const REFRESH_OPTIONS: Array<{ value: WeatherRefreshInterval; label: string }> = [
  { value: 'manual', label: 'Manual only' },
  { value: '15m', label: 'Every 15 minutes' },
  { value: '30m', label: 'Every 30 minutes' },
  { value: '1h', label: 'Every hour' },
  { value: '3h', label: 'Every 3 hours' }
]

const UNIT_OPTIONS: Array<{ value: WeatherUnitSystem; label: string }> = [
  { value: 'metric', label: 'Metric (°C, km/h)' },
  { value: 'imperial', label: 'Imperial (°F, mph)' }
]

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

export function WeatherDialog(): React.JSX.Element {
  const activeDialog = useAppStore((s) => s.activeDialog)
  const closeDialog = useAppStore((s) => s.closeDialog)
  const kbVisible = useKeyboardStore((s) => s.visible)

  const enabled = useWeatherStore((s) => s.enabled)
  const location = useWeatherStore((s) => s.location)
  const unitSystem = useWeatherStore((s) => s.unitSystem)
  const refreshInterval = useWeatherStore((s) => s.refreshInterval)
  const showOnDashboard = useWeatherStore((s) => s.showOnDashboard)
  const showInTopBar = useWeatherStore((s) => s.showInTopBar)
  const showOnLockScreen = useWeatherStore((s) => s.showOnLockScreen)
  const lastSnapshot = useWeatherStore((s) => s.lastSnapshot)
  const lastError = useWeatherStore((s) => s.lastError)
  const refreshing = useWeatherStore((s) => s.refreshing)
  const searching = useWeatherStore((s) => s.searching)
  const detecting = useWeatherStore((s) => s.detecting)
  const searchResults = useWeatherStore((s) => s.searchResults)
  const storeError = useWeatherStore((s) => s.error)

  const updateConfig = useWeatherStore((s) => s.updateConfig)
  const refresh = useWeatherStore((s) => s.refresh)
  const searchLocations = useWeatherStore((s) => s.searchLocations)
  const clearSearchResults = useWeatherStore((s) => s.clearSearchResults)
  const detectLocation = useWeatherStore((s) => s.detectLocation)
  const selectLocation = useWeatherStore((s) => s.selectLocation)
  const clearError = useWeatherStore((s) => s.clearError)

  const [tab, setTab] = useState<DialogTab>('settings')
  const [searchQuery, setSearchQuery] = useState('')
  const [manualName, setManualName] = useState('')
  const [manualLat, setManualLat] = useState('')
  const [manualLon, setManualLon] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const wasOpenRef = useRef(false)

  const open = activeDialog === 'weather-settings'

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const state = useWeatherStore.getState()
      setTab(state.location && state.lastSnapshot ? 'forecast' : 'settings')
      setManualName(state.location?.name ?? '')
      setManualLat(state.location ? String(state.location.latitude) : '')
      setManualLon(state.location ? String(state.location.longitude) : '')
      setSearchQuery('')
      setFormError(null)
      setStatusMessage(null)
      clearSearchResults()
      clearError()
    }
    wasOpenRef.current = open
  }, [open, clearSearchResults, clearError])

  const handleSearch = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setFormError(null)
    setStatusMessage(null)
    const trimmed = searchQuery.trim()
    if (trimmed.length < 2) {
      setFormError('Enter at least 2 characters to search.')
      return
    }
    const results = await searchLocations(trimmed)
    if (results.length === 0 && !useWeatherStore.getState().error) {
      setStatusMessage(`No locations found for "${trimmed}".`)
    }
  }

  const handleSelectResult = async (selected: NonNullable<typeof location>): Promise<void> => {
    setFormError(null)
    setStatusMessage(null)
    setManualName(selected.name)
    setManualLat(String(selected.latitude))
    setManualLon(String(selected.longitude))
    const ok = await selectLocation(selected)
    if (ok) {
      setStatusMessage(`Weather updated for ${formatWeatherLocationLabel(selected)}.`)
      setTab('forecast')
    }
  }

  const handleDetectLocation = async (): Promise<void> => {
    setFormError(null)
    setStatusMessage(null)
    const detected = await detectLocation()
    if (!detected) return
    await handleSelectResult(detected)
  }

  const handleSaveManualCoordinates = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setFormError(null)
    setStatusMessage(null)

    const name = manualName.trim()
    if (!name) {
      setFormError('Enter a location name.')
      return
    }
    const lat = Number(manualLat.trim())
    const lon = Number(manualLon.trim())
    if (!manualLat.trim() || !Number.isFinite(lat) || lat < -90 || lat > 90) {
      setFormError('Latitude must be a number between -90 and 90.')
      return
    }
    if (!manualLon.trim() || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      setFormError('Longitude must be a number between -180 and 180.')
      return
    }

    const ok = await selectLocation({
      name,
      region: null,
      country: null,
      countryCode: null,
      latitude: lat,
      longitude: lon,
      timezone: 'auto'
    })
    if (ok) {
      setStatusMessage(`Saved coordinates for ${name}.`)
      setTab('forecast')
    }
  }

  const displayError = formError ?? storeError ?? lastError
  const current = lastSnapshot?.current
  const today = lastSnapshot?.daily[0]
  const codeInfo = current ? getWeatherCodeInfo(current.weatherCode, current.isDay) : null

  return (
    <Dialog.Root open={open} onOpenChange={(nextOpen) => !nextOpen && closeDialog()}>
      <Dialog.Portal>
        <Dialog.Overlay className="app-no-drag fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
        <Dialog.Content
          data-testid="weather-dialog"
          onPointerDownOutside={(e) => {
            if (e.target instanceof Element && e.target.closest('[data-testid="virtual-keyboard"]')) {
              e.preventDefault()
            }
          }}
          onInteractOutside={(e) => {
            if (e.target instanceof Element && e.target.closest('[data-testid="virtual-keyboard"]')) {
              e.preventDefault()
            }
          }}
          className={cn(
            'app-no-drag fixed left-1/2 z-50 flex w-[min(94vw,680px)] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border shadow-2xl outline-none',
            kbVisible
              ? 'top-3 max-h-[calc(100vh-300px)]'
              : 'top-1/2 max-h-[88vh] -translate-y-1/2'
          )}
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)'
          }}
        >
          <div
            className="flex items-center justify-between border-b px-6 py-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2.5">
              <Icon icon="lucide:cloud-sun" className="h-5 w-5" style={{ color: 'var(--accent)' }} />
              <Dialog.Title className="text-lg font-semibold">Weather</Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close weather"
                className="touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
              >
                <Icon icon="lucide:x" className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>

          <div
            className="flex items-center gap-2 border-b px-6 py-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'forecast'}
              onClick={() => setTab('forecast')}
              className={cn(
                'touch-target flex cursor-pointer items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors',
                tab === 'forecast'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'hover:bg-[var(--bg-hover)]'
              )}
              style={tab !== 'forecast' ? { borderColor: 'var(--border-subtle)' } : undefined}
            >
              <Icon icon="lucide:calendar" className="h-4 w-4" />
              Forecast
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'settings'}
              onClick={() => setTab('settings')}
              className={cn(
                'touch-target flex cursor-pointer items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors',
                tab === 'settings'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'hover:bg-[var(--bg-hover)]'
              )}
              style={tab !== 'settings' ? { borderColor: 'var(--border-subtle)' } : undefined}
            >
              <Icon icon="lucide:sliders-horizontal" className="h-4 w-4" />
              Settings
            </button>
          </div>

          <div className="flex flex-col gap-5 overflow-y-auto p-6">
            {displayError && (
              <div
                role="alert"
                data-testid="weather-error"
                className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/12 px-4 py-3 text-xs text-amber-200"
              >
                <Icon icon="lucide:triangle-alert" className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>{displayError}</span>
              </div>
            )}

            {statusMessage && !formError && (
              <div
                data-testid="weather-status"
                className="rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-4 py-2.5 text-xs font-medium text-emerald-300"
              >
                {statusMessage}
              </div>
            )}

            {tab === 'forecast' ? (
              !location ? (
                <div
                  className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-8 text-center"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
                >
                  <Icon icon="lucide:map-pin" className="h-8 w-8" style={{ color: 'var(--accent)' }} />
                  <div>
                    <div className="text-sm font-semibold">No location configured</div>
                    <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                      Search for a city, detect your approximate location, or enter coordinates in Settings.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('settings')}
                    className="touch-target cursor-pointer rounded-xl px-4 text-sm font-medium text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    Configure Location
                  </button>
                </div>
              ) : !lastSnapshot || !current || !codeInfo ? (
                <div
                  className="flex flex-col items-center gap-3 rounded-2xl border p-8 text-center"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
                >
                  <Icon
                    icon={refreshing ? 'lucide:refresh-cw' : 'lucide:cloud-off'}
                    className={cn('h-8 w-8', refreshing && 'animate-spin')}
                    style={{ color: 'var(--accent)' }}
                  />
                  <div className="text-sm font-semibold">
                    {refreshing ? 'Fetching forecast...' : 'No forecast loaded yet'}
                  </div>
                  <button
                    type="button"
                    disabled={refreshing}
                    onClick={() => void refresh()}
                    className="touch-target cursor-pointer rounded-xl px-4 text-sm font-medium text-white disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    Refresh Forecast
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-5">
                  <div
                    className="flex flex-col gap-4 rounded-2xl border p-5"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <WeatherIcon code={current.weatherCode} isDay={current.isDay} className="h-14 w-14" />
                        <div>
                          <div className="flex items-baseline gap-2.5">
                            <span
                              data-testid="weather-dialog-temp"
                              className="text-4xl font-bold tracking-tight tabular-nums"
                            >
                              {formatTemperature(current.temperatureC, unitSystem)}
                            </span>
                            <span className="text-base font-medium">{codeInfo.label}</span>
                          </div>
                          <div className="mt-1 text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                            {formatWeatherLocationLabel(location)}
                          </div>
                          <div className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                            Feels like {formatTemperature(current.apparentTemperatureC, unitSystem)} ·{' '}
                            {formatLastUpdated(lastSnapshot.fetchedAt)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={refreshing}
                        onClick={() => void refresh()}
                        className="touch-target flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold hover:bg-[var(--bg-hover)] disabled:opacity-50"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <Icon icon="lucide:refresh-cw" className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
                        Refresh
                      </button>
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

                  {lastSnapshot.hourly.length > 0 && (
                    <section className="flex flex-col gap-2.5">
                      <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                        Hourly Forecast
                      </h3>
                      <div
                        data-testid="weather-hourly-list"
                        className="flex gap-2 overflow-x-auto pb-1"
                      >
                        {lastSnapshot.hourly.slice(0, 12).map((hour, index) => (
                          <div
                            key={hour.time}
                            className="flex min-w-[68px] shrink-0 flex-col items-center gap-1 rounded-xl border px-2.5 py-2.5 text-center"
                            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                          >
                            <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                              {index === 0 ? 'Now' : formatLocalTimeLabel(hour.time)}
                            </span>
                            <WeatherIcon code={hour.weatherCode} isDay={hour.isDay} className="h-5 w-5" />
                            <span className="text-sm font-semibold tabular-nums">
                              {formatTemperatureShort(hour.temperatureC, unitSystem)}
                            </span>
                            <span className="text-[10px] text-blue-400 tabular-nums">
                              {hour.precipitationProbability !== null && hour.precipitationProbability > 0
                                ? `${Math.round(hour.precipitationProbability)}%`
                                : '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {lastSnapshot.daily.length > 0 && (
                    <section className="flex flex-col gap-2.5">
                      <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                        6-Day Forecast
                      </h3>
                      <div
                        data-testid="weather-daily-list"
                        className="flex flex-col divide-y rounded-2xl border"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: 'var(--border-subtle)'
                        }}
                      >
                        {lastSnapshot.daily.slice(0, 6).map((day, index) => {
                          const dayInfo = getWeatherCodeInfo(day.weatherCode, true)
                          return (
                            <div
                              key={day.date}
                              className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            >
                              <div className="w-16 shrink-0 font-medium">{formatDayLabel(day.date, index)}</div>
                              <div className="flex min-w-0 flex-1 items-center gap-2">
                                <WeatherIcon code={day.weatherCode} className="h-5 w-5 shrink-0" />
                                <span className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                                  {dayInfo.label}
                                </span>
                              </div>
                              <div className="w-10 text-right text-xs font-medium text-blue-400 tabular-nums">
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
                          )
                        })}
                      </div>
                    </section>
                  )}

                  <div className="text-right text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Weather data by Open-Meteo
                  </div>
                </div>
              )
            ) : (
              <div className="flex flex-col gap-6">
                <WeatherSwitchRow
                  id="weather-enabled"
                  label="Enable Weather"
                  description="Fetch and display live weather forecasts across HomeOS."
                  checked={enabled}
                  onCheckedChange={(checked) => void updateConfig({ enabled: checked })}
                />

                <section className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                      Location
                    </h3>
                    <button
                      type="button"
                      data-testid="weather-detect-btn"
                      disabled={detecting}
                      onClick={() => void handleDetectLocation()}
                      className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold hover:bg-[var(--bg-hover)] disabled:opacity-50"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
                    >
                      <Icon
                        icon={detecting ? 'lucide:refresh-cw' : 'lucide:locate-fixed'}
                        className={cn('h-3.5 w-3.5', detecting && 'animate-spin')}
                        style={{ color: 'var(--accent)' }}
                      />
                      {detecting ? 'Detecting...' : 'Detect Location'}
                    </button>
                  </div>

                  {location && (
                    <div
                      className="flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm"
                      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Icon icon="lucide:map-pin" className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                        <span className="truncate font-medium">{formatWeatherLocationLabel(location)}</span>
                      </div>
                      <span className="shrink-0 text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {location.latitude.toFixed(2)}, {location.longitude.toFixed(2)}
                      </span>
                    </div>
                  )}

                  <form onSubmit={(e) => void handleSearch(e)} className="flex items-center gap-2">
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search city or town (e.g. Denver, Tokyo)"
                      aria-label="Search city or location"
                      className="h-11 min-w-0 flex-1 rounded-xl border px-3.5 text-sm outline-none focus:border-[var(--accent)]"
                      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                    />
                    <button
                      type="submit"
                      disabled={searching}
                      className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl px-4 text-sm font-medium text-white disabled:opacity-50"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <Icon icon={searching ? 'lucide:refresh-cw' : 'lucide:search'} className={cn('h-4 w-4', searching && 'animate-spin')} />
                      Search
                    </button>
                  </form>

                  {searchResults.length > 0 && (
                    <ul
                      data-testid="weather-search-results"
                      className="flex max-h-48 flex-col divide-y overflow-y-auto rounded-xl border"
                      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                    >
                      {searchResults.map((result, idx) => (
                        <li key={`${result.latitude}-${result.longitude}-${idx}`} style={{ borderColor: 'var(--border-subtle)' }}>
                          <button
                            type="button"
                            onClick={() => void handleSelectResult(result)}
                            className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-[var(--bg-hover)]"
                          >
                            <span className="truncate font-medium">{formatWeatherLocationLabel(result)}</span>
                            <span className="shrink-0 text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                              {result.latitude.toFixed(2)}, {result.longitude.toFixed(2)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <form
                    onSubmit={(e) => void handleSaveManualCoordinates(e)}
                    className="flex flex-col gap-2.5 rounded-xl border p-4"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Manual Coordinates
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <input
                        type="text"
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                        placeholder="Location Name"
                        aria-label="Location Name"
                        className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        value={manualLat}
                        onChange={(e) => setManualLat(e.target.value)}
                        placeholder="Latitude"
                        aria-label="Latitude"
                        className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        value={manualLon}
                        onChange={(e) => setManualLon(e.target.value)}
                        placeholder="Longitude"
                        aria-label="Longitude"
                        className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl border px-4 text-xs font-semibold hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <Icon icon="lucide:save" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                        Save Coordinates
                      </button>
                    </div>
                  </form>
                </section>

                <section className="flex flex-col gap-3">
                  <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                    Preferences
                  </h3>

                  <div className="grid grid-cols-2 gap-2">
                    {UNIT_OPTIONS.map((option) => {
                      const active = unitSystem === option.value
                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => void updateConfig({ unitSystem: option.value })}
                          className={cn(
                            'touch-target flex cursor-pointer items-center justify-center rounded-xl border px-3 text-sm font-medium transition-colors',
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'hover:bg-[var(--bg-hover)]'
                          )}
                          style={!active ? { borderColor: 'var(--border-subtle)' } : undefined}
                        >
                          {option.label}
                        </button>
                      )
                    })}
                  </div>

                  <div
                    className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div>
                      <label htmlFor="weather-refresh-interval" className="block text-sm font-medium">
                        Auto-Refresh Interval
                      </label>
                      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        Background update cadence while running online.
                      </p>
                    </div>
                    <select
                      id="weather-refresh-interval"
                      value={refreshInterval}
                      onChange={(e) =>
                        void updateConfig({ refreshInterval: e.target.value as WeatherRefreshInterval })
                      }
                      className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                    >
                      {REFRESH_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <WeatherSwitchRow
                    id="weather-show-dashboard"
                    label="Show on Dashboard"
                    description="Display the weather card and 5-day forecast on the dashboard."
                    checked={showOnDashboard}
                    onCheckedChange={(checked) => void updateConfig({ showOnDashboard: checked })}
                  />

                  <WeatherSwitchRow
                    id="weather-show-topbar"
                    label="Show in Top Bar"
                    description="Display a compact temperature chip beside system telemetry."
                    checked={showInTopBar}
                    onCheckedChange={(checked) => void updateConfig({ showInTopBar: checked })}
                  />

                  <WeatherSwitchRow
                    id="weather-show-lockscreen"
                    label="Show on Lock Screen"
                    description="Display current conditions beneath the clock when locked."
                    checked={showOnLockScreen}
                    onCheckedChange={(checked) => void updateConfig({ showOnLockScreen: checked })}
                  />
                </section>
              </div>
            )}
          </div>
        </Dialog.Content>
        <VirtualKeyboard floating />
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface MetricCardProps {
  icon: string
  label: string
  value: string
}

function MetricCard({ icon, label, value }: MetricCardProps): React.JSX.Element {
  return (
    <div
      className="flex flex-col gap-0.5 rounded-xl border px-3 py-2.5"
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
        <Icon icon={icon} className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
        {label}
      </div>
      <div className="truncate text-sm font-semibold tabular-nums">{value}</div>
    </div>
  )
}

interface WeatherSwitchRowProps {
  id: string
  label: string
  description: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}

function WeatherSwitchRow({
  id,
  label,
  description,
  checked,
  onCheckedChange
}: WeatherSwitchRowProps): React.JSX.Element {
  return (
    <div
      className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3"
      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
    >
      <div>
        <label htmlFor={id} className="block cursor-pointer text-sm font-medium">
          {label}
        </label>
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {description}
        </p>
      </div>
      <Switch.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        className="relative h-7 w-12 shrink-0 cursor-pointer rounded-full border transition-colors data-[state=checked]:border-[var(--accent)] data-[state=checked]:bg-[var(--accent)]"
        style={{
          backgroundColor: checked ? undefined : 'var(--bg-surface)',
          borderColor: checked ? undefined : 'var(--border-subtle)'
        }}
      >
        <Switch.Thumb className="block h-5 w-5 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-6" />
      </Switch.Root>
    </div>
  )
}
