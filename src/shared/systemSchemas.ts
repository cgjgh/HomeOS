import { z } from 'zod'

const IPV4_OCTET = '(?:0|[1-9]\\d?|1\\d\\d|2[0-4]\\d|25[0-5])'
const IPV4_REGEX = new RegExp(`^${IPV4_OCTET}\\.${IPV4_OCTET}\\.${IPV4_OCTET}\\.${IPV4_OCTET}$`)
const SAFE_IFACE_REGEX = /^[a-zA-Z0-9 _.:()-]{1,64}$/

export function isValidIpv4(ip: string): boolean {
  return IPV4_REGEX.test(ip.trim())
}

export function subnetMaskToCidr(mask: string): number {
  const trimmed = mask.trim()
  if (!isValidIpv4(trimmed)) {
    throw new Error(`Invalid IPv4 subnet mask "${mask}"`)
  }
  const binary = trimmed
    .split('.')
    .map((octet) => Number(octet).toString(2).padStart(8, '0'))
    .join('')

  if (!/^1*0*$/.test(binary)) {
    throw new Error(`Subnet mask "${mask}" is not contiguous`)
  }
  return binary.indexOf('0') === -1 ? 32 : binary.indexOf('0')
}

export function isValidSubnetMask(mask: string): boolean {
  try {
    subnetMaskToCidr(mask)
    return true
  } catch {
    return false
  }
}

export function parseDnsList(dns: string): string[] | null {
  const trimmed = dns.trim()
  if (!trimmed) return []
  const parts = trimmed
    .split(/[\s,;]+/)
    .map((p) => p.trim())
    .filter(Boolean)
  for (const part of parts) {
    if (!isValidIpv4(part)) return null
  }
  return parts
}

export function isValidDnsList(dns: string): boolean {
  return parseDnsList(dns) !== null
}

export function isSafeInterfaceName(name: string): boolean {
  return SAFE_IFACE_REGEX.test(name.trim())
}

export function isSafeNetworkText(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return false
  }
  return true
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function dbmToSignalPercent(dbm: number): number {
  if (!Number.isFinite(dbm)) return 0
  return Math.max(0, Math.min(100, Math.round(2 * (dbm + 100))))
}

export interface SystemStats {
  cpu: {
    usagePercent: number
    loadAvg1m: number
    temperatureC: number | null
  } | null
  memory: {
    totalBytes: number
    usedBytes: number
    freeBytes: number
    usagePercent: number
  } | null
  storage: {
    mount: string
    sizeBytes: number
    usedBytes: number
    freeBytes: number
    usagePercent: number
  } | null
  network: {
    iface: string
    ip4: string | null
    ssid: string | null
    signalPercent: number | null
    rxBytesPerSec: number
    txBytesPerSec: number
  } | null
  uptimeSeconds: number | null
  timestamp: number
}

export interface IpConfig {
  mode: 'dhcp' | 'static'
  ipAddress: string
  subnetMask: string
  gateway: string
  dns: string
}

export interface NetworkInterfaceInfo {
  name: string
  type: 'wifi' | 'ethernet'
  mac: string
  status: 'connected' | 'disconnected' | 'unplugged'
  isDefault: boolean
  connectedSsid: string | null
  signalPercent: number
  ipConfig: IpConfig
}

export interface WifiNetworkInfo {
  ssid: string
  bssid: string
  security: string
  channel: number
  signalPercent: number
}

const SafeInterfaceSchema = z
  .string()
  .trim()
  .refine(isSafeInterfaceName, 'Invalid network interface name')

export const ScanWifiInputSchema = z
  .object({
    iface: SafeInterfaceSchema.optional()
  })
  .optional()
export type ScanWifiInput = z.infer<typeof ScanWifiInputSchema>

export const ConnectWifiInputSchema = z.object({
  iface: SafeInterfaceSchema,
  ssid: z
    .string()
    .min(1, 'SSID is required')
    .max(64, 'SSID is too long')
    .refine(isSafeNetworkText, 'SSID contains invalid control characters'),
  password: z
    .string()
    .max(128, 'Password is too long')
    .refine(isSafeNetworkText, 'Password contains invalid control characters')
    .optional(),
  isHidden: z.boolean().default(false),
  security: z
    .string()
    .max(64, 'Security label is too long')
    .refine(isSafeNetworkText, 'Security contains invalid control characters')
    .optional()
})
export type ConnectWifiInput = z.infer<typeof ConnectWifiInputSchema>

export const DisconnectWifiInputSchema = z.object({
  iface: SafeInterfaceSchema
})
export type DisconnectWifiInput = z.infer<typeof DisconnectWifiInputSchema>

export const ApplyIpConfigInputSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('dhcp'),
    iface: SafeInterfaceSchema
  }),
  z.object({
    mode: z.literal('static'),
    iface: SafeInterfaceSchema,
    ipAddress: z.string().trim().refine(isValidIpv4, 'Invalid IPv4 address'),
    subnetMask: z.string().trim().refine(isValidSubnetMask, 'Invalid contiguous IPv4 subnet mask'),
    gateway: z
      .string()
      .trim()
      .refine((v) => v === '' || isValidIpv4(v), 'Invalid IPv4 gateway address')
      .default(''),
    dns: z
      .string()
      .trim()
      .refine(isValidDnsList, 'DNS must be comma-separated IPv4 addresses')
      .default('')
  })
])
export type ApplyIpConfigInput = z.infer<typeof ApplyIpConfigInputSchema>

export const PowerActionSchema = z.enum(['reboot', 'shutdown'])
export type PowerAction = z.infer<typeof PowerActionSchema>

export const PowerActionInputSchema = z.object({
  action: PowerActionSchema
})
export type PowerActionInput = z.infer<typeof PowerActionInputSchema>

export interface PowerActionResult {
  action: PowerAction
  dryRun: boolean
  message: string
}

export interface AmbientLightState {
  supported: boolean
  lux: number | null
}

export interface HardwareControlsState {
  brightness: {
    supported: boolean
    percent: number | null
  }
  ambientLight: AmbientLightState
  volume: {
    supported: boolean
    percent: number | null
    muted: boolean
  }
  blankSupported: boolean
}

export const SetBrightnessInputSchema = z.object({
  percent: z.number().finite().min(0).max(100).transform((n) => Math.round(n))
})
export type SetBrightnessInput = z.infer<typeof SetBrightnessInputSchema>

export const SetVolumeInputSchema = z.object({
  percent: z.number().finite().min(0).max(100).transform((n) => Math.round(n))
})
export type SetVolumeInput = z.infer<typeof SetVolumeInputSchema>

export const SetMutedInputSchema = z.object({
  muted: z.boolean()
})
export type SetMutedInput = z.infer<typeof SetMutedInputSchema>

export interface BlankScreenResult {
  dryRun: boolean
  message: string
}
