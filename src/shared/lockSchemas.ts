import { z } from 'zod'

export const LockScreenConfigSchema = z.object({
  isEnabled: z.boolean().default(false),
  timeoutMs: z.number().int().min(1000).max(86_400_000).default(300_000),
  lockOnSuspend: z.boolean().default(true),
  protectAdminActions: z.boolean().default(false),
  adminSessionTimeoutMs: z.number().int().min(0).max(3_600_000).default(300_000),
  pinPadMode: z.boolean().default(false),
  passwordHash: z.string().nullable().default(null)
})

export type LockScreenConfig = z.infer<typeof LockScreenConfigSchema>

export const DEFAULT_LOCK_SCREEN_CONFIG: LockScreenConfig = LockScreenConfigSchema.parse({})

export interface LockScreenPublicState {
  isEnabled: boolean
  hasPassword: boolean
  isLocked: boolean
  timeoutMs: number
  lockOnSuspend: boolean
  protectAdminActions: boolean
  adminSessionTimeoutMs: number
  adminUnlockedUntil: number | null
  pinPadMode: boolean
  failedAttempts: number
  lockoutUntil: number | null
}

export const UpdateLockSettingsInputSchema = z.object({
  isEnabled: z.boolean().optional(),
  timeoutMs: z.number().int().min(1000).max(86_400_000).optional(),
  lockOnSuspend: z.boolean().optional(),
  protectAdminActions: z.boolean().optional(),
  adminSessionTimeoutMs: z.number().int().min(0).max(3_600_000).optional(),
  pinPadMode: z.boolean().optional(),
  currentPassword: z.string().optional(),
  newPassword: z
    .string()
    .min(4, 'Password must be at least 4 characters')
    .max(128, 'Password must be at most 128 characters')
    .optional(),
  clearPassword: z.boolean().optional()
})

export type UpdateLockSettingsInput = z.infer<typeof UpdateLockSettingsInputSchema>

export const UnlockInputSchema = z.object({
  password: z.string().min(1, 'Password is required').max(128)
})

export type UnlockInput = z.infer<typeof UnlockInputSchema>

export interface UnlockResult {
  unlocked: boolean
  state: LockScreenPublicState
  error?: string
  retryAfterMs?: number
}
