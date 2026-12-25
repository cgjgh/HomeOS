import { z } from 'zod'

export function isAllowedMqttBrokerUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim())
    const okProto =
      parsed.protocol === 'mqtt:' ||
      parsed.protocol === 'mqtts:' ||
      parsed.protocol === 'ws:' ||
      parsed.protocol === 'wss:'
    return okProto && Boolean(parsed.hostname)
  } catch {
    return false
  }
}

export function isValidMqttTopicPrefix(topic: string): boolean {
  const trimmed = topic.trim()
  if (!trimmed) return false
  if (trimmed.startsWith('/') || trimmed.endsWith('/') || trimmed.includes('//')) return false
  if (/[+#\s]/.test(trimmed)) return false
  return true
}

export const MqttConnectionStatusSchema = z.enum([
  'disabled',
  'disconnected',
  'connecting',
  'connected',
  'error'
])
export type MqttConnectionStatus = z.infer<typeof MqttConnectionStatusSchema>

export const MqttConfigSchema = z.object({
  enabled: z.boolean().default(false),
  brokerUrl: z
    .string()
    .trim()
    .default('')
    .refine(
      (v) => v === '' || isAllowedMqttBrokerUrl(v),
      'Must be a valid mqtt://, mqtts://, ws://, or wss:// URL'
    ),
  username: z.string().trim().max(128).default(''),
  password: z.string().max(256).default(''),
  clientId: z.string().trim().max(64).default(''),
  baseTopic: z
    .string()
    .trim()
    .max(128)
    .default('homeos')
    .refine((v) => isValidMqttTopicPrefix(v), 'Invalid MQTT base topic'),
  discoveryEnabled: z.boolean().default(true),
  discoveryPrefix: z
    .string()
    .trim()
    .max(64)
    .default('homeassistant')
    .refine((v) => isValidMqttTopicPrefix(v), 'Invalid discovery prefix'),
  publishIntervalSec: z.number().int().min(5).max(3600).default(30),
  allowPowerCommands: z.boolean().default(false),
  rejectUnauthorized: z.boolean().default(true)
})
export type MqttConfig = z.infer<typeof MqttConfigSchema>

export const DEFAULT_MQTT_CONFIG: MqttConfig = MqttConfigSchema.parse({})

export interface MqttPublicState {
  enabled: boolean
  brokerUrl: string
  username: string
  hasPassword: boolean
  clientId: string
  baseTopic: string
  discoveryEnabled: boolean
  discoveryPrefix: string
  publishIntervalSec: number
  allowPowerCommands: boolean
  rejectUnauthorized: boolean
  status: MqttConnectionStatus
  lastError: string | null
  lastConnectedAt: string | null
  lastPublishedAt: string | null
  deviceId: string
}

export const UpdateMqttConfigInputSchema = z.object({
  enabled: z.boolean().optional(),
  brokerUrl: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || isAllowedMqttBrokerUrl(v),
      'Must be a valid mqtt://, mqtts://, ws://, or wss:// URL'
    )
    .optional(),
  username: z.string().trim().max(128).optional(),
  password: z.string().max(256).optional(),
  clearPassword: z.boolean().optional(),
  clientId: z.string().trim().max(64).optional(),
  baseTopic: z
    .string()
    .trim()
    .max(128)
    .refine((v) => isValidMqttTopicPrefix(v), 'Invalid MQTT base topic')
    .optional(),
  discoveryEnabled: z.boolean().optional(),
  discoveryPrefix: z
    .string()
    .trim()
    .max(64)
    .refine((v) => isValidMqttTopicPrefix(v), 'Invalid discovery prefix')
    .optional(),
  publishIntervalSec: z.number().int().min(5).max(3600).optional(),
  allowPowerCommands: z.boolean().optional(),
  rejectUnauthorized: z.boolean().optional()
})
export type UpdateMqttConfigInput = z.infer<typeof UpdateMqttConfigInputSchema>
