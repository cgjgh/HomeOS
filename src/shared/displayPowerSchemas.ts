import { z } from 'zod'

export const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/

export const DisplayPowerStageSchema = z.enum(['active', 'dimmed', 'screensaver', 'blanked'])
export type DisplayPowerStage = z.infer<typeof DisplayPowerStageSchema>

export const ScreensaverModeSchema = z.enum(['clock', 'photo-frame', 'minimal'])
export type ScreensaverMode = z.infer<typeof ScreensaverModeSchema>

export const NightScheduleActionSchema = z.enum(['dim', 'screensaver', 'blank'])
export type NightScheduleAction = z.infer<typeof NightScheduleActionSchema>

export const DisplayPowerConfigSchema = z.object({
  enabled: z.boolean().default(false),
  dimAfterMs: z.number().int().min(0).max(86_400_000).default(120_000),
  dimBrightnessPercent: z.number().int().min(5).max(80).default(20),
  screensaverAfterMs: z.number().int().min(0).max(86_400_000).default(300_000),
  screensaverMode: ScreensaverModeSchema.default('clock'),
  screensaverShowClock: z.boolean().default(true),
  screensaverShowWeather: z.boolean().default(true),
  screensaverBurnInShift: z.boolean().default(true),
  screensaverPhotoIntervalSec: z.number().int().min(10).max(3600).default(30),
  blankAfterMs: z.number().int().min(0).max(86_400_000).default(900_000),
  nightScheduleEnabled: z.boolean().default(false),
  nightStartTime: z.string().regex(HHMM_REGEX, 'Use HH:MM (24-hour) format').default('23:00'),
  nightEndTime: z.string().regex(HHMM_REGEX, 'Use HH:MM (24-hour) format').default('07:00'),
  nightAction: NightScheduleActionSchema.default('blank'),
  nightBrightnessPercent: z.number().int().min(1).max(50).default(10)
})
export type DisplayPowerConfig = z.infer<typeof DisplayPowerConfigSchema>

export const DEFAULT_DISPLAY_POWER_CONFIG: DisplayPowerConfig = DisplayPowerConfigSchema.parse({})

export const UpdateDisplayPowerConfigInputSchema = DisplayPowerConfigSchema.partial()
export type UpdateDisplayPowerConfigInput = z.infer<typeof UpdateDisplayPowerConfigInputSchema>

export interface DisplayPowerPublicState extends DisplayPowerConfig {
  stage: DisplayPowerStage
  inNightSchedule: boolean
  nightWakeOverride: boolean
  softwareDimOpacity: number
  restoreBrightnessPercent: number | null
}

function parseHhMmToMinutes(value: string): number | null {
  const match = HHMM_REGEX.exec(value.trim())
  if (!match) return null
  const hours = Number.parseInt(match[1], 10)
  const minutes = Number.parseInt(match[2], 10)
  return hours * 60 + minutes
}

export function isWithinNightSchedule(date: Date, startTime: string, endTime: string): boolean {
  const startMin = parseHhMmToMinutes(startTime)
  const endMin = parseHhMmToMinutes(endTime)
  if (startMin === null || endMin === null || startMin === endMin) {
    return false
  }
  const cur = date.getHours() * 60 + date.getMinutes()
  if (startMin < endMin) {
    return cur >= startMin && cur < endMin
  }
  return cur >= startMin || cur < endMin
}

export function formatIdleDurationLabel(ms: number): string {
  if (ms <= 0) return 'Off'
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`
  if (ms % 3_600_000 === 0) {
    const hours = ms / 3_600_000
    return hours === 1 ? '1 hour' : `${hours} hours`
  }
  const minutes = Math.round(ms / 60_000)
  return minutes === 1 ? '1 min' : `${minutes} min`
}
