import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import { getEffectiveWallpaperSlot, isWallpaperSlotActive } from '@shared/wallpaperSchemas'
import {
  formatTemperature,
  formatWeatherLocationLabel,
  getWeatherCodeInfo
} from '@shared/weatherSchemas'
import { useClock } from '@/hooks/useClock'
import { useAppStore } from '@/stores/useAppStore'
import { useDisplayPowerStore } from '@/stores/useDisplayPowerStore'
import { useWallpaperStore } from '@/stores/useWallpaperStore'
import { useWeatherStore } from '@/stores/useWeatherStore'
import { WallpaperLayer } from '@/components/layout/WallpaperLayer'
import { WeatherIcon } from '@/components/weather/WeatherIcon'

const BURN_IN_OFFSETS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 0, y: 0 },
  { x: 18, y: -12 },
  { x: -16, y: 10 },
  { x: 24, y: 14 },
  { x: -22, y: -14 },
  { x: 8, y: 16 },
  { x: -10, y: -16 },
  { x: -24, y: 4 },
  { x: 20, y: -4 }
]

export function AmbientScreensaverOverlay(): React.JSX.Element {
  const { time, date } = useClock()
  const reducedMotion = useAppStore((s) => s.settings.reducedMotion)

  const stage = useDisplayPowerStore((s) => s.stage)
  const screensaverMode = useDisplayPowerStore((s) => s.screensaverMode)
  const showClock = useDisplayPowerStore((s) => s.screensaverShowClock)
  const showWeather = useDisplayPowerStore((s) => s.screensaverShowWeather)
  const burnInShift = useDisplayPowerStore((s) => s.screensaverBurnInShift)
  const photoIntervalSec = useDisplayPowerStore((s) => s.screensaverPhotoIntervalSec)
  const inNightSchedule = useDisplayPowerStore((s) => s.inNightSchedule)
  const wake = useDisplayPowerStore((s) => s.wake)

  const homescreenWallpaper = useWallpaperStore((s) => s.homescreen)
  const lockscreenWallpaper = useWallpaperStore((s) => s.lockscreen)
  const wallpaperLibrary = useWallpaperStore((s) => s.library)

  const weatherEnabled = useWeatherStore((s) => s.enabled)
  const weatherLocation = useWeatherStore((s) => s.location)
  const weatherUnitSystem = useWeatherStore((s) => s.unitSystem)
  const weatherSnapshot = useWeatherStore((s) => s.lastSnapshot)

  const [shiftIndex, setShiftIndex] = useState(0)
  const [photoIndex, setPhotoIndex] = useState(0)
  const wakingRef = useRef(false)

  const effectiveSlot = useMemo(
    () =>
      getEffectiveWallpaperSlot(
        { homescreen: homescreenWallpaper, lockscreen: lockscreenWallpaper },
        'homescreen'
      ),
    [homescreenWallpaper, lockscreenWallpaper]
  )
  const hasEffectiveWallpaper = isWallpaperSlotActive(effectiveSlot)
  const hasPhotoLibrary = wallpaperLibrary.length > 0
  const activePhotoUrl = hasPhotoLibrary
    ? wallpaperLibrary[photoIndex % wallpaperLibrary.length]?.url ?? null
    : null

  const triggerWake = (): void => {
    if (wakingRef.current) return
    wakingRef.current = true
    void wake().finally(() => {
      wakingRef.current = false
    })
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      event.preventDefault()
      event.stopPropagation()
      triggerWake()
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wake])

  useEffect(() => {
    if (stage !== 'screensaver' || !burnInShift || reducedMotion) {
      setShiftIndex(0)
      return
    }
    const timer = window.setInterval(() => {
      setShiftIndex((prev) => (prev + 1) % BURN_IN_OFFSETS.length)
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [stage, burnInShift, reducedMotion])

  useEffect(() => {
    if (stage !== 'screensaver' || screensaverMode !== 'photo-frame' || wallpaperLibrary.length <= 1) {
      return
    }
    const intervalMs = Math.max(10, photoIntervalSec) * 1000
    const timer = window.setInterval(() => {
      setPhotoIndex((prev) => (prev + 1) % wallpaperLibrary.length)
    }, intervalMs)
    return () => window.clearInterval(timer)
  }, [stage, screensaverMode, photoIntervalSec, wallpaperLibrary.length])

  const handlePointerWake = (event: React.PointerEvent | React.MouseEvent): void => {
    event.preventDefault()
    event.stopPropagation()
    triggerWake()
  }

  if (stage === 'blanked') {
    return (
      <div
        data-testid="ambient-screensaver-overlay"
        data-stage="blanked"
        data-mode={screensaverMode}
        role="button"
        tabIndex={0}
        aria-label="Screen blanked — tap to wake"
        onPointerDown={handlePointerWake}
        onClick={handlePointerWake}
        className="app-no-drag fixed inset-0 z-[65] cursor-pointer bg-black select-none"
      />
    )
  }

  const offset = burnInShift && !reducedMotion ? BURN_IN_OFFSETS[shiftIndex] : { x: 0, y: 0 }
  const canShowWeather = showWeather && weatherEnabled && Boolean(weatherSnapshot)

  const weatherBadge =
    canShowWeather && weatherSnapshot ? (
      <div
        data-testid="screensaver-weather"
        className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-black/45 px-4 py-2 text-sm text-white/90 backdrop-blur-md"
      >
        <WeatherIcon
          code={weatherSnapshot.current.weatherCode}
          isDay={weatherSnapshot.current.isDay}
          className="h-5 w-5"
        />
        <span className="font-semibold tabular-nums">
          {formatTemperature(weatherSnapshot.current.temperatureC, weatherUnitSystem)}
        </span>
        <span className="text-white/75">
          {getWeatherCodeInfo(weatherSnapshot.current.weatherCode, weatherSnapshot.current.isDay).label}
        </span>
        <span className="text-white/55">
          · {weatherLocation ? formatWeatherLocationLabel(weatherLocation) : weatherSnapshot.locationName}
        </span>
      </div>
    ) : null

  return (
    <div
      data-testid="ambient-screensaver-overlay"
      data-stage="screensaver"
      data-mode={screensaverMode}
      role="button"
      tabIndex={0}
      aria-label="Ambient screensaver — tap to wake"
      onPointerDown={handlePointerWake}
      onClick={handlePointerWake}
      className="app-no-drag fixed inset-0 z-[65] flex cursor-pointer flex-col overflow-hidden select-none"
      style={{
        background:
          screensaverMode === 'minimal'
            ? '#000000'
            : 'radial-gradient(circle at 30% 20%, #151b2a 0%, #07090f 65%, #030407 100%)'
      }}
    >
      {screensaverMode === 'clock' && hasEffectiveWallpaper && (
        <>
          <WallpaperLayer
            slot={effectiveSlot}
            effectiveTheme="dark"
            testId="screensaver-wallpaper"
          />
          <div className="pointer-events-none fixed inset-0 bg-black/65" aria-hidden="true" />
        </>
      )}

      {screensaverMode === 'photo-frame' && (
        <>
          {activePhotoUrl ? (
            <img
              key={activePhotoUrl}
              src={activePhotoUrl}
              alt=""
              data-testid="screensaver-photo"
              className="pointer-events-none fixed inset-0 h-full w-full object-cover transition-opacity duration-1000"
            />
          ) : hasEffectiveWallpaper ? (
            <WallpaperLayer
              slot={effectiveSlot}
              effectiveTheme="dark"
              testId="screensaver-wallpaper"
            />
          ) : null}
          <div
            className="pointer-events-none fixed inset-0"
            style={{
              background:
                'linear-gradient(to top, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.18) 45%, rgba(0,0,0,0.28) 100%)'
            }}
            aria-hidden="true"
          />
        </>
      )}

      <div
        className={`relative z-10 flex h-full w-full p-8 sm:p-12 ${
          reducedMotion ? '' : 'transition-transform duration-1000 ease-out'
        } ${
          screensaverMode === 'photo-frame'
            ? 'flex-col justify-end'
            : 'flex-col items-center justify-center text-center'
        }`}
        style={{
          transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`
        }}
      >
        {screensaverMode === 'minimal' && (
          <div className="flex flex-col items-center gap-3 text-center">
            {showClock && (
              <>
                <div
                  data-testid="screensaver-clock"
                  className="text-7xl font-light tracking-tight text-white/55 tabular-nums sm:text-8xl"
                >
                  {time}
                </div>
                <div className="text-sm font-medium text-white/35">{date}</div>
              </>
            )}
            {canShowWeather && weatherSnapshot && (
              <div
                data-testid="screensaver-weather"
                className="mt-2 flex items-center gap-2 text-sm text-white/45"
              >
                <WeatherIcon
                  code={weatherSnapshot.current.weatherCode}
                  isDay={weatherSnapshot.current.isDay}
                  className="h-4 w-4"
                />
                <span className="tabular-nums">
                  {formatTemperature(weatherSnapshot.current.temperatureC, weatherUnitSystem)}
                </span>
                <span>
                  {getWeatherCodeInfo(weatherSnapshot.current.weatherCode, weatherSnapshot.current.isDay).label}
                </span>
              </div>
            )}
            <div className="mt-8 text-xs tracking-wide text-white/25">Tap anywhere to wake</div>
          </div>
        )}

        {screensaverMode === 'clock' && (
          <div className="flex flex-col items-center gap-4 text-center">
            {inNightSchedule && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3 py-1 text-xs font-medium text-indigo-200">
                <Icon icon="lucide:moon" className="h-3.5 w-3.5" aria-hidden />
                Quiet Hours
              </span>
            )}
            {showClock && (
              <>
                <div
                  data-testid="screensaver-clock"
                  className="text-7xl font-bold tracking-tight text-white tabular-nums drop-shadow-lg sm:text-8xl"
                >
                  {time}
                </div>
                <div className="text-lg font-medium text-white/75 drop-shadow">{date}</div>
              </>
            )}
            {weatherBadge && <div className="mt-2">{weatherBadge}</div>}
            <div className="mt-8 text-xs tracking-wide text-white/40">Tap anywhere to wake</div>
          </div>
        )}

        {screensaverMode === 'photo-frame' && (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-1">
              {inNightSchedule && (
                <span className="mb-1 inline-flex w-fit items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/20 px-3 py-1 text-xs font-medium text-indigo-100 backdrop-blur-md">
                  <Icon icon="lucide:moon" className="h-3.5 w-3.5" aria-hidden />
                  Quiet Hours
                </span>
              )}
              {showClock && (
                <>
                  <div
                    data-testid="screensaver-clock"
                    className="text-6xl font-bold tracking-tight text-white tabular-nums drop-shadow-lg sm:text-7xl"
                  >
                    {time}
                  </div>
                  <div className="text-base font-medium text-white/85 drop-shadow">{date}</div>
                </>
              )}
            </div>
            <div className="flex flex-col items-end gap-2">
              {weatherBadge}
              <span className="text-xs text-white/55 drop-shadow">Tap anywhere to wake</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
