import { z } from 'zod'
import { isAllowedServiceUrl } from './servicesSchemas'

export function normalizeHostKey(urlOrHost: string): string {
  const trimmed = urlOrHost.trim()
  if (!trimmed) return ''
  try {
    const parsed = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`)
    return parsed.host.toLowerCase()
  } catch {
    return trimmed.toLowerCase()
  }
}

export function normalizeFingerprint(fingerprint: string): string {
  return fingerprint.trim().toLowerCase()
}

export function isSameOriginUrl(baseUrl: string, targetUrl: string): boolean {
  try {
    return new URL(baseUrl).origin === new URL(targetUrl).origin
  } catch {
    return false
  }
}

export const ViewBoundsSchema = z.object({
  x: z.number().finite().transform((n) => Math.max(0, Math.round(n))),
  y: z.number().finite().transform((n) => Math.max(0, Math.round(n))),
  width: z.number().finite().transform((n) => Math.max(0, Math.round(n))),
  height: z.number().finite().transform((n) => Math.max(0, Math.round(n)))
})
export type ViewBounds = z.infer<typeof ViewBoundsSchema>

export const ViewNavActionSchema = z.enum(['back', 'forward', 'reload', 'force-reload'])
export type ViewNavAction = z.infer<typeof ViewNavActionSchema>

export const ViewShowInputSchema = z.object({
  serviceId: z.string().trim().min(1),
  url: z
    .string()
    .trim()
    .refine(isAllowedServiceUrl, 'Must be a valid http:// or https:// URL'),
  bounds: ViewBoundsSchema,
  zoomFactor: z.number().finite().min(0.5).max(2.0).optional(),
  restrictToOrigin: z.boolean().optional()
})
export type ViewShowInput = z.infer<typeof ViewShowInputSchema>

export const ViewSetZoomInputSchema = z.object({
  serviceId: z.string().trim().min(1),
  zoomFactor: z
    .number()
    .finite()
    .min(0.5)
    .max(2.0)
    .transform((n) => Number(n.toFixed(2)))
})
export type ViewSetZoomInput = z.infer<typeof ViewSetZoomInputSchema>

export const ViewSetBoundsInputSchema = ViewBoundsSchema

export const ViewOverlayInputSchema = z.object({
  hidden: z.boolean()
})

export const ViewNavigateInputSchema = z.object({
  serviceId: z.string().trim().min(1),
  action: ViewNavActionSchema
})
export type ViewNavigateInput = z.infer<typeof ViewNavigateInputSchema>

export const ViewServiceIdInputSchema = z.object({
  serviceId: z.string().trim().min(1)
})

export interface ViewLoadError {
  code: number
  description: string
  url: string
}

export interface ViewCertError {
  url: string
  host: string
  error: string
  fingerprint: string
  issuerName: string
  validExpiry: number
}

export interface ViewState {
  serviceId: string
  url: string
  title: string
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
  error: ViewLoadError | null
  certError: ViewCertError | null
  zoomFactor: number
  crashed: boolean
  crashReason: string | null
  unresponsive: boolean
  blockedNavigationUrl?: string | null
}

export interface ViewPoolStatus {
  maxWarmViews: number
  activeServiceId: string | null
  overlayHidden: boolean
  warmServiceIds: string[]
}

export const TrustedHostEntrySchema = z.object({
  host: z.string().trim().min(1).transform(normalizeHostKey),
  fingerprint: z.string().trim().min(1).transform(normalizeFingerprint),
  addedAt: z.string().trim().min(1),
  label: z.string().trim().optional()
})
export type TrustedHostEntry = z.infer<typeof TrustedHostEntrySchema>

export const TlsTrustConfigSchema = z.object({
  hosts: z.array(TrustedHostEntrySchema).default([])
})
export type TlsTrustConfig = z.infer<typeof TlsTrustConfigSchema>

export const DEFAULT_TLS_TRUST_CONFIG: TlsTrustConfig = { hosts: [] }

export const TlsTrustHostInputSchema = z.object({
  host: z.string().trim().min(1, 'Host is required').transform(normalizeHostKey),
  fingerprint: z
    .string()
    .trim()
    .min(1, 'Certificate fingerprint is required')
    .transform(normalizeFingerprint),
  label: z.string().trim().optional()
})
export type TlsTrustHostInput = z.infer<typeof TlsTrustHostInputSchema>

export const TlsRevokeHostInputSchema = z.object({
  host: z.string().trim().min(1, 'Host is required').transform(normalizeHostKey)
})
export type TlsRevokeHostInput = z.infer<typeof TlsRevokeHostInputSchema>
