import { describe, expect, it } from 'vitest'
import {
  buildWallpaperMediaUrl,
  DEFAULT_WALLPAPER_CONFIG,
  getEffectiveWallpaperSlot,
  isWallpaperSlotActive,
  validateCustomWallpaperUrl,
  WallpaperConfigSchema,
  type WallpaperPublicState
} from '@shared/wallpaperSchemas'
import { getWallpaperPreset, WALLPAPER_PRESETS } from '@shared/wallpaperPresets'

describe('wallpaperSchemas & presets', () => {
  it('provides valid defaults and curated offline presets', () => {
    expect(DEFAULT_WALLPAPER_CONFIG.homescreen.mode).toBe('none')
    expect(DEFAULT_WALLPAPER_CONFIG.lockscreen.mode).toBe('none')
    expect(DEFAULT_WALLPAPER_CONFIG.lockscreen.sameAsHomescreen).toBe(false)
    expect(DEFAULT_WALLPAPER_CONFIG.lockscreen.blurPx).toBe(6)
    expect(DEFAULT_WALLPAPER_CONFIG.library).toEqual([])
    expect(WALLPAPER_PRESETS).toHaveLength(6)
    expect(getWallpaperPreset('cobalt-horizon')?.tone).toBe('dark')
    expect(getWallpaperPreset('soft-dawn')?.tone).toBe('light')
    expect(getWallpaperPreset('missing')).toBeUndefined()
  })

  it('validates custom wallpaper URLs strictly', () => {
    expect(validateCustomWallpaperUrl('https://example.com/bg.jpg')).toEqual({
      valid: true,
      normalizedUrl: 'https://example.com/bg.jpg'
    })
    expect(validateCustomWallpaperUrl('http://10.0.0.5:8080/wall.png').valid).toBe(true)
    expect(validateCustomWallpaperUrl('').valid).toBe(false)
    expect(validateCustomWallpaperUrl('not-a-url').valid).toBe(false)
    expect(validateCustomWallpaperUrl('file:///etc/passwd').valid).toBe(false)
    expect(validateCustomWallpaperUrl('javascript:alert(1)').valid).toBe(false)
    expect(validateCustomWallpaperUrl('data:image/png;base64,AAAA').valid).toBe(false)
  })

  it('builds media URLs with optional version cache-buster', () => {
    expect(buildWallpaperMediaUrl('wall.png')).toBe('homeos-media://wallpapers/wall.png')
    expect(buildWallpaperMediaUrl('wall.png', '2026-12-24')).toBe(
      'homeos-media://wallpapers/wall.png?v=2026-12-24'
    )
  })

  it('clamps out-of-range appearance values', () => {
    expect(WallpaperConfigSchema.safeParse({ homescreen: { overlayOpacity: 99 } }).success).toBe(false)
    expect(WallpaperConfigSchema.safeParse({ homescreen: { blurPx: 30 } }).success).toBe(false)
    expect(
      WallpaperConfigSchema.safeParse({ homescreen: { cachedFileName: '../secret.png' } }).success
    ).toBe(false)
  })

  it('resolves effective lockscreen slot when sameAsHomescreen is enabled', () => {
    const state: WallpaperPublicState = {
      homescreen: {
        ...DEFAULT_WALLPAPER_CONFIG.homescreen,
        mode: 'preset',
        presetId: 'aurora-borealis',
        overlayOpacity: 20,
        blurPx: 0,
        resolvedUrl: null,
        refreshing: false
      },
      lockscreen: {
        ...DEFAULT_WALLPAPER_CONFIG.lockscreen,
        mode: 'none',
        sameAsHomescreen: true,
        overlayOpacity: 55,
        blurPx: 12,
        resolvedUrl: null,
        refreshing: false
      },
      library: []
    }

    const effective = getEffectiveWallpaperSlot(state, 'lockscreen')
    expect(effective.mode).toBe('preset')
    expect(effective.presetId).toBe('aurora-borealis')
    expect(effective.overlayOpacity).toBe(55)
    expect(effective.blurPx).toBe(12)
    expect(isWallpaperSlotActive(effective)).toBe(true)

    const inactive = { ...DEFAULT_WALLPAPER_CONFIG.homescreen, resolvedUrl: null, refreshing: false }
    expect(isWallpaperSlotActive(inactive)).toBe(false)
  })
})
