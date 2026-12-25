import { z } from 'zod'
import { getWallpaperPreset } from './wallpaperPresets'

export const WALLPAPER_MEDIA_SCHEME = 'homeos-media'
export const WALLPAPER_FILENAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/

export const WallpaperTargetSchema = z.enum(['homescreen', 'lockscreen'])
export type WallpaperTarget = z.infer<typeof WallpaperTargetSchema>

export const WallpaperModeSchema = z.enum(['none', 'preset', 'gradient', 'local', 'online'])
export type WallpaperMode = z.infer<typeof WallpaperModeSchema>

export const WallpaperFitSchema = z.enum(['cover', 'contain', 'fill'])
export type WallpaperFit = z.infer<typeof WallpaperFitSchema>

export const WallpaperGradientStyleSchema = z.enum(['mesh', 'linear', 'radial'])
export type WallpaperGradientStyle = z.infer<typeof WallpaperGradientStyleSchema>

export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/

export const WallpaperGradientConfigSchema = z.object({
  colors: z
    .array(z.string().regex(HEX_COLOR_REGEX))
    .min(2)
    .max(4)
    .default(['#0b132b', '#1d4ed8', '#38bdf8']),
  angle: z.number().min(0).max(360).default(135),
  style: WallpaperGradientStyleSchema.default('mesh'),
  animated: z.boolean().default(false)
})
export type WallpaperGradientConfig = z.infer<typeof WallpaperGradientConfigSchema>

export const OnlineWallpaperProviderSchema = z.enum([
  'bing',
  'picsum',
  'wikimedia',
  'nasa',
  'custom-url'
])
export type OnlineWallpaperProvider = z.infer<typeof OnlineWallpaperProviderSchema>

export const WallpaperRefreshIntervalSchema = z.enum(['manual', '15m', '1h', '6h', '24h'])
export type WallpaperRefreshInterval = z.infer<typeof WallpaperRefreshIntervalSchema>

export const WALLPAPER_REFRESH_INTERVAL_MS: Record<WallpaperRefreshInterval, number | null> = {
  manual: null,
  '15m': 900_000,
  '1h': 3_600_000,
  '6h': 21_600_000,
  '24h': 86_400_000
}

export const LocalWallpaperEntrySchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(160),
  fileName: z.string().regex(WALLPAPER_FILENAME_REGEX),
  mimeType: z.string().min(1).max(64),
  sizeBytes: z.number().int().nonnegative(),
  addedAt: z.string().min(1)
})
export type LocalWallpaperEntry = z.infer<typeof LocalWallpaperEntrySchema>

export const WallpaperSlotConfigSchema = z.object({
  mode: WallpaperModeSchema.default('none'),
  presetId: z.string().nullable().default(null),
  gradient: WallpaperGradientConfigSchema.default({}),
  localId: z.string().nullable().default(null),
  onlineProvider: OnlineWallpaperProviderSchema.default('bing'),
  customUrl: z.string().max(2048).default(''),
  refreshInterval: WallpaperRefreshIntervalSchema.default('24h'),
  fit: WallpaperFitSchema.default('cover'),
  overlayOpacity: z.number().min(0).max(85).default(35),
  blurPx: z.number().min(0).max(24).default(0),
  vignette: z.boolean().default(false),
  cachedFileName: z.string().regex(WALLPAPER_FILENAME_REGEX).nullable().default(null),
  lastUpdatedAt: z.string().nullable().default(null),
  attribution: z.string().nullable().default(null),
  sourceUrl: z.string().nullable().default(null),
  lastError: z.string().nullable().default(null)
})
export type WallpaperSlotConfig = z.infer<typeof WallpaperSlotConfigSchema>

export const LockscreenWallpaperConfigSchema = WallpaperSlotConfigSchema.extend({
  sameAsHomescreen: z.boolean().default(false)
})
export type LockscreenWallpaperConfig = z.infer<typeof LockscreenWallpaperConfigSchema>

export const WallpaperConfigSchema = z.object({
  homescreen: WallpaperSlotConfigSchema.default({}),
  lockscreen: LockscreenWallpaperConfigSchema.default({
    overlayOpacity: 45,
    blurPx: 6,
    sameAsHomescreen: false
  }),
  library: z.array(LocalWallpaperEntrySchema).default([])
})
export type WallpaperConfig = z.infer<typeof WallpaperConfigSchema>

export const DEFAULT_WALLPAPER_CONFIG: WallpaperConfig = WallpaperConfigSchema.parse({})

export const UpdateWallpaperSlotInputSchema = z.object({
  target: WallpaperTargetSchema,
  mode: WallpaperModeSchema.optional(),
  presetId: z.string().nullable().optional(),
  gradient: WallpaperGradientConfigSchema.optional(),
  localId: z.string().nullable().optional(),
  onlineProvider: OnlineWallpaperProviderSchema.optional(),
  customUrl: z.string().max(2048).optional(),
  refreshInterval: WallpaperRefreshIntervalSchema.optional(),
  fit: WallpaperFitSchema.optional(),
  overlayOpacity: z.number().min(0).max(85).optional(),
  blurPx: z.number().min(0).max(24).optional(),
  vignette: z.boolean().optional(),
  sameAsHomescreen: z.boolean().optional()
})
export type UpdateWallpaperSlotInput = z.infer<typeof UpdateWallpaperSlotInputSchema>

export const ImportWallpaperImageInputSchema = z
  .object({
    target: WallpaperTargetSchema.optional(),
    filePath: z.string().trim().min(1).optional()
  })
  .optional()
export type ImportWallpaperImageInput = z.infer<typeof ImportWallpaperImageInputSchema>

export const DeleteWallpaperImageInputSchema = z.object({
  id: z.string().min(1).max(128)
})
export type DeleteWallpaperImageInput = z.infer<typeof DeleteWallpaperImageInputSchema>

export const RefreshOnlineWallpaperInputSchema = z.object({
  target: WallpaperTargetSchema
})
export type RefreshOnlineWallpaperInput = z.infer<typeof RefreshOnlineWallpaperInputSchema>

export interface ResolvedWallpaperSlot extends WallpaperSlotConfig {
  resolvedUrl: string | null
  refreshing: boolean
}

export interface ResolvedLockscreenSlot extends ResolvedWallpaperSlot {
  sameAsHomescreen: boolean
}

export interface LocalWallpaperView extends LocalWallpaperEntry {
  url: string
}

export interface WallpaperPublicState {
  homescreen: ResolvedWallpaperSlot
  lockscreen: ResolvedLockscreenSlot
  library: LocalWallpaperView[]
}

export interface ImportWallpaperImageResult {
  canceled: boolean
  entry?: LocalWallpaperView
  state: WallpaperPublicState
}

export function buildWallpaperMediaUrl(
  fileName: string,
  version?: number | string | null
): string {
  const base = `${WALLPAPER_MEDIA_SCHEME}://wallpapers/${encodeURIComponent(fileName)}`
  if (version === null || version === undefined || version === '') {
    return base
  }
  return `${base}?v=${encodeURIComponent(String(version))}`
}

export function validateCustomWallpaperUrl(
  rawUrl: string
): { valid: boolean; normalizedUrl?: string; error?: string } {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return { valid: false, error: 'Enter an http:// or https:// image or JSON feed URL.' }
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { valid: false, error: 'Enter a valid URL (e.g. https://example.com/wallpaper.jpg).' }
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only http:// and https:// URLs are allowed.' }
  }

  return { valid: true, normalizedUrl: parsed.toString() }
}

export function getEffectiveWallpaperSlot(
  state: Pick<WallpaperPublicState, 'homescreen' | 'lockscreen'>,
  target: WallpaperTarget
): ResolvedWallpaperSlot {
  if (target === 'lockscreen' && state.lockscreen.sameAsHomescreen) {
    return {
      ...state.homescreen,
      overlayOpacity: state.lockscreen.overlayOpacity,
      blurPx: state.lockscreen.blurPx,
      vignette: state.lockscreen.vignette
    }
  }
  return state[target]
}

export function isWallpaperSlotActive(slot: ResolvedWallpaperSlot): boolean {
  if (slot.mode === 'preset') {
    return Boolean(getWallpaperPreset(slot.presetId))
  }
  if (slot.mode === 'gradient') {
    return slot.gradient.colors.length >= 2
  }
  if (slot.mode === 'local' || slot.mode === 'online') {
    return Boolean(slot.resolvedUrl)
  }
  return false
}
