import { z } from 'zod'
import { AppSettingsSchema, type AppInfo } from './schemas'
import { TrustedHostEntrySchema } from './viewsSchemas'
import { WallpaperConfigSchema } from './wallpaperSchemas'
import { WeatherConfigSchema } from './weatherSchemas'

export const ConfigBundleSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string().min(1),
  appSettings: AppSettingsSchema,
  servicesYaml: z.string().min(1),
  trustedHosts: z.array(TrustedHostEntrySchema).default([]),
  wallpaperConfig: WallpaperConfigSchema.optional(),
  weatherConfig: WeatherConfigSchema.optional()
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
