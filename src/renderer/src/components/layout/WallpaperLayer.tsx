import {
  buildGradientBackground,
  getWallpaperPreset,
  type WallpaperPresetOrb
} from '@shared/wallpaperPresets'
import { isWallpaperSlotActive, type ResolvedWallpaperSlot } from '@shared/wallpaperSchemas'

interface WallpaperLayerProps {
  slot: ResolvedWallpaperSlot
  effectiveTheme: 'dark' | 'light'
  testId?: string
  showAttribution?: boolean
  className?: string
}

function buildOrbBackground(orb: WallpaperPresetOrb): string {
  if (orb.midColor) {
    return `radial-gradient(circle, ${orb.color} 0%, ${orb.midColor} 42%, transparent 72%)`
  }
  return `radial-gradient(circle, ${orb.color} 0%, transparent 70%)`
}

export function WallpaperLayer({
  slot,
  effectiveTheme,
  testId = 'wallpaper-layer',
  showAttribution = false,
  className = ''
}: WallpaperLayerProps): React.JSX.Element | null {
  if (!isWallpaperSlotActive(slot)) return null

  const preset = slot.mode === 'preset' ? getWallpaperPreset(slot.presetId) : undefined
  const gradientVisual =
    slot.mode === 'gradient' ? buildGradientBackground(slot.gradient) : undefined

  const baseColor = preset?.baseColor ?? gradientVisual?.baseColor
  const animatedOrbs: readonly WallpaperPresetOrb[] =
    preset?.animatedOrbs ?? gradientVisual?.animatedOrbs ?? []
  const hasAnimatedOrbs = animatedOrbs.length > 0

  const backgroundImage =
    slot.mode === 'preset'
      ? preset?.backgroundImage
      : slot.mode === 'gradient'
        ? gradientVisual?.backgroundImage
        : slot.resolvedUrl
          ? `url("${slot.resolvedUrl}")`
          : undefined

  if (!backgroundImage) return null

  const backgroundSize =
    slot.mode === 'gradient'
      ? 'cover'
      : slot.fit === 'contain'
        ? 'contain'
        : slot.fit === 'fill'
          ? '100% 100%'
          : 'cover'

  const sourceLabel =
    slot.mode === 'preset'
      ? (preset?.id ?? 'preset')
      : slot.mode === 'gradient'
        ? `gradient-${slot.gradient.style}`
        : slot.mode === 'online'
          ? slot.onlineProvider
          : 'local'

  const scrimRgb = effectiveTheme === 'light' ? '248, 250, 252' : '9, 9, 11'
  const overlayAlpha = Math.max(0, Math.min(85, slot.overlayOpacity)) / 100
  const blurPx = Math.max(0, Math.min(24, slot.blurPx))

  return (
    <div
      data-testid={testId}
      data-wallpaper-mode={slot.mode}
      data-wallpaper-fit={slot.fit}
      data-wallpaper-source={sourceLabel}
      data-wallpaper-animated={hasAnimatedOrbs ? 'true' : 'false'}
      data-wallpaper-vignette={slot.vignette ? 'true' : 'false'}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-0 overflow-hidden ${className}`}
      style={baseColor ? { backgroundColor: baseColor } : undefined}
    >
      <div
        className="absolute inset-0 transition-[filter,transform] duration-300"
        style={{
          filter: blurPx > 0 ? `blur(${blurPx}px)` : undefined,
          transform: blurPx > 0 ? 'scale(1.06)' : undefined
        }}
      >
        <div
          className="absolute inset-0 bg-center bg-no-repeat"
          style={{
            backgroundImage,
            backgroundSize
          }}
        />
        {hasAnimatedOrbs && (
          <div className="absolute inset-0 overflow-hidden">
            {animatedOrbs.map((orb, idx) => (
              <div
                key={idx}
                className="wallpaper-orb absolute rounded-full"
                style={{
                  width: orb.size,
                  height: orb.size,
                  top: orb.top,
                  left: orb.left,
                  opacity: orb.opacity,
                  background: buildOrbBackground(orb),
                  animation: `wallpaper-${orb.animation} ${orb.durationSec}s ease-in-out infinite`
                }}
              />
            ))}
          </div>
        )}
      </div>

      {slot.vignette && (
        <div
          className="absolute inset-0 transition-opacity duration-200"
          style={{
            background:
              effectiveTheme === 'light'
                ? 'radial-gradient(ellipse at center, transparent 48%, rgba(15, 23, 42, 0.24) 100%)'
                : 'radial-gradient(ellipse at center, transparent 46%, rgba(0, 0, 0, 0.62) 100%)'
          }}
        />
      )}

      <div
        className="absolute inset-0 transition-colors duration-200"
        style={{
          backgroundColor: `rgba(${scrimRgb}, ${overlayAlpha})`
        }}
      />

      {showAttribution && slot.mode === 'online' && slot.attribution && (
        <div
          data-testid={`${testId}-attribution`}
          className="absolute right-3 bottom-2 max-w-[60vw] truncate rounded-full px-2.5 py-0.5 text-[10px] font-medium backdrop-blur-md"
          style={{
            backgroundColor:
              effectiveTheme === 'light' ? 'rgba(255, 255, 255, 0.55)' : 'rgba(9, 9, 11, 0.55)',
            color: effectiveTheme === 'light' ? 'rgba(15, 23, 42, 0.8)' : 'rgba(244, 244, 245, 0.8)'
          }}
          title={slot.attribution}
        >
          {slot.attribution}
        </div>
      )}
    </div>
  )
}
