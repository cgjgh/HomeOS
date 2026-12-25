import { z } from 'zod'
import { AppSettingsSchema, type AppInfo } from './schemas'
import { TrustedHostEntrySchema } from './viewsSchemas'
import { WallpaperConfigSchema } from './wallpaperSchemas'
import { WeatherConfigSchema } from './weatherSchemas'
import { DisplayPowerConfigSchema } from './displayPowerSchemas'

export const BundledWallpaperAssetSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(1).max(100),
  dataBase64: z.string().min(1)
})
export type BundledWallpaperAsset = z.infer<typeof BundledWallpaperAssetSchema>

export const ConfigBundleSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string().min(1),
  appSettings: AppSettingsSchema,
  servicesYaml: z.string().min(1),
  trustedHosts: z.array(TrustedHostEntrySchema).default([]),
  wallpaperConfig: WallpaperConfigSchema.optional(),
  wallpaperAssets: z.array(BundledWallpaperAssetSchema).optional(),
  weatherConfig: WeatherConfigSchema.optional(),
  displayPowerConfig: DisplayPowerConfigSchema.optional()
})
export type ConfigBundle = z.infer<typeof ConfigBundleSchema>

export const ConfigBundleFileInputSchema = z
  .object({
    filePath: z.string().trim().min(1).optional()
  })
  .optional()
export type ConfigBundleFileInput = z.infer<typeof ConfigBundleFileInputSchema>

export interface ConfigBundleExportResult {
  canceled: boolean
  filePath?: string
}

export interface ConfigBundleImportResult {
  canceled: boolean
  filePath?: string
  importedServices: number
  importedTrustedHosts: number
  importedWallpapers?: number
}

export interface DiagnosticsExportResult {
  canceled: boolean
  filePath?: string
}

export interface DiagnosticsReport {
  appInfo: AppInfo
  electronVersion: string
  chromeVersion: string
  nodeVersion: string
  memoryUsageMb: {
    rss: number
    heapUsed: number
    heapTotal: number
  }
  warmViewCount: number
  lowMemoryMode?: boolean
  logFilePath: string
  recentLogs: string[]
}
