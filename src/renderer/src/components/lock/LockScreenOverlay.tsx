import { useEffect, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import { useClock } from '@/hooks/useClock'
import { useLockStore } from '@/stores/useLockStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { useWallpaperStore } from '@/stores/useWallpaperStore'
import { useWeatherStore } from '@/stores/useWeatherStore'
import { getEffectiveWallpaperSlot, isWallpaperSlotActive } from '@shared/wallpaperSchemas'
import { formatTemperature, formatWeatherLocationLabel, getWeatherCodeInfo } from '@shared/weatherSchemas'
import { WallpaperLayer } from '@/components/layout/WallpaperLayer'
import { WeatherIcon } from '@/components/weather/WeatherIcon'
import { VirtualKeyboard } from '@/components/keyboard/VirtualKeyboard'
import { PinPad } from './PinPad'

export function LockScreenOverlay(): React.JSX.Element {
  const { time, date } = useClock()
  const unlock = useLockStore((s) => s.unlock)
  const lockoutUntil = useLockStore((s) => s.lockoutUntil)
  const failedAttempts = useLockStore((s) => s.failedAttempts)
  const pinPadMode = useLockStore((s) => s.pinPadMode)
  const toggleKeyboard = useKeyboardStore((s) => s.toggleManual)
  const kbVisible = useKeyboardStore((s) => s.visible)
  const homescreenWallpaper = useWallpaperStore((s) => s.homescreen)
  const lockscreenWallpaper = useWallpaperStore((s) => s.lockscreen)
  const weatherEnabled = useWeatherStore((s) => s.enabled)
  const weatherShowOnLockScreen = useWeatherStore((s) => s.showOnLockScreen)
  const weatherLocation = useWeatherStore((s) => s.location)
  const weatherUnitSystem = useWeatherStore((s) => s.unitSystem)
  const weatherSnapshot = useWeatherStore((s) => s.lastSnapshot)

  const effectiveLockSlot = getEffectiveWallpaperSlot(
    { homescreen: homescreenWallpaper, lockscreen: lockscreenWallpaper },
    'lockscreen'
  )
  const hasLockWallpaper = isWallpaperSlotActive(effectiveLockSlot)

  const inputRef = useRef<HTMLInputElement | null>(null)
  const [password, setPassword] = useState('')
  const [usePinPad, setUsePinPad] = useState(pinPadMode)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    setUsePinPad(pinPadMode)
  }, [pinPadMode])

  useEffect(() => {
    if (!usePinPad) inputRef.current?.focus()
  }, [usePinPad])

  useEffect(() => {
    if (!lockoutUntil || lockoutUntil <= Date.now()) return
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 250)
    return () => window.clearInterval(timer)
  }, [lockoutUntil])

  const remainingMs = lockoutUntil ? Math.max(0, lockoutUntil - nowMs) : 0
  const isLockedOut = remainingMs > 0
  const remainingSec = Math.ceil(remainingMs / 1000)

  const attemptUnlock = async (): Promise<void> => {
    if (!password) {
      setErrorMessage('Enter your password to unlock.')
      return
    }
    if (isLockedOut || submitting) return

    setSubmitting(true)
    setErrorMessage(null)
    const result = await unlock(password)
    setSubmitting(false)

    if (!result.unlocked) {
      setErrorMessage(result.error ?? 'Incorrect password.')
      setPassword('')
      setNowMs(Date.now())
      if (!usePinPad) window.setTimeout(() => inputRef.current?.focus(), 0)
    }
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    await attemptUnlock()
  }

  return (
    <div
      data-testid="lock-screen-overlay"
      data-has-wallpaper={hasLockWallpaper ? 'true' : 'false'}
      role="dialog"
      aria-modal="true"
      aria-label="HomeOS Locked"
      className="app-no-drag fixed inset-0 z-[60] flex flex-col items-center justify-center overflow-hidden p-6"
      style={{
        backgroundColor: hasLockWallpaper ? '#09090b' : 'rgba(9, 9, 11, 0.92)',
        color: 'var(--text-primary)',
        ...(kbVisible && !usePinPad
          ? { paddingBottom: 'calc(var(--vk-height, 280px) + 1.5rem)' }
          : {}),
        ...(!hasLockWallpaper ? { backdropFilter: 'blur(24px)' } : {})
      }}
    >
      {hasLockWallpaper && (
        <WallpaperLayer
          slot={effectiveLockSlot}
          effectiveTheme="dark"
          testId="lockscreen-wallpaper"
          showAttribution
        />
      )}
      <div
        className={`relative z-10 flex max-h-full w-full max-w-md flex-col items-center gap-5 overflow-y-auto rounded-3xl border p-8 shadow-2xl ${
          hasLockWallpaper ? 'backdrop-blur-xl' : ''
        }`}
        style={{
          backgroundColor: hasLockWallpaper ? 'rgba(17, 17, 21, 0.72)' : 'var(--bg-surface)',
          borderColor: hasLockWallpaper ? 'rgba(255, 255, 255, 0.14)' : 'var(--border-subtle)'
        }}
      >
        <div className="flex flex-col items-center text-center">
          <div className="text-5xl font-bold tracking-tight tabular-nums">{time}</div>
          <div className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            {date}
          </div>
          {weatherEnabled && weatherShowOnLockScreen && weatherSnapshot && (
            <div
              data-testid="lock-screen-weather"
              className="mt-3 inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)'
              }}
            >
              <WeatherIcon
                code={weatherSnapshot.current.weatherCode}
                isDay={weatherSnapshot.current.isDay}
                className="h-4 w-4"
              />
              <span className="font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {formatTemperature(weatherSnapshot.current.temperatureC, weatherUnitSystem)}
              </span>
              <span>{getWeatherCodeInfo(weatherSnapshot.current.weatherCode, weatherSnapshot.current.isDay).label}</span>
              <span style={{ color: 'var(--text-muted)' }}>
                · {weatherLocation ? formatWeatherLocationLabel(weatherLocation) : weatherSnapshot.locationName}
              </span>
            </div>
          )}
        </div>

        <div className="flex w-full items-center justify-between gap-2">
          <div
            className="flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-medium"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
          >
            <Icon icon="lucide:lock" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            HomeOS is locked
          </div>
          <button
            type="button"
            onClick={() => setUsePinPad((prev) => !prev)}
            className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Icon icon={usePinPad ? 'lucide:keyboard' : 'lucide:grid-3x3'} className="h-3.5 w-3.5" />
            {usePinPad ? 'Keyboard' : 'PIN Pad'}
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex w-full flex-col gap-3">
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                if (errorMessage) setErrorMessage(null)
              }}
              placeholder={usePinPad ? 'Enter PIN' : 'Enter password or PIN'}
              aria-label="Unlock password"
              autoComplete="current-password"
              disabled={submitting}
              className="h-12 min-w-0 flex-1 rounded-xl border px-4 text-sm outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: errorMessage ? 'var(--danger)' : 'var(--border-subtle)'
              }}
            />
            {!usePinPad && (
              <button
                type="button"
                data-keyboard-toggle="true"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => toggleKeyboard()}
                aria-label="Toggle lock keyboard"
                className="touch-target flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <Icon icon="lucide:keyboard" className="h-5 w-5" />
              </button>
            )}
          </div>

          {(errorMessage || isLockedOut) && (
            <div
              role="alert"
              data-testid="lock-error"
              className="rounded-xl border border-red-500/40 bg-red-500/12 px-3.5 py-2.5 text-center text-xs font-medium text-red-300"
            >
              {isLockedOut
                ? `Too many failed attempts. Try again in ${remainingSec}s.`
                : errorMessage}
            </div>
          )}

          {failedAttempts > 0 && !isLockedOut && !errorMessage && (
            <div className="text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Failed attempts: {failedAttempts}
            </div>
          )}

          {usePinPad ? (
            <PinPad
              value={password}
              disabled={submitting || isLockedOut}
              submitLabel={isLockedOut ? `Locked (${remainingSec}s)` : submitting ? 'Unlocking...' : 'Unlock'}
              onChange={(next) => {
                setPassword(next)
                if (errorMessage) setErrorMessage(null)
              }}
              onSubmit={() => void attemptUnlock()}
            />
          ) : (
            <button
              type="submit"
              disabled={submitting || isLockedOut}
              className="touch-target h-12 w-full cursor-pointer rounded-xl text-sm font-semibold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {isLockedOut ? `Locked (${remainingSec}s)` : submitting ? 'Unlocking...' : 'Unlock'}
            </button>
          )}
        </form>
      </div>

      {!usePinPad && <VirtualKeyboard floating />}
    </div>
  )
}
