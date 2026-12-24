import { getWallpaperPreset } from '@shared/wallpaperPresets'
import { isWallpaperSlotActive, type ResolvedWallpaperSlot } from '@shared/wallpaperSchemas'

interface WallpaperLayerProps {
  slot: ResolvedWallpaperSlot
  effectiveTheme: 'dark' | 'light'
  testId?: string
  showAttribution?: boolean
  className?: string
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
  const backgroundImage =
    slot.mode === 'preset'
      ? preset?.backgroundImage
      : slot.resolvedUrl
        ? `url("${slot.resolvedUrl}")`
        : undefined

  if (!backgroundImage) return null

  const backgroundSize =
    slot.fit === 'contain' ? 'contain' : slot.fit === 'fill' ? '100% 100%' : 'cover'

  const sourceLabel =
    slot.mode === 'preset'
      ? (preset?.id ?? 'preset')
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
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-0 overflow-hidden ${className}`}
    >
      <div
        className="absolute inset-0 bg-center bg-no-repeat transition-[filter,transform] duration-300"
        style={{
          backgroundImage,
          backgroundSize,
          filter: blurPx > 0 ? `blur(${blurPx}px)` : undefined,
          transform: blurPx > 0 ? 'scale(1.06)' : undefined
        }}
      />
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
