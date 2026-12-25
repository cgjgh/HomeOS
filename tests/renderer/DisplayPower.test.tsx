import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_DISPLAY_POWER_CONFIG } from '@shared/displayPowerSchemas'
import { useAppStore } from '@/stores/useAppStore'
import { useDisplayPowerStore } from '@/stores/useDisplayPowerStore'
import { useWallpaperStore } from '@/stores/useWallpaperStore'
import { useWeatherStore } from '@/stores/useWeatherStore'
import { AmbientScreensaverOverlay } from '@/components/screensaver/AmbientScreensaverOverlay'
import { AppSettingsDialog } from '@/components/settings/AppSettingsDialog'
import { createMockHomeOsApi } from './mockApi'

describe('AmbientScreensaverOverlay & Display Power Settings', () => {
  beforeEach(() => {
    createMockHomeOsApi()
    useAppStore.setState({ activeDialog: null, dialogParent: null, error: null })
    useDisplayPowerStore.setState({
      ...DEFAULT_DISPLAY_POWER_CONFIG,
      stage: 'active',
      inNightSchedule: false,
      nightWakeOverride: false,
      softwareDimOpacity: 0,
      restoreBrightnessPercent: null,
      loading: false,
      error: null
    })
    useWallpaperStore.setState({ library: [] })
    useWeatherStore.setState({ enabled: false, lastSnapshot: null })
  })

  it('renders clock, photo-frame, minimal, and blanked modes and wakes on pointerdown', async () => {
    const api = window.homeos!
    const parentClick = vi.fn()

    useDisplayPowerStore.setState({
      stage: 'screensaver',
      screensaverMode: 'clock',
      screensaverShowClock: true,
      screensaverShowWeather: true,
      inNightSchedule: true
    })
    useWeatherStore.setState({
      enabled: true,
      unitSystem: 'metric',
      location: {
        name: 'Denver',
        region: 'CO',
        country: 'US',
        countryCode: 'US',
        latitude: 39.7,
        longitude: -104.9,
        timezone: 'America/Denver'
      },
      lastSnapshot: {
        fetchedAt: '2026-12-24T16:00:00.000Z',
        timezone: 'America/Denver',
        locationName: 'Denver',
        current: {
          temperatureC: 12,
          apparentTemperatureC: 11,
          humidityPercent: 40,
          windSpeedKmh: 10,
          windDirectionDeg: 180,
          pressureHpa: 1015,
          precipitationMm: 0,
          weatherCode: 1,
          isDay: true,
          uvIndex: 2
        },
        hourly: [],
        daily: []
      }
    })

    const { rerender } = render(
      <div onPointerDown={parentClick} onClick={parentClick}>
        <AmbientScreensaverOverlay />
      </div>
    )

    expect(screen.getByTestId('ambient-screensaver-overlay')).toHaveAttribute('data-mode', 'clock')
    expect(screen.getByTestId('screensaver-clock')).toBeInTheDocument()
    expect(screen.getByTestId('screensaver-weather')).toHaveTextContent('Denver')
    expect(screen.getByText('Quiet Hours')).toBeInTheDocument()

    // Photo frame mode displays library image
    useWallpaperStore.setState({
      library: [
        {
          id: 'p1',
          name: 'Lake',
          fileName: 'p1.png',
          mimeType: 'image/png',
          sizeBytes: 1024,
          addedAt: '2026-12-24T00:00:00.000Z',
          url: 'homeos-wallpaper://local/p1.png'
        }
      ]
    })
    useDisplayPowerStore.setState({ screensaverMode: 'photo-frame' })
    rerender(
      <div onPointerDown={parentClick} onClick={parentClick}>
        <AmbientScreensaverOverlay />
      </div>
    )
    expect(screen.getByTestId('screensaver-photo')).toHaveAttribute('src', 'homeos-wallpaper://local/p1.png')

    // Minimal mode
    useDisplayPowerStore.setState({ screensaverMode: 'minimal' })
    rerender(
      <div onPointerDown={parentClick} onClick={parentClick}>
        <AmbientScreensaverOverlay />
      </div>
    )
    expect(screen.getByTestId('ambient-screensaver-overlay')).toHaveAttribute('data-mode', 'minimal')

    // Blanked mode wakes and stops event propagation
    useDisplayPowerStore.setState({ stage: 'blanked' })
    rerender(
      <div onPointerDown={parentClick} onClick={parentClick}>
        <AmbientScreensaverOverlay />
      </div>
    )
    const overlay = screen.getByTestId('ambient-screensaver-overlay')
    expect(overlay).toHaveAttribute('data-stage', 'blanked')
    fireEvent.pointerDown(overlay)
    expect(parentClick).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(api.wakeDisplay).toHaveBeenCalledTimes(1)
    })
  })

  it('configures idle power pipeline and night schedule from Settings -> Device', async () => {
    const api = window.homeos!
    useAppStore.setState({ activeDialog: 'app-settings' })
    render(<AppSettingsDialog />)

    fireEvent.click(screen.getByRole('tab', { name: 'Device' }))
    expect(await screen.findByText('Idle Power Pipeline')).toBeInTheDocument()
    expect(screen.getByText('Night Schedule (Quiet Hours)')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Enable Idle Power Pipeline'))
    await waitFor(() => {
      expect(api.updateDisplayPowerConfig).toHaveBeenCalledWith({ enabled: true })
    })

    fireEvent.click(screen.getByLabelText('Enable Night Schedule'))
    await waitFor(() => {
      expect(api.updateDisplayPowerConfig).toHaveBeenCalledWith({ nightScheduleEnabled: true })
    })

    fireEvent.click(screen.getByRole('button', { name: 'Photo Frame' }))
    await waitFor(() => {
      expect(api.updateDisplayPowerConfig).toHaveBeenCalledWith({ screensaverMode: 'photo-frame' })
    })

    fireEvent.click(screen.getByTestId('preview-screensaver-btn'))
    await waitFor(() => {
      expect(api.startScreensaver).toHaveBeenCalledTimes(1)
    })
  })
})
