import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { DEFAULT_WEATHER_CONFIG } from '@shared/weatherSchemas'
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
})
