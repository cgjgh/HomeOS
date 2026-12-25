import {
  ConfigBundleSchema,
  type BundledWallpaperAsset,
  type ConfigBundle
} from '@shared/diagnosticsSchemas'
import { type AppSettings } from '@shared/schemas'
import { type ServicesConfig } from '@shared/servicesSchemas'
import { type TrustedHostEntry } from '@shared/viewsSchemas'
import { type WallpaperConfig } from '@shared/wallpaperSchemas'
import { type WeatherConfig } from '@shared/weatherSchemas'
import { type DisplayPowerConfig } from '@shared/displayPowerSchemas'
import { validateServicesYaml } from '../services/servicesValidator'

export interface CreateConfigBundleInput {
  appSettings: AppSettings
  servicesYaml: string
  trustedHosts: TrustedHostEntry[]
  wallpaperConfig?: WallpaperConfig
  wallpaperAssets?: BundledWallpaperAsset[]
  weatherConfig?: WeatherConfig
  displayPowerConfig?: DisplayPowerConfig
  exportedAt?: string
}

export interface ParsedConfigBundle {
  appSettings: AppSettings
  servicesConfig: ServicesConfig
  servicesYaml: string
  trustedHosts: TrustedHostEntry[]
  wallpaperConfig?: WallpaperConfig
  wallpaperAssets?: BundledWallpaperAsset[]
  weatherConfig?: WeatherConfig
  displayPowerConfig?: DisplayPowerConfig
  exportedAt: string
}

export function createConfigBundle(input: CreateConfigBundleInput): ConfigBundle {
  return ConfigBundleSchema.parse({
    version: 1,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    appSettings: input.appSettings,
    servicesYaml: input.servicesYaml,
    trustedHosts: input.trustedHosts,
    ...(input.wallpaperConfig ? { wallpaperConfig: input.wallpaperConfig } : {}),
    ...(input.wallpaperAssets && input.wallpaperAssets.length > 0
      ? { wallpaperAssets: input.wallpaperAssets }
      : {}),
    ...(input.weatherConfig ? { weatherConfig: input.weatherConfig } : {}),
    ...(input.displayPowerConfig ? { displayPowerConfig: input.displayPowerConfig } : {})
  })
}

export function parseConfigBundle(rawJson: string): ParsedConfigBundle {
  let decoded: unknown
  try {
    decoded = JSON.parse(rawJson)
  } catch {
    throw new Error('Backup file is not valid JSON.')
  }

  const parsed = ConfigBundleSchema.safeParse(decoded)
  if (!parsed.success) {
    const first = parsed.error.issues[0]
    const path = first?.path.length ? `${first.path.join('.')}: ` : ''
    throw new Error(`Invalid backup bundle (${path}${first?.message ?? 'schema mismatch'}).`)
  }

  const yamlValidation = validateServicesYaml(parsed.data.servicesYaml)
  if (!yamlValidation.valid || !yamlValidation.data) {
    throw new Error(`Invalid services YAML in backup: ${yamlValidation.error ?? 'Unknown error'}`)
  }

  return {
    appSettings: parsed.data.appSettings,
    servicesConfig: yamlValidation.data,
    servicesYaml: parsed.data.servicesYaml,
    trustedHosts: parsed.data.trustedHosts,
    ...(parsed.data.wallpaperConfig ? { wallpaperConfig: parsed.data.wallpaperConfig } : {}),
    ...(parsed.data.wallpaperAssets ? { wallpaperAssets: parsed.data.wallpaperAssets } : {}),
    ...(parsed.data.weatherConfig ? { weatherConfig: parsed.data.weatherConfig } : {}),
    ...(parsed.data.displayPowerConfig ? { displayPowerConfig: parsed.data.displayPowerConfig } : {}),
    exportedAt: parsed.data.exportedAt
  }
}
