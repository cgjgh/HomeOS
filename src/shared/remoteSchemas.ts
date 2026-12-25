import { z } from 'zod'
import type { AppInfo } from './schemas'
import type { LockScreenPublicState } from './lockSchemas'
import type { ServicesStats } from './servicesSchemas'
import type { SystemStats } from './systemSchemas'
import type { UpdaterState } from './updaterSchemas'
import type { ViewPoolStatus, ViewState } from './viewsSchemas'
import type { DisplayPowerPublicState } from './displayPowerSchemas'
import { WallpaperTargetSchema } from './wallpaperSchemas'

export const RemoteBindModeSchema = z.enum(['lan', 'localhost'])
export type RemoteBindMode = z.infer<typeof RemoteBindModeSchema>

export const RemoteTokenScopeSchema = z.enum(['kiosk', 'admin'])
export type RemoteTokenScope = z.infer<typeof RemoteTokenScopeSchema>

export const StoredRemoteSessionSchema = z.object({
  id: z.string().min(1),
  deviceName: z.string().min(1).max(80),
  tokenHash: z.string().min(1),
  csrfToken: z.string().min(1),
  createdAt: z.string().min(1),
  lastSeenAt: z.string().min(1),
  expiresAt: z.string().min(1)
})
export type StoredRemoteSession = z.infer<typeof StoredRemoteSessionSchema>

export const StoredRemoteApiTokenSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(64),
  scope: RemoteTokenScopeSchema,
  prefix: z.string().min(1).max(24),
  tokenHash: z.string().min(1),
  createdAt: z.string().min(1),
  lastUsedAt: z.string().nullable().default(null)
})
export type StoredRemoteApiToken = z.infer<typeof StoredRemoteApiTokenSchema>

export const RemoteAccessConfigSchema = z.object({
  enabled: z.boolean().default(false),
  port: z.number().int().min(1024).max(65535).default(8443),
  bindMode: RemoteBindModeSchema.default('lan'),
  sessions: z.array(StoredRemoteSessionSchema).default([]),
  apiTokens: z.array(StoredRemoteApiTokenSchema).default([])
})
export type RemoteAccessConfig = z.infer<typeof RemoteAccessConfigSchema>

export const DEFAULT_REMOTE_ACCESS_CONFIG: RemoteAccessConfig = RemoteAccessConfigSchema.parse({})

export interface RemotePairingPublicInfo {
  code: string
  pairUrl: string
  qrDataUrl: string
  expiresAt: string
}

export interface RemoteSessionSummary {
  id: string
  deviceName: string
  createdAt: string
  lastSeenAt: string
  expiresAt: string
}

export interface RemoteApiTokenSummary {
  id: string
  label: string
  scope: RemoteTokenScope
  prefix: string
  createdAt: string
  lastUsedAt: string | null
}

export interface RemoteAccessPublicState {
  enabled: boolean
  running: boolean
  port: number
  boundPort: number | null
  bindMode: RemoteBindMode
  urls: string[]
  certFingerprint: string | null
  lastError: string | null
  activePairing: RemotePairingPublicInfo | null
  sessions: RemoteSessionSummary[]
  apiTokens: RemoteApiTokenSummary[]
}

export interface CreatedRemoteApiTokenResult {
  token: string
  entry: RemoteApiTokenSummary
  state: RemoteAccessPublicState
}

export const UpdateRemoteAccessConfigInputSchema = z.object({
  enabled: z.boolean().optional(),
  port: z.number().int().min(1024).max(65535).optional(),
  bindMode: RemoteBindModeSchema.optional()
})
export type UpdateRemoteAccessConfigInput = z.infer<typeof UpdateRemoteAccessConfigInputSchema>

export const CreateRemoteTokenInputSchema = z.object({
  label: z.string().trim().min(1, 'Token label is required').max(64, 'Token label is too long'),
  scope: RemoteTokenScopeSchema
})
export type CreateRemoteTokenInput = z.infer<typeof CreateRemoteTokenInputSchema>

export const RevokeRemoteItemInputSchema = z.object({
  id: z.string().trim().min(1)
})
export type RevokeRemoteItemInput = z.infer<typeof RevokeRemoteItemInputSchema>

export const RemoteToastToneSchema = z.enum(['info', 'success', 'warning', 'danger'])
export type RemoteToastTone = z.infer<typeof RemoteToastToneSchema>

export const RemoteToastPayloadSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(80),
  message: z.string().trim().min(1).max(500),
  tone: RemoteToastToneSchema.default('info'),
  durationMs: z.number().int().min(1000).max(30000).default(8000)
})
export type RemoteToastPayload = z.infer<typeof RemoteToastPayloadSchema>

export const RemoteNotifyInputSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(80).default('Notification'),
  message: z.string().trim().min(1, 'Message is required').max(500),
  tone: RemoteToastToneSchema.default('info'),
  durationMs: z.number().int().min(1000).max(30000).default(8000)
})
export type RemoteNotifyInput = z.infer<typeof RemoteNotifyInputSchema>

export interface RemoteNavigateEvent {
  serviceId: string | null
}

export interface RemoteDataChangedEvent {
  scope: 'services' | 'settings' | 'tls' | 'all'
}

export const PairDeviceInputSchema = z.object({
  code: z.string().trim().min(4, 'Pairing code is required').max(32),
  deviceName: z
    .string()
    .trim()
    .min(1, 'Device name is required')
    .max(80, 'Device name is too long')
    .default('Phone')
})
export type PairDeviceInput = z.infer<typeof PairDeviceInputSchema>

export const RemoteOpenServiceInputSchema = z.object({
  serviceId: z.string().trim().min(1, 'serviceId is required')
})
export type RemoteOpenServiceInput = z.infer<typeof RemoteOpenServiceInputSchema>

export const RemoteReloadInputSchema = z
  .object({
    force: z.boolean().optional()
  })
  .optional()
export type RemoteReloadInput = z.infer<typeof RemoteReloadInputSchema>

export const RemotePowerActionInputSchema = z.object({
  action: z.enum(['reboot', 'shutdown', 'relaunch', 'quit'])
})
export type RemotePowerActionInput = z.infer<typeof RemotePowerActionInputSchema>

export const RemoteWallpaperUploadInputSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  dataBase64: z.string().min(1),
  target: WallpaperTargetSchema.optional()
})
export type RemoteWallpaperUploadInput = z.infer<typeof RemoteWallpaperUploadInputSchema>

export interface RemotePublicDeviceInfo {
  name: string
  hostname: string
  version: string
  platform: string
  arch: string
  certFingerprint: string | null
  adminProtected: boolean
}

export interface RemoteStatusSummary {
  appInfo: AppInfo
  hostname: string
  lockState: LockScreenPublicState
  poolStatus: ViewPoolStatus
  activeViewState: ViewState | null
  stats: SystemStats | null
  updaterState: UpdaterState
  servicesStats: ServicesStats
  displayPower?: DisplayPowerPublicState
}

export interface RemoteSessionInfo {
  sessionId: string
  deviceName: string
  expiresAt: string
  csrfToken: string
  adminProtected: boolean
}
