import { z } from 'zod'

export const ThemeModeSchema = z.enum(['dark', 'light', 'system'])
export type ThemeMode = z.infer<typeof ThemeModeSchema>

export const KeyboardScaleSchema = z.enum(['compact', 'normal', 'large'])
export type KeyboardScale = z.infer<typeof KeyboardScaleSchema>

export const AppSettingsSchema = z.object({
  showCursor: z.boolean().default(true),
  kioskMode: z.boolean().default(false),
  enableGpuAcceleration: z.boolean().default(true),
  reducedMotion: z.boolean().default(false),
  backupOnSave: z.boolean().default(true),
  theme: ThemeModeSchema.default('dark'),
  sidebarCollapsed: z.boolean().default(false),
  maxWarmViews: z.number().int().min(1).max(12).default(4),
  keyboardShowOnFocus: z.boolean().default(true),
  keyboardAutoHideOnBlur: z.boolean().default(true),
  keyboardAutoNumeric: z.boolean().default(true),
  keyboardScale: KeyboardScaleSchema.default('normal'),
  startupServiceId: z.string().nullable().default(null),
  enableHealthChecks: z.boolean().default(true),
  autoBrightness: z.boolean().default(false),
  autoCheckUpdates: z.boolean().default(true),
  allowPrereleaseUpdates: z.boolean().default(false)
})

export type AppSettings = z.infer<typeof AppSettingsSchema>

export const DEFAULT_APP_SETTINGS: AppSettings = AppSettingsSchema.parse({})

export const UpdateAppSettingsInputSchema = AppSettingsSchema.partial()
export type UpdateAppSettingsInput = z.infer<typeof UpdateAppSettingsInputSchema>

export const RestartReasonSchema = z.enum(['kioskMode', 'enableGpuAcceleration'])
export type RestartReason = z.infer<typeof RestartReasonSchema>

export const SettingsUpdateResultSchema = z.object({
  settings: AppSettingsSchema,
  requiresRestart: z.boolean(),
  restartReasons: z.array(RestartReasonSchema)
})
export type SettingsUpdateResult = z.infer<typeof SettingsUpdateResultSchema>

export const SettingsLoadResultSchema = z.object({
  settings: AppSettingsSchema,
  recovered: z.boolean(),
  recoveryMessage: z.string().optional()
})
export type SettingsLoadResult = z.infer<typeof SettingsLoadResultSchema>

export const AppInfoSchema = z.object({
  name: z.string(),
  version: z.string(),
  platform: z.string(),
  arch: z.string(),
  isElectron: z.literal(true),
  userDataPath: z.string(),
  isKiosk: z.boolean()
})
export type AppInfo = z.infer<typeof AppInfoSchema>

export interface IpcError {
  code: string
  message: string
  details?: unknown
}

export interface IpcSuccess<T> {
  ok: true
  data: T
}

export interface IpcFailure {
  ok: false
  error: IpcError
}

export type IpcResult<T> = IpcSuccess<T> | IpcFailure
