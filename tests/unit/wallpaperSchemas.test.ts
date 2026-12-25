import { describe, expect, it } from 'vitest'
import {
  buildWallpaperMediaUrl,
  DEFAULT_WALLPAPER_CONFIG,
  getEffectiveWallpaperSlot,
  isWallpaperSlotActive,
  OnlineWallpaperProviderSchema,
  validateCustomWallpaperUrl,
  WallpaperConfigSchema,
  WallpaperGradientConfigSchema,
  type WallpaperPublicState
} from '@shared/wallpaperSchemas'
import {
  buildGradientBackground,
  getWallpaperPreset,
  GRADIENT_PALETTE_PRESETS,
  WALLPAPER_PRESET_CATEGORIES,
  WALLPAPER_PRESETS
} from '@shared/wallpaperPresets'

describe('wallpaperSchemas & presets', () => {
  it('provides valid defaults and curated offline presets across all categories', () => {
    expect(DEFAULT_WALLPAPER_CONFIG.homescreen.mode).toBe('none')
    expect(DEFAULT_WALLPAPER_CONFIG.homescreen.vignette).toBe(false)
    expect(DEFAULT_WALLPAPER_CONFIG.homescreen.gradient.colors).toHaveLength(3)
    expect(DEFAULT_WALLPAPER_CONFIG.lockscreen.mode).toBe('none')
    expect(DEFAULT_WALLPAPER_CONFIG.lockscreen.sameAsHomescreen).toBe(false)
    expect(DEFAULT_WALLPAPER_CONFIG.lockscreen.blurPx).toBe(6)
    expect(DEFAULT_WALLPAPER_CONFIG.library).toEqual([])

    expect(WALLPAPER_PRESETS).toHaveLength(21)
    const ids = new Set(WALLPAPER_PRESETS.map((p) => p.id))
    expect(ids.size).toBe(WALLPAPER_PRESETS.length)

    // All 5 categories are populated
    for (const cat of WALLPAPER_PRESET_CATEGORIES) {
      expect(WALLPAPER_PRESETS.some((p) => p.category === cat.id)).toBe(true)
    }

    // All 6 legacy IDs are preserved
    for (const legacyId of [
      'cobalt-horizon',
      'aurora-borealis',
      'sunset-ridge',
      'alpine-mist',
      'midnight-ocean',
      'soft-dawn'
    ]) {
      expect(getWallpaperPreset(legacyId)).toBeDefined()
    }

    // Live presets carry valid animatedOrbs
    const livePresets = WALLPAPER_PRESETS.filter((p) => p.category === 'live')
    expect(livePresets).toHaveLength(5)
    for (const live of livePresets) {
      expect(live.animatedOrbs?.length).toBeGreaterThanOrEqual(3)
      for (const orb of live.animatedOrbs!) {
        expect(orb.opacity).toBeGreaterThan(0)
        expect(orb.opacity).toBeLessThanOrEqual(1)
        expect(orb.durationSec).toBeGreaterThan(0)
      }
    }

    expect(getWallpaperPreset('cobalt-horizon')?.tone).toBe('dark')
    expect(getWallpaperPreset('soft-dawn')?.tone).toBe('light')
    expect(getWallpaperPreset('prism-breeze')?.tone).toBe('light')
    expect(getWallpaperPreset('missing')).toBeUndefined()
    expect(GRADIENT_PALETTE_PRESETS).toHaveLength(8)
    expect(OnlineWallpaperProviderSchema.safeParse('nasa').success).toBe(true)
  })

  it('validates custom gradient configs and builds CSS backgrounds', () => {
    expect(
      WallpaperGradientConfigSchema.safeParse({
        colors: ['#112233', '#445566'],
        angle: 180,
        style: 'linear',
        animated: true
      }).success
    ).toBe(true)

    expect(
      WallpaperGradientConfigSchema.safeParse({ colors: ['#112233'] }).success
    ).toBe(false)
    expect(
      WallpaperGradientConfigSchema.safeParse({
        colors: ['#111111', '#222222', '#333333', '#444444', '#555555']
      }).success
    ).toBe(false)
    expect(
      WallpaperGradientConfigSchema.safeParse({ colors: ['red', '#222222'] }).success
    ).toBe(false)
    expect(
      WallpaperGradientConfigSchema.safeParse({ colors: ['#111111', '#222222'], angle: 400 }).success
    ).toBe(false)

    const mesh = buildGradientBackground({
      colors: ['#071124', '#1d4ed8', '#38bdf8'],
      angle: 135,
      style: 'mesh',
      animated: false
    })
    expect(mesh.baseColor).toBe('#071124')
    expect(mesh.backgroundImage).toContain('radial-gradient(')
    expect(mesh.backgroundImage).toContain('linear-gradient(135deg')
    expect(mesh.animatedOrbs).toBeUndefined()

    const linear = buildGradientBackground({
      colors: ['#1e1b4b', '#ea580c'],
      angle: 90,
      style: 'linear',
      animated: true
    })
    expect(linear.backgroundImage).toBe('linear-gradient(90deg, #1e1b4b, #ea580c)')
    expect(linear.animatedOrbs).toHaveLength(3)

    const radial = buildGradientBackground({
      colors: ['#05140f', '#065f46', '#10b981'],
      angle: 0,
      style: 'radial',
      animated: false
    })
    expect(radial.backgroundImage).toContain('radial-gradient(circle at 38% 34%')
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
        mode: 'gradient',
        gradient: {
          colors: ['#0f0721', '#5b21b6', '#c026d3'],
          angle: 120,
          style: 'mesh',
          animated: true
        },
        overlayOpacity: 20,
        blurPx: 0,
        vignette: false,
        resolvedUrl: null,
        refreshing: false
      },
      lockscreen: {
        ...DEFAULT_WALLPAPER_CONFIG.lockscreen,
        mode: 'none',
        sameAsHomescreen: true,
        overlayOpacity: 55,
        blurPx: 12,
        vignette: true,
        resolvedUrl: null,
        refreshing: false
      },
      library: []
    }

    const effective = getEffectiveWallpaperSlot(state, 'lockscreen')
    expect(effective.mode).toBe('gradient')
    expect(effective.gradient.animated).toBe(true)
    expect(effective.gradient.colors).toEqual(['#0f0721', '#5b21b6', '#c026d3'])
    expect(effective.overlayOpacity).toBe(55)
    expect(effective.blurPx).toBe(12)
    expect(effective.vignette).toBe(true)
    expect(isWallpaperSlotActive(effective)).toBe(true)

    const inactive = { ...DEFAULT_WALLPAPER_CONFIG.homescreen, resolvedUrl: null, refreshing: false }
    expect(isWallpaperSlotActive(inactive)).toBe(false)
  })
})
