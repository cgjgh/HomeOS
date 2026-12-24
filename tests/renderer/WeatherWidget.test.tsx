import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_WEATHER_CONFIG, type WeatherSnapshot } from '@shared/weatherSchemas'
import { WeatherWidget } from '@/components/weather/WeatherWidget'
import { useAppStore } from '@/stores/useAppStore'
import { useWeatherStore } from '@/stores/useWeatherStore'
import { createMockHomeOsApi } from './mockApi'

const SAMPLE_SNAPSHOT: WeatherSnapshot = {
  fetchedAt: '2026-12-24T16:00:00.000Z',
  timezone: 'America/Denver',
  locationName: 'Denver',
  current: {
    temperatureC: 10,
    apparentTemperatureC: 8,
    humidityPercent: 45,
    windSpeedKmh: 16,
    windDirectionDeg: 225,
    pressureHpa: 1015,
    precipitationMm: 0,
    weatherCode: 1,
    isDay: true,
    uvIndex: 3
  },
  hourly: [],
  daily: Array.from({ length: 6 }, (_, idx) => ({
    date: `2026-12-${String(24 + idx).padStart(2, '0')}`,
    weatherCode: idx === 1 ? 61 : 0,
    tempMaxC: 12 + idx,
    tempMinC: 2 + idx,
    precipitationProbabilityMax: idx === 1 ? 60 : 0,
    sunrise: null,
    sunset: null,
    uvIndexMax: 4
  }))
}

describe('WeatherWidget', () => {
  beforeEach(() => {
    useAppStore.setState({ activeDialog: null, pendingProtectedDialog: null })
    useWeatherStore.setState({
      ...DEFAULT_WEATHER_CONFIG,
      refreshing: false,
      initialized: true,
      loading: false,
      searching: false,
      detecting: false,
      searchResults: [],
      error: null
    })
  })

  it('shows setup prompt when unconfigured and opens weather settings dialog', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<WeatherWidget />)

    const widget = screen.getByTestId('weather-widget')
    expect(widget).toHaveAttribute('data-weather-state', 'unconfigured')

    await user.click(screen.getByRole('button', { name: 'Set Up Weather' }))
    expect(useAppStore.getState().activeDialog).toBe('weather-settings')
  })

  it('renders current weather, 5-day forecast, cached badge, and toggles units', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()

    useWeatherStore.setState({
      enabled: true,
      showOnDashboard: true,
      location: {
        name: 'Denver',
        region: 'Colorado',
        country: 'United States',
        countryCode: 'US',
        latitude: 39.7392,
        longitude: -104.9903,
        timezone: 'America/Denver'
      },
      unitSystem: 'metric',
      lastSnapshot: SAMPLE_SNAPSHOT,
      lastError: 'Offline timeout'
    })

    render(<WeatherWidget />)
    expect(screen.getByTestId('weather-widget')).toHaveAttribute('data-weather-state', 'ready')
    expect(screen.getByTestId('weather-widget-temp')).toHaveTextContent('10°C')
    expect(screen.getByTestId('weather-cached-badge')).toBeInTheDocument()
    expect(screen.getByTestId('weather-widget-forecast').children).toHaveLength(5)

    // Pre-sync mock API with Denver location so updateWeatherConfig returns ready state
    await api.updateWeatherConfig({
      location: {
        name: 'Denver',
        region: 'Colorado',
        country: 'United States',
        countryCode: 'US',
        latitude: 39.7392,
        longitude: -104.9903,
        timezone: 'America/Denver'
      }
    })
    await api.refreshWeather()

    await user.click(screen.getByRole('button', { name: /Switch weather units to Fahrenheit/i }))
    await waitFor(() => {
      expect(api.updateWeatherConfig).toHaveBeenCalledWith({ unitSystem: 'imperial' })
      expect(screen.getByTestId('weather-widget-temp')).toHaveTextContent('50°F')
    })
  })

  it('hides widget when disabled or showOnDashboard is false', () => {
    act(() => {
      useWeatherStore.setState({ enabled: false, showOnDashboard: true })
    })
    const { rerender } = render(<WeatherWidget />)
    expect(screen.queryByTestId('weather-widget')).not.toBeInTheDocument()

    act(() => {
      useWeatherStore.setState({ enabled: true, showOnDashboard: false })
    })
    rerender(<WeatherWidget />)
    expect(screen.queryByTestId('weather-widget')).not.toBeInTheDocument()
  })
})
