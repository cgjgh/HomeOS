import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { DEFAULT_WEATHER_CONFIG, type WeatherLocation } from '@shared/weatherSchemas'
import { App } from '@/App'
import { useAppStore } from '@/stores/useAppStore'
import { useLockStore } from '@/stores/useLockStore'
import { useWeatherStore } from '@/stores/useWeatherStore'
import { createMockHomeOsApi } from './mockApi'

describe('WeatherDialog & Shell Integration', () => {
  beforeEach(() => {
    useAppStore.setState({
      appInfo: null,
      settings: { ...DEFAULT_APP_SETTINGS },
      initialized: false,
      loading: false,
      error: null,
      recoveredFromCorruption: false,
      recoveryMessage: null,
      isFullscreen: false,
      requiresRestart: false,
      restartReasons: [],
      searchQuery: '',
      activeDialog: null,
      pendingProtectedDialog: null
    })
    useLockStore.setState({
      isEnabled: false,
      hasPassword: false,
      isLocked: false,
      timeoutMs: 300_000,
      lockOnSuspend: true,
      protectAdminActions: false,
      pinPadMode: false,
      failedAttempts: 0,
      lockoutUntil: null,
      initialized: false,
      loading: false,
      error: null
    })
    useWeatherStore.setState({
      ...DEFAULT_WEATHER_CONFIG,
      refreshing: false,
      initialized: false,
      loading: false,
      searching: false,
      detecting: false,
      searchResults: [],
      error: null
    })
  })

  it('searches city, displays forecast, toggles units & placement, and updates TopBar/LockScreen', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Set Up Weather' }))
    const dialog = await screen.findByTestId('weather-dialog')

    await user.type(within(dialog).getByLabelText('Search city or location'), 'Denver')
    await user.click(within(dialog).getByRole('button', { name: 'Search' }))

    const results = await within(dialog).findByTestId('weather-search-results')
    await user.click(within(results).getByRole('button', { name: /Denver, Colorado, US/i }))

    expect(await within(dialog).findByTestId('weather-dialog-temp')).toHaveTextContent('10°C')
    expect(within(dialog).getByTestId('weather-hourly-list').children).toHaveLength(12)
    expect(within(dialog).getByTestId('weather-daily-list').children).toHaveLength(6)
    expect(screen.getByTestId('topbar-weather-chip')).toHaveTextContent('10°C')

    await user.click(within(dialog).getByRole('tab', { name: 'Settings' }))
    await user.click(within(dialog).getByRole('button', { name: /Imperial/i }))

    await waitFor(() => {
      expect(screen.getByTestId('topbar-weather-chip')).toHaveTextContent('50°F')
    })

    // Toggle Top Bar visibility off
    await user.click(within(dialog).getByLabelText('Show in Top Bar'))
    await waitFor(() => {
      expect(screen.queryByTestId('topbar-weather-chip')).not.toBeInTheDocument()
    })

    // Close dialog, lock screen, and verify weather pill appears on Lock Screen
    await user.click(within(dialog).getByRole('button', { name: 'Close weather' }))
    await api.updateLockSettings({ isEnabled: true, newPassword: '1234' })
    act(() => {
      useLockStore.setState({ isEnabled: true, hasPassword: true, isLocked: true })
    })

    const lockWeather = await screen.findByTestId('lock-screen-weather')
    expect(lockWeather).toHaveTextContent('50°F')
    expect(lockWeather).toHaveTextContent('Denver, Colorado, US')
  })

  it('supports IP location detection and validates manual coordinates', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Set Up Weather' }))
    const dialog = await screen.findByTestId('weather-dialog')

    // Invalid manual latitude shows validation error
    await user.type(within(dialog).getByLabelText('Location Name'), 'Test Site')
    await user.type(within(dialog).getByLabelText('Latitude'), '999')
    await user.type(within(dialog).getByLabelText('Longitude'), '-100')
    await user.click(within(dialog).getByRole('button', { name: 'Save Coordinates' }))
    expect(within(dialog).getByLabelText('Latitude')).toHaveAttribute('aria-invalid', 'true')
    expect(await within(dialog).findByText(/between -90 and 90/i)).toBeInTheDocument()

    // Detect location automatically
    await user.click(within(dialog).getByTestId('weather-detect-btn'))
    await waitFor(() => {
      expect(api.detectWeatherLocation).toHaveBeenCalledTimes(1)
      expect(within(dialog).getByTestId('weather-dialog-temp')).toHaveTextContent('10°C')
    })
  })

  it('autofills location suggestions after debounced typing without clicking Search', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Set Up Weather' }))
    const dialog = await screen.findByTestId('weather-dialog')
    const input = within(dialog).getByLabelText('Search city or location')

    // Single character should not trigger search
    await user.type(input, 'D')
    await new Promise((resolve) => setTimeout(resolve, 350))
    expect(api.searchWeatherLocations).not.toHaveBeenCalled()

    // Continuing to type triggers debounced search automatically
    await user.type(input, 'enver')
    const results = await within(dialog).findByTestId('weather-search-results')
    expect(api.searchWeatherLocations).toHaveBeenCalledWith('Denver')

    await user.click(within(results).getByRole('button', { name: /Denver, Colorado, US/i }))
    expect(await within(dialog).findByTestId('weather-dialog-temp')).toHaveTextContent('10°C')
  })

  it('supports keyboard navigation, Escape dismissal without closing dialog, and Enter selection', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Set Up Weather' }))
    const dialog = await screen.findByTestId('weather-dialog')
    const input = within(dialog).getByLabelText('Search city or location')

    await user.type(input, 'Colorado')
    const results = await within(dialog).findByTestId('weather-search-results')
    const options = within(results).getAllByRole('option')
    expect(options).toHaveLength(2)

    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(input).toHaveAttribute('aria-activedescendant', options[1].id)
    expect(options[1]).toHaveAttribute('aria-selected', 'true')
    expect(options[0]).toHaveAttribute('aria-selected', 'false')

    // Escape dismisses suggestions without closing the dialog
    await user.keyboard('{Escape}')
    expect(within(dialog).queryByTestId('weather-search-results')).not.toBeInTheDocument()
    expect(screen.getByTestId('weather-dialog')).toBeInTheDocument()

    // Typing a new query, ArrowDown + Enter selects Boulder
    await user.clear(input)
    await user.type(input, 'Boulder')
    await within(dialog).findByTestId('weather-search-results')
    await user.keyboard('{ArrowDown}{Enter}')

    expect(await within(dialog).findByTestId('weather-dialog-temp')).toHaveTextContent('10°C')
    expect(screen.getByTestId('topbar-weather-chip')).toHaveTextContent('10°C')
  })

  it('shows empty state for unmatched queries and ignores stale out-of-order search responses', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Set Up Weather' }))
    const dialog = await screen.findByTestId('weather-dialog')
    const input = within(dialog).getByLabelText('Search city or location')

    await user.type(input, 'Atlantis')
    const empty = await within(dialog).findByTestId('weather-search-empty')
    expect(empty).toHaveTextContent('No locations found for "Atlantis".')

    // Store-level stale response protection
    let resolveFirst!: (value: { ok: true; data: WeatherLocation[] }) => void
    let resolveSecond!: (value: { ok: true; data: WeatherLocation[] }) => void
    const denver: WeatherLocation = {
      name: 'Denver',
      region: 'Colorado',
      country: 'United States',
      countryCode: 'US',
      latitude: 39.7392,
      longitude: -104.9903,
      timezone: 'America/Denver'
    }
    const boulder: WeatherLocation = {
      name: 'Boulder',
      region: 'Colorado',
      country: 'United States',
      countryCode: 'US',
      latitude: 40.015,
      longitude: -105.2705,
      timezone: 'America/Denver'
    }

    vi.mocked(api.searchWeatherLocations)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve
          })
      )

    const p1 = useWeatherStore.getState().searchLocations('De')
    const p2 = useWeatherStore.getState().searchLocations('Bo')

    resolveSecond({ ok: true, data: [boulder] })
    await p2
    expect(useWeatherStore.getState().searchResults).toEqual([boulder])

    // Resolving the older request afterward must not overwrite newer results
    resolveFirst({ ok: true, data: [denver] })
    await p1
    expect(useWeatherStore.getState().searchResults).toEqual([boulder])

    // clearSearchResults invalidates an in-flight request
    const p3 = useWeatherStore.getState().searchLocations('De')
    useWeatherStore.getState().clearSearchResults()
    resolveFirst({ ok: true, data: [denver] })
    await p3
    expect(useWeatherStore.getState().searchResults).toEqual([])
    expect(useWeatherStore.getState().searching).toBe(false)
  })
})
