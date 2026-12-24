import { useEffect, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import {
  formatTemperature,
  formatWeatherLocationLabel,
  type WeatherLocation,
  type WeatherRefreshInterval,
  type WeatherUnitSystem
} from '@shared/weatherSchemas'
import { useAppStore } from '@/stores/useAppStore'
import { useWeatherStore } from '@/stores/useWeatherStore'
import {
  Button,
  Field,
  SegmentedControl,
  SettingLinkRow,
  SettingRow,
  SettingSwitchRow,
  SettingsDialogShell,
  SettingsSection,
  StatusBanner,
  TabPanel,
  Tabs,
  fieldA11y,
  type StatusMessage,
  type TabDef
} from './SettingsUI'
import { WeatherForecastPanel } from './WeatherForecastPanel'

/*
 * Save model: instant-apply. Every preference (units, refresh, placement) is persisted
 * as soon as it changes; a location is applied when a search result is tapped, when
 * "Detect Location" succeeds, or when "Save Coordinates" is pressed.
 */

type DialogTab = 'forecast' | 'settings'

const TABS: TabDef<DialogTab>[] = [
  { id: 'forecast', label: 'Forecast', icon: 'lucide:calendar' },
  { id: 'settings', label: 'Settings', icon: 'lucide:sliders-horizontal' }
]

const TAB_PREFIX = 'weather'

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

type ManualErrors = Partial<Record<'name' | 'lat' | 'lon', string>>

function validateManual(name: string, lat: string, lon: string): ManualErrors {
  const errors: ManualErrors = {}
  if (!name.trim()) errors.name = 'Enter a location name.'
  const latNum = Number(lat.trim())
  if (!lat.trim() || !Number.isFinite(latNum) || latNum < -90 || latNum > 90) {
    errors.lat = 'Latitude must be a number between -90 and 90.'
  }
  const lonNum = Number(lon.trim())
  if (!lon.trim() || !Number.isFinite(lonNum) || lonNum < -180 || lonNum > 180) {
    errors.lon = 'Longitude must be a number between -180 and 180.'
  }
  return errors
}

const MANUAL_FIELD_IDS: Record<keyof ManualErrors, string> = {
  name: 'weather-manual-name',
  lat: 'weather-manual-lat',
  lon: 'weather-manual-lon'
}

const SEARCH_DEBOUNCE_MS = 250
const SEARCH_RESULTS_ID = 'weather-search-results'
const searchOptionId = (index: number): string => `weather-search-option-${index}`

export function WeatherDialog(): React.JSX.Element {
  const open = useAppStore((s) => s.activeDialog === 'weather-settings')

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
  const [searchError, setSearchError] = useState<string | null>(null)
  const [activeResultIndex, setActiveResultIndex] = useState(-1)
  const [lastCompletedQuery, setLastCompletedQuery] = useState<string | null>(null)
  const [manualName, setManualName] = useState('')
  const [manualLat, setManualLat] = useState('')
  const [manualLon, setManualLon] = useState('')
  const [manualErrors, setManualErrors] = useState<ManualErrors>({})
  const [savingManual, setSavingManual] = useState(false)
  const [status, setStatus] = useState<StatusMessage>(null)
  const wasOpenRef = useRef(false)
  const debounceTimerRef = useRef<number | null>(null)
  const lastSearchedQueryRef = useRef('')
  const latestTrimmedQueryRef = useRef('')

  const clearDebounceTimer = (): void => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
  }

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const state = useWeatherStore.getState()
      clearDebounceTimer()
      lastSearchedQueryRef.current = ''
      latestTrimmedQueryRef.current = ''
      setTab(state.location && state.lastSnapshot ? 'forecast' : 'settings')
      setManualName(state.location?.name ?? '')
      setManualLat(state.location ? String(state.location.latitude) : '')
      setManualLon(state.location ? String(state.location.longitude) : '')
      setManualErrors({})
      setSearchQuery('')
      setSearchError(null)
      setActiveResultIndex(-1)
      setLastCompletedQuery(null)
      setStatus(null)
      clearSearchResults()
      clearError()
    }
    wasOpenRef.current = open
  }, [open, clearSearchResults, clearError])

  useEffect(() => {
    clearDebounceTimer()
    if (!open || tab !== 'settings') {
      return () => clearDebounceTimer()
    }

    const trimmed = searchQuery.trim()
    latestTrimmedQueryRef.current = trimmed
    if (trimmed.length < 2) {
      lastSearchedQueryRef.current = ''
      setLastCompletedQuery(null)
      setActiveResultIndex(-1)
      clearSearchResults()
      return () => clearDebounceTimer()
    }

    if (trimmed === lastSearchedQueryRef.current) {
      return () => clearDebounceTimer()
    }

    debounceTimerRef.current = window.setTimeout(async () => {
      debounceTimerRef.current = null
      lastSearchedQueryRef.current = trimmed
      setSearchError(null)
      clearError()
      setActiveResultIndex(-1)
      await searchLocations(trimmed)
      if (latestTrimmedQueryRef.current === trimmed && !useWeatherStore.getState().error) {
        setLastCompletedQuery(trimmed)
      }
    }, SEARCH_DEBOUNCE_MS)

    return () => clearDebounceTimer()
  }, [open, tab, searchQuery, searchLocations, clearSearchResults, clearError])

  const resetFeedback = (): void => {
    setStatus(null)
    clearError()
  }

  const handleSearch = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    clearDebounceTimer()
    resetFeedback()
    const trimmed = searchQuery.trim()
    if (trimmed.length < 2) {
      setSearchError('Enter at least 2 characters to search.')
      document.getElementById('weather-search')?.focus()
      return
    }
    setSearchError(null)
    lastSearchedQueryRef.current = trimmed
    latestTrimmedQueryRef.current = trimmed
    setActiveResultIndex(-1)
    const results = await searchLocations(trimmed)
    if (latestTrimmedQueryRef.current === trimmed && !useWeatherStore.getState().error) {
      setLastCompletedQuery(trimmed)
      if (results.length === 0) {
        setStatus({ type: 'info', message: `No locations found for "${trimmed}".` })
      }
    }
  }

  const handleSelectResult = async (selected: WeatherLocation): Promise<void> => {
    clearDebounceTimer()
    resetFeedback()
    setManualErrors({})
    setManualName(selected.name)
    setManualLat(String(selected.latitude))
    setManualLon(String(selected.longitude))
    const ok = await selectLocation(selected)
    if (ok) {
      clearDebounceTimer()
      lastSearchedQueryRef.current = ''
      latestTrimmedQueryRef.current = ''
      clearSearchResults()
      setSearchQuery('')
      setActiveResultIndex(-1)
      setLastCompletedQuery(null)
      setStatus({ type: 'success', message: `Weather updated for ${formatWeatherLocationLabel(selected)}.` })
      setTab('forecast')
    }
  }

  const trimmedSearchQuery = searchQuery.trim()
  const showEmptyState =
    searchResults.length === 0 &&
    !searching &&
    trimmedSearchQuery.length >= 2 &&
    lastCompletedQuery === trimmedSearchQuery &&
    !storeError

  const dismissSuggestions = (): void => {
    clearDebounceTimer()
    clearSearchResults()
    setActiveResultIndex(-1)
    setLastCompletedQuery(null)
  }

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown') {
      if (searchResults.length === 0) return
      e.preventDefault()
      setActiveResultIndex((prev) => {
        const next = (prev + 1) % searchResults.length
        document.getElementById(searchOptionId(next))?.scrollIntoView?.({ block: 'nearest' })
        return next
      })
      return
    }

    if (e.key === 'ArrowUp') {
      if (searchResults.length === 0) return
      e.preventDefault()
      setActiveResultIndex((prev) => {
        const next = prev <= 0 ? searchResults.length - 1 : prev - 1
        document.getElementById(searchOptionId(next))?.scrollIntoView?.({ block: 'nearest' })
        return next
      })
      return
    }

    if (e.key === 'Enter') {
      if (activeResultIndex >= 0 && activeResultIndex < searchResults.length) {
        e.preventDefault()
        void handleSelectResult(searchResults[activeResultIndex])
      }
    }
  }

  const handleDetectLocation = async (): Promise<void> => {
    resetFeedback()
    const detected = await detectLocation()
    if (!detected) return
    await handleSelectResult(detected)
  }

  const handleSaveManualCoordinates = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    resetFeedback()
    const errors = validateManual(manualName, manualLat, manualLon)
    setManualErrors(errors)
    const firstInvalid = (Object.keys(MANUAL_FIELD_IDS) as Array<keyof ManualErrors>).find((k) => errors[k])
    if (firstInvalid) {
      document.getElementById(MANUAL_FIELD_IDS[firstInvalid])?.focus()
      return
    }

    const name = manualName.trim()
    setSavingManual(true)
    const ok = await selectLocation({
      name,
      region: null,
      country: null,
      countryCode: null,
      latitude: Number(manualLat.trim()),
      longitude: Number(manualLon.trim()),
      timezone: 'auto'
    })
    setSavingManual(false)
    if (ok) {
      setStatus({ type: 'success', message: `Saved coordinates for ${name}.` })
      setTab('forecast')
    }
  }

  const errorText = storeError ?? lastError
  const errorStatus: StatusMessage = errorText
    ? { type: storeError ? 'error' : 'warning', message: errorText }
    : null

  return (
    <SettingsDialogShell
      dialogId="weather-settings"
      title="Weather"
      description="Live forecast, location and where weather appears"
      icon="lucide:cloud-sun"
      closeLabel="Close weather"
      testId="weather-dialog"
      size="md"
      fixedHeight
      withKeyboard
      scrollBody={false}
      onEscapeKeyDown={(e) => {
        if (tab === 'settings' && (searchResults.length > 0 || showEmptyState)) {
          e.preventDefault()
          dismissSuggestions()
        }
      }}
    >
      <div className="shrink-0 border-b px-5 py-3" style={{ borderColor: 'var(--border-subtle)' }}>
        <Tabs tabs={TABS} value={tab} onChange={setTab} idPrefix={TAB_PREFIX} ariaLabel="Weather sections" />
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-5">
        <StatusBanner status={errorStatus} testId="weather-error" />
        <StatusBanner status={status} testId="weather-status" onDismiss={() => setStatus(null)} />

        {tab === 'forecast' ? (
          <TabPanel idPrefix={TAB_PREFIX} tabId="forecast">
            <WeatherForecastPanel
              location={location}
              snapshot={lastSnapshot}
              unitSystem={unitSystem}
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              onConfigure={() => setTab('settings')}
            />
          </TabPanel>
        ) : (
          <TabPanel idPrefix={TAB_PREFIX} tabId="settings" className="flex flex-col gap-6">
            <SettingSwitchRow
              id="weather-enabled"
              label="Enable Weather"
              description="Fetch and display live weather forecasts across HomeOS."
              checked={enabled}
              onCheckedChange={(checked) => void updateConfig({ enabled: checked })}
            />

            {/* Location */}
            <SettingsSection
              title="Location"
              action={
                <Button
                  data-testid="weather-detect-btn"
                  icon="lucide:locate-fixed"
                  loading={detecting}
                  onClick={() => void handleDetectLocation()}
                >
                  {detecting ? 'Detecting…' : 'Detect Location'}
                </Button>
              }
            >
              {location && (
                <div className="settings-card flex min-h-12 items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <div className="flex min-w-0 items-center gap-2">
                    <Icon
                      icon="lucide:map-pin"
                      className="h-4 w-4 shrink-0"
                      style={{ color: 'var(--accent)' }}
                      aria-hidden
                    />
                    <span className="truncate font-medium">{formatWeatherLocationLabel(location)}</span>
                  </div>
                  <span className="shrink-0 text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {location.latitude.toFixed(2)}, {location.longitude.toFixed(2)}
                  </span>
                </div>
              )}

              <form noValidate onSubmit={(e) => void handleSearch(e)} className="flex items-start gap-2">
                <Field
                  id="weather-search"
                  label="Search city or location"
                  hint="Start typing a city or place name — suggestions appear automatically."
                  error={searchError}
                  className="flex-1"
                >
                  <input
                    type="search"
                    autoComplete="off"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={searchResults.length > 0}
                    aria-controls={SEARCH_RESULTS_ID}
                    aria-activedescendant={
                      activeResultIndex >= 0 && activeResultIndex < searchResults.length
                        ? searchOptionId(activeResultIndex)
                        : undefined
                    }
                    {...fieldA11y('weather-search', { error: searchError, hint: true })}
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value)
                      if (searchError) setSearchError(null)
                      if (status?.type === 'info') setStatus(null)
                      setActiveResultIndex(-1)
                    }}
                    onKeyDown={handleSearchKeyDown}
                    placeholder="e.g. Denver, Tokyo"
                    className="settings-field"
                  />
                </Field>
                <Button type="submit" variant="primary" icon="lucide:search" loading={searching} className="mt-[22px]">
                  Search
                </Button>
              </form>

              {searchResults.length > 0 ? (
                <ul
                  id={SEARCH_RESULTS_ID}
                  data-testid="weather-search-results"
                  role="listbox"
                  aria-label="Search results"
                  className="settings-card flex max-h-64 flex-col divide-y divide-[var(--border-subtle)] overflow-y-auto"
                >
                  {searchResults.map((result, idx) => {
                    const isActive = idx === activeResultIndex
                    return (
                      <li
                        key={`${result.latitude}-${result.longitude}-${idx}`}
                        id={searchOptionId(idx)}
                        role="option"
                        aria-selected={isActive}
                        data-active={isActive ? 'true' : undefined}
                      >
                        <button
                          type="button"
                          onMouseEnter={() => setActiveResultIndex(idx)}
                          onClick={() => void handleSelectResult(result)}
                          style={isActive ? { backgroundColor: 'var(--accent-soft)' } : undefined}
                          className="settings-row-button flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 px-4 py-2 text-left text-sm"
                        >
                          <span className="truncate font-medium">{formatWeatherLocationLabel(result)}</span>
                          <span className="shrink-0 text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                            {result.latitude.toFixed(2)}, {result.longitude.toFixed(2)}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                trimmedSearchQuery.length >= 2 &&
                (searching ? (
                  <div
                    data-testid="weather-search-loading"
                    className="settings-card flex min-h-12 items-center gap-2 px-4 py-2.5 text-sm"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Icon icon="lucide:loader-circle" className="h-4 w-4 animate-spin shrink-0" aria-hidden />
                    <span>Searching locations…</span>
                  </div>
                ) : (
                  showEmptyState && (
                    <div
                      data-testid="weather-search-empty"
                      className="settings-card flex min-h-12 items-center px-4 py-2.5 text-sm"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      No locations found for &quot;{trimmedSearchQuery}&quot;.
                    </div>
                  )
                ))
              )}

              <form
                noValidate
                onSubmit={(e) => void handleSaveManualCoordinates(e)}
                className="settings-card flex flex-col gap-3 p-4"
              >
                <div>
                  <div className="text-sm font-medium">Manual coordinates</div>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Use exact latitude and longitude when search can&apos;t find your place.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field id={MANUAL_FIELD_IDS.name} label="Location Name" error={manualErrors.name}>
                    <input
                      type="text"
                      {...fieldA11y(MANUAL_FIELD_IDS.name, { error: manualErrors.name })}
                      value={manualName}
                      onChange={(e) => {
                        setManualName(e.target.value)
                        setManualErrors((prev) => ({ ...prev, name: undefined }))
                      }}
                      placeholder="Home"
                      className="settings-field"
                    />
                  </Field>
                  <Field id={MANUAL_FIELD_IDS.lat} label="Latitude" error={manualErrors.lat}>
                    <input
                      type="text"
                      inputMode="decimal"
                      {...fieldA11y(MANUAL_FIELD_IDS.lat, { error: manualErrors.lat })}
                      value={manualLat}
                      onChange={(e) => {
                        setManualLat(e.target.value)
                        setManualErrors((prev) => ({ ...prev, lat: undefined }))
                      }}
                      placeholder="39.74"
                      className="settings-field"
                    />
                  </Field>
                  <Field id={MANUAL_FIELD_IDS.lon} label="Longitude" error={manualErrors.lon}>
                    <input
                      type="text"
                      inputMode="decimal"
                      {...fieldA11y(MANUAL_FIELD_IDS.lon, { error: manualErrors.lon })}
                      value={manualLon}
                      onChange={(e) => {
                        setManualLon(e.target.value)
                        setManualErrors((prev) => ({ ...prev, lon: undefined }))
                      }}
                      placeholder="-104.98"
                      className="settings-field"
                    />
                  </Field>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" icon="lucide:save" loading={savingManual}>
                    Save Coordinates
                  </Button>
                </div>
              </form>
            </SettingsSection>

            {/* Units & refresh */}
            <SettingsSection title="Units & Refresh">
              <SegmentedControl
                options={UNIT_OPTIONS}
                value={unitSystem}
                onChange={(value) => void updateConfig({ unitSystem: value })}
                ariaLabel="Units"
              />
              <SettingRow
                label="Auto-refresh interval"
                description="How often the forecast updates in the background while online."
                htmlFor="weather-refresh-interval"
                stacked
              >
                <select
                  id="weather-refresh-interval"
                  value={refreshInterval}
                  onChange={(e) => void updateConfig({ refreshInterval: e.target.value as WeatherRefreshInterval })}
                  className="settings-field"
                >
                  {REFRESH_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </SettingRow>
            </SettingsSection>

            {/* Display placement */}
            <SettingsSection title="Show Weather On">
              <SettingSwitchRow
                id="weather-show-topbar"
                label="Show in Top Bar"
                description="A compact temperature chip beside system telemetry."
                checked={showInTopBar}
                onCheckedChange={(checked) => void updateConfig({ showInTopBar: checked })}
              />
              <SettingSwitchRow
                id="weather-show-dashboard"
                label="Show on Dashboard"
                description="The current conditions card and short-range forecast on the dashboard."
                checked={showOnDashboard}
                onCheckedChange={(checked) => void updateConfig({ showOnDashboard: checked })}
              />
              <SettingSwitchRow
                id="weather-show-lockscreen"
                label="Show on Lock Screen"
                description="Current conditions beneath the clock when locked."
                checked={showOnLockScreen}
                onCheckedChange={(checked) => void updateConfig({ showOnLockScreen: checked })}
              />
            </SettingsSection>

            {/* Forecast preview */}
            {location && lastSnapshot && (
              <SettingsSection title="Preview">
                <SettingLinkRow
                  icon="lucide:calendar"
                  label="View Forecast"
                  description={formatWeatherLocationLabel(location)}
                  value={formatTemperature(lastSnapshot.current.temperatureC, unitSystem)}
                  onClick={() => setTab('forecast')}
                />
              </SettingsSection>
            )}
          </TabPanel>
        )}
      </div>
    </SettingsDialogShell>
  )
}
