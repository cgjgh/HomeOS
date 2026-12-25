import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as https from 'node:https'
import * as os from 'node:os'
import * as path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import QRCode from 'qrcode'
import {
  DEFAULT_REMOTE_ACCESS_CONFIG,
  PairDeviceInputSchema,
  RemoteAccessConfigSchema,
  RemoteNotifyInputSchema,
  RemoteOpenServiceInputSchema,
  RemotePowerActionInputSchema,
  RemoteReloadInputSchema,
  RemoteWallpaperUploadInputSchema,
  type CreatedRemoteApiTokenResult,
  type CreateRemoteTokenInput,
  type RemoteAccessConfig,
  type RemoteAccessPublicState,
  type RemoteApiTokenSummary,
  type RemotePublicDeviceInfo,
  type RemoteSessionInfo,
  type RemoteSessionSummary,
  type RemoteTokenScope,
  type StoredRemoteApiToken,
  type StoredRemoteSession,
  type UpdateRemoteAccessConfigInput
} from '@shared/remoteSchemas'
import { UnlockInputSchema } from '@shared/lockSchemas'
import {
  ServicesSaveInputSchema,
  ServicesValidateYamlInputSchema
} from '@shared/servicesSchemas'
import {
  ApplyIpConfigInputSchema,
  ConnectWifiInputSchema,
  DisconnectWifiInputSchema,
  ScanWifiInputSchema,
  SetBrightnessInputSchema,
  SetMutedInputSchema,
  SetVolumeInputSchema
} from '@shared/systemSchemas'
import { ViewServiceIdInputSchema } from '@shared/viewsSchemas'
import { ConfigStore } from '../config/configStore'
import type { LockScreenController } from '../security/lockScreenController'
import { RemoteControlError, type KioskControlFacade } from './kioskControlFacade'
import {
  ensureDeviceCertificates,
  listLocalIpv4Addresses,
  sanitizeMdnsHostname,
  type DeviceCertificates
} from './tlsCertManager'

const SESSION_COOKIE_NAME = 'homeos_session'
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000
const PAIRING_TTL_MS = 5 * 60 * 1000
const RATE_LIMIT_MAX_ATTEMPTS = 5
const RATE_LIMIT_WINDOW_MS = 60_000
const DEFAULT_JSON_BODY_LIMIT = 2 * 1024 * 1024
const UPLOAD_JSON_BODY_LIMIT = 18 * 1024 * 1024
const BACKUP_JSON_BODY_LIMIT = 22 * 1024 * 1024
const PAIRING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
}

interface ActivePairing {
  code: string
  pairUrl: string
  qrDataUrl: string
  expiresAtMs: number
  expiresAt: string
}

type AuthContext =
  | { kind: 'session'; session: StoredRemoteSession }
  | { kind: 'token'; token: StoredRemoteApiToken }

interface RateLimitBucket {
  failures: number
  resetAt: number
}

export interface RemoteAccessManagerOptions {
  userDataDir: string
  facade: KioskControlFacade
  lockScreenController: LockScreenController
  companionDir?: string
  isTestMode?: boolean
  shouldBackup?: () => boolean
  now?: () => number
  onStateChanged?: (state: RemoteAccessPublicState) => void
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'))
}

function generatePairingCode(length = 6): string {
  const bytes = crypto.randomBytes(length)
  let out = ''
  for (let i = 0; i < length; i++) {
    out += PAIRING_ALPHABET[bytes[i] % PAIRING_ALPHABET.length]
  }
  return out
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!cookieHeader) return out
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const key = part.slice(0, idx).trim()
    const val = part.slice(idx + 1).trim()
    if (key) out[key] = decodeURIComponent(val)
  }
  return out
}

function readHeaderString(req: IncomingMessage, name: string): string | undefined {
  const raw = req.headers[name.toLowerCase()]
  if (Array.isArray(raw)) return raw[0]
  return raw
}

function setSecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  const body = JSON.stringify(payload)
  setSecurityHeaders(res)
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Length', Buffer.byteLength(body, 'utf8'))
  res.end(body)
}

function sendError(res: ServerResponse, statusCode: number, code: string, message: string): void {
  sendJson(res, statusCode, { ok: false, error: { code, message } })
}

async function readRawBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let total = 0
    let done = false

    req.on('data', (chunk: Buffer) => {
      if (done) return
      total += chunk.length
      if (total > maxBytes) {
        done = true
        req.destroy()
        reject(new RemoteControlError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.'))
        return
      }
      chunks.push(chunk)
    })

    req.on('end', () => {
      if (done) return
      done = true
      resolve(Buffer.concat(chunks).toString('utf8'))
    })

    req.on('error', (err) => {
      if (done) return
      done = true
      reject(err)
    })
  })
}

async function readJsonBody(req: IncomingMessage, maxBytes = DEFAULT_JSON_BODY_LIMIT): Promise<unknown> {
  const raw = await readRawBody(req, maxBytes)
  if (!raw.trim()) return {}
  try {
    return JSON.parse(raw)
  } catch {
    throw new RemoteControlError(400, 'INVALID_JSON', 'Request body must be valid JSON.')
  }
}

export class RemoteAccessManager {
  private readonly store: ConfigStore<RemoteAccessConfig>
  private readonly certsDir: string
  private readonly facade: KioskControlFacade
  private readonly lockScreenController: LockScreenController
  private readonly companionDir: string
  private readonly isTestMode: boolean
  private readonly shouldBackup: () => boolean
  private readonly now: () => number
  private readonly onStateChanged?: (state: RemoteAccessPublicState) => void
  private readonly onLog?: (level: 'info' | 'warn' | 'error', message: string) => void

  private config: RemoteAccessConfig = structuredClone(DEFAULT_REMOTE_ACCESS_CONFIG)
  private server: https.Server | null = null
  private boundPort: number | null = null
  private certs: DeviceCertificates | null = null
  private lastError: string | null = null
  private activePairing: ActivePairing | null = null
  private pairingExpiryTimer: ReturnType<typeof setTimeout> | null = null
  private readonly rateLimits = new Map<string, RateLimitBucket>()

  constructor(options: RemoteAccessManagerOptions) {
    this.store = new ConfigStore<RemoteAccessConfig>({
      filePath: path.join(options.userDataDir, 'config', 'remote-access.json'),
      format: 'json',
      schema: RemoteAccessConfigSchema,
      defaults: DEFAULT_REMOTE_ACCESS_CONFIG,
      maxBackups: 10
    })
    this.certsDir = path.join(options.userDataDir, 'certs')
    this.facade = options.facade
    this.lockScreenController = options.lockScreenController
    this.companionDir = options.companionDir ?? path.join(__dirname, '../companion')
    this.isTestMode = options.isTestMode ?? false
    this.shouldBackup = options.shouldBackup ?? (() => true)
    this.now = options.now ?? (() => Date.now())
    this.onStateChanged = options.onStateChanged
    this.onLog = options.onLog
  }

  public async load(): Promise<RemoteAccessPublicState> {
    const loaded = this.store.load()
    this.config = loaded.data
    this.pruneExpiredSessions()
    if (this.config.enabled && !this.isTestMode) {
      await this.startServer()
    }
    return this.getPublicState()
  }

  public getPublicState(): RemoteAccessPublicState {
    this.pruneExpiredPairing()
    this.pruneExpiredSessions()
    const effectivePort = this.boundPort ?? this.config.port
    const urls = this.server ? this.buildAccessUrls(effectivePort) : []
    return {
      enabled: this.config.enabled,
      running: Boolean(this.server),
      port: this.config.port,
      boundPort: this.boundPort,
      bindMode: this.config.bindMode,
      urls,
      certFingerprint: this.certs?.fingerprint ?? null,
      lastError: this.lastError,
      activePairing: this.activePairing
        ? {
            code: this.activePairing.code,
            pairUrl: this.activePairing.pairUrl,
            qrDataUrl: this.activePairing.qrDataUrl,
            expiresAt: this.activePairing.expiresAt
          }
        : null,
      sessions: this.config.sessions.map(toSessionSummary),
      apiTokens: this.config.apiTokens.map(toTokenSummary)
    }
  }

  public async updateConfig(
    input: UpdateRemoteAccessConfigInput,
    options?: { overrideListenPort?: number }
  ): Promise<RemoteAccessPublicState> {
    const prevEnabled = this.config.enabled
    const prevPort = this.config.port
    const prevBindMode = this.config.bindMode

    this.config = {
      ...this.config,
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      ...(input.port !== undefined ? { port: input.port } : {}),
      ...(input.bindMode !== undefined ? { bindMode: input.bindMode } : {})
    }
    this.persistConfig()

    const needsRestart =
      this.config.enabled &&
      (!prevEnabled ||
        !this.server ||
        this.config.port !== prevPort ||
        this.config.bindMode !== prevBindMode)

    if (!this.config.enabled) {
      this.cancelPairingInternal()
      await this.stopServer()
      this.lastError = null
      this.onLog?.('info', 'Remote access HTTPS server disabled')
    } else if (needsRestart) {
      await this.stopServer()
      await this.startServer(options?.overrideListenPort)
    }

    return this.emitState()
  }

  public async startPairing(): Promise<RemoteAccessPublicState> {
    if (!this.server || !this.boundPort) {
      throw new Error('Enable and start Remote Access before pairing a device.')
    }

    this.clearPairingTimer()
    const code = generatePairingCode(6)
    const expiresAtMs = this.now() + PAIRING_TTL_MS
    const expiresAt = new Date(expiresAtMs).toISOString()
    const urls = this.buildAccessUrls(this.boundPort)
    const primaryUrl = urls[0] ?? `https://127.0.0.1:${this.boundPort}`
    const pairUrl = `${primaryUrl}/#pair=${code}`
    const qrDataUrl = await QRCode.toDataURL(pairUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M'
    })

    this.activePairing = { code, pairUrl, qrDataUrl, expiresAtMs, expiresAt }
    this.pairingExpiryTimer = setTimeout(() => {
      this.pairingExpiryTimer = null
      this.activePairing = null
      this.emitState()
    }, PAIRING_TTL_MS)
    this.pairingExpiryTimer.unref?.()

    this.onLog?.('info', 'Generated new remote access pairing QR code (expires in 5m)')
    return this.emitState()
  }

  public cancelPairing(): RemoteAccessPublicState {
    this.cancelPairingInternal()
    return this.emitState()
  }

  public revokeSession(id: string): RemoteAccessPublicState {
    const before = this.config.sessions.length
    this.config.sessions = this.config.sessions.filter((s) => s.id !== id)
    if (this.config.sessions.length !== before) {
      this.persistConfig()
      this.onLog?.('info', `Revoked remote companion session "${id}"`)
    }
    return this.emitState()
  }

  public revokeAllSessions(): RemoteAccessPublicState {
    if (this.config.sessions.length > 0) {
      this.config.sessions = []
      this.persistConfig()
      this.onLog?.('info', 'Revoked all remote companion sessions')
    }
    return this.emitState()
  }

  public createApiToken(input: CreateRemoteTokenInput): CreatedRemoteApiTokenResult {
    const rawSecret = `hos_${crypto.randomBytes(24).toString('base64url')}`
    const prefix = `${rawSecret.slice(0, 12)}…`
    const stored: StoredRemoteApiToken = {
      id: `tok-${crypto.randomBytes(6).toString('hex')}`,
      label: input.label.trim(),
      scope: input.scope,
      prefix,
      tokenHash: sha256Hex(rawSecret),
      createdAt: new Date(this.now()).toISOString(),
      lastUsedAt: null
    }
    this.config.apiTokens = [stored, ...this.config.apiTokens]
    this.persistConfig()
    this.onLog?.('info', `Created remote API token "${stored.label}" (scope=${stored.scope})`)
    return {
      token: rawSecret,
      entry: toTokenSummary(stored),
      state: this.emitState()
    }
  }

  public revokeApiToken(id: string): RemoteAccessPublicState {
    const before = this.config.apiTokens.length
    this.config.apiTokens = this.config.apiTokens.filter((t) => t.id !== id)
    if (this.config.apiTokens.length !== before) {
      this.persistConfig()
      this.onLog?.('info', `Revoked remote API token "${id}"`)
    }
    return this.emitState()
  }

  public getCaCertificatePem(): string | null {
    return this.certs?.caCertPem ?? null
  }

  public async dispose(): Promise<void> {
    this.cancelPairingInternal()
    await this.stopServer()
  }

  private async startServer(overrideListenPort?: number): Promise<void> {
    try {
      const certs = ensureDeviceCertificates(this.certsDir)
      this.certs = certs
      const host = this.config.bindMode === 'localhost' ? '127.0.0.1' : '0.0.0.0'
      const listenPort = overrideListenPort ?? this.config.port

      const server = https.createServer(
        {
          key: certs.keyPem,
          cert: certs.certPem
        },
        (req, res) => {
          void this.handleRequest(req, res).catch((err: unknown) => {
            if (res.headersSent) {
              res.end()
              return
            }
            if (err instanceof RemoteControlError) {
              sendError(res, err.statusCode, err.code, err.message)
              return
            }
            const message = err instanceof Error ? err.message : 'Internal server error.'
            this.onLog?.('error', `Remote API error: ${message}`)
            sendError(res, 500, 'INTERNAL_ERROR', message)
          })
        }
      )

      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(listenPort, host, () => {
          server.removeListener('error', reject)
          resolve()
        })
      })

      const addr = server.address() as AddressInfo | null
      this.server = server
      this.boundPort = addr?.port ?? listenPort
      this.lastError = null
      this.onLog?.(
        'info',
        `Remote access HTTPS server listening on https://${host}:${this.boundPort} (mode=${this.config.bindMode})`
      )
    } catch (err) {
      this.server = null
      this.boundPort = null
      this.lastError = err instanceof Error ? err.message : 'Failed to start HTTPS server.'
      this.onLog?.('error', `Failed to start remote access HTTPS server: ${this.lastError}`)
    }
  }

  private async stopServer(): Promise<void> {
    if (!this.server) return
    const current = this.server
    this.server = null
    this.boundPort = null
    await new Promise<void>((resolve) => {
      current.close(() => resolve())
      current.closeAllConnections?.()
    })
  }

  private buildAccessUrls(port: number): string[] {
    if (this.config.bindMode === 'localhost') {
      return [`https://127.0.0.1:${port}`]
    }
    const ips = listLocalIpv4Addresses().filter((ip) => ip !== '127.0.0.1')
    const hostSlug = sanitizeMdnsHostname(os.hostname())
    const urls = ips.map((ip) => `https://${ip}:${port}`)
    urls.push(`https://${hostSlug}.local:${port}`)
    if (urls.length === 1) {
      urls.push(`https://127.0.0.1:${port}`)
    }
    return Array.from(new Set(urls))
  }

  private getClientIp(req: IncomingMessage): string {
    return req.socket.remoteAddress ?? 'unknown'
  }

  private assertNotRateLimited(ip: string): void {
    const bucket = this.rateLimits.get(ip)
    if (!bucket) return
    const now = this.now()
    if (now >= bucket.resetAt) {
      this.rateLimits.delete(ip)
      return
    }
    if (bucket.failures >= RATE_LIMIT_MAX_ATTEMPTS) {
      const retrySec = Math.ceil((bucket.resetAt - now) / 1000)
      throw new RemoteControlError(
        429,
        'RATE_LIMITED',
        `Too many failed attempts. Try again in ${retrySec}s.`
      )
    }
  }

  private recordAuthFailure(ip: string): void {
    const now = this.now()
    const bucket = this.rateLimits.get(ip)
    if (!bucket || now >= bucket.resetAt) {
      this.rateLimits.set(ip, { failures: 1, resetAt: now + RATE_LIMIT_WINDOW_MS })
      return
    }
    bucket.failures += 1
  }

  private clearRateLimit(ip: string): void {
    this.rateLimits.delete(ip)
  }

  private authenticate(req: IncomingMessage, options: { requireCsrf: boolean }): AuthContext | null {
    // 1. Check Bearer API token
    const authHeader = readHeaderString(req, 'authorization')
    if (authHeader && /^Bearer\s+/i.test(authHeader)) {
      const rawToken = authHeader.replace(/^Bearer\s+/i, '').trim()
      if (!rawToken) return null
      const hash = sha256Hex(rawToken)
      const matched = this.config.apiTokens.find((t) => safeEqualHex(t.tokenHash, hash))
      if (!matched) return null
      matched.lastUsedAt = new Date(this.now()).toISOString()
      this.persistConfig()
      return { kind: 'token', token: matched }
    }

    // 2. Check HttpOnly session cookie
    this.pruneExpiredSessions()
    const cookies = parseCookies(readHeaderString(req, 'cookie'))
    const rawSession = cookies[SESSION_COOKIE_NAME]
    if (!rawSession) return null
    const hash = sha256Hex(rawSession)
    const session = this.config.sessions.find((s) => safeEqualHex(s.tokenHash, hash))
    if (!session) return null

    if (options.requireCsrf) {
      const csrfHeader = readHeaderString(req, 'x-homeos-csrf') ?? ''
      if (!safeEqualHex(session.csrfToken, csrfHeader)) {
        throw new RemoteControlError(403, 'CSRF_INVALID', 'Missing or invalid CSRF token.')
      }
    }

    session.lastSeenAt = new Date(this.now()).toISOString()
    return { kind: 'session', session }
  }

  private requireAuth(
    req: IncomingMessage,
    minScope: RemoteTokenScope,
    options?: { allowPinBypassForAdmin?: boolean }
  ): AuthContext {
    const method = (req.method ?? 'GET').toUpperCase()
    const isMutating = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS'
    const auth = this.authenticate(req, { requireCsrf: isMutating })
    if (!auth) {
      throw new RemoteControlError(401, 'UNAUTHORIZED', 'Authentication required.')
    }

    if (minScope === 'admin') {
      if (auth.kind === 'token') {
        if (auth.token.scope !== 'admin') {
          throw new RemoteControlError(
            403,
            'FORBIDDEN',
            'This endpoint requires an admin-scoped API token.'
          )
        }
        return auth
      }

      // Human companion session: enforce admin PIN when protectAdminActions is enabled
      if (
        !options?.allowPinBypassForAdmin &&
        this.lockScreenController.isAdminProtected()
      ) {
        const ip = this.getClientIp(req)
        this.assertNotRateLimited(ip)
        const pin = readHeaderString(req, 'x-homeos-admin-pin') ?? ''
        if (!pin) {
          throw new RemoteControlError(
            403,
            'ADMIN_PIN_REQUIRED',
            'Admin PIN is required for this action.'
          )
        }
        const check = this.lockScreenController.verifyRemoteAdminPin(pin)
        if (!check.unlocked) {
          this.recordAuthFailure(ip)
          throw new RemoteControlError(
            check.retryAfterMs ? 429 : 403,
            check.retryAfterMs ? 'LOCKED_OUT' : 'ADMIN_PIN_INVALID',
            check.error ?? 'Incorrect admin PIN.'
          )
        }
        this.clearRateLimit(ip)
      }
    }

    return auth
  }

  private audit(auth: AuthContext | null, action: string, detail?: string): void {
    const actor = auth
      ? auth.kind === 'session'
        ? `session:${auth.session.deviceName}`
        : `token:${auth.token.label}`
      : 'anonymous'
    this.onLog?.('info', `[remote] ${actor} -> ${action}${detail ? ` (${detail})` : ''}`)
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const method = (req.method ?? 'GET').toUpperCase()
    const urlObj = new URL(req.url ?? '/', 'https://localhost')
    const pathname = urlObj.pathname

    if (pathname.startsWith('/api/v1/')) {
      await this.handleApi(req, res, method, pathname)
      return
    }

    if (method === 'GET' || method === 'HEAD') {
      this.serveStaticCompanion(res, pathname, method === 'HEAD')
      return
    }

    sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed.')
  }

  private async handleApi(
    req: IncomingMessage,
    res: ServerResponse,
    method: string,
    pathname: string
  ): Promise<void> {
    const ip = this.getClientIp(req)

    // --- Public endpoints ---
    if (method === 'GET' && pathname === '/api/v1/public/info') {
      const info = this.facade.getDeviceInfo()
      const payload: RemotePublicDeviceInfo = {
        ...info,
        certFingerprint: this.certs?.fingerprint ?? null,
        adminProtected: this.lockScreenController.isAdminProtected()
      }
      sendJson(res, 200, { ok: true, data: payload })
      return
    }

    if (method === 'GET' && pathname === '/api/v1/ca.crt') {
      if (!this.certs) {
        sendError(res, 404, 'NOT_FOUND', 'CA certificate is unavailable.')
        return
      }
      setSecurityHeaders(res)
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/x-x509-ca-cert')
      res.setHeader('Content-Disposition', 'attachment; filename="homeos-ca.crt"')
      res.setHeader('Cache-Control', 'no-store')
      res.end(this.certs.caCertPem)
      return
    }

    if (method === 'POST' && pathname === '/api/v1/auth/pair') {
      this.assertNotRateLimited(ip)
      const body = await readJsonBody(req)
      const parsed = PairDeviceInputSchema.safeParse(body)
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid pairing input.')
        return
      }

      this.pruneExpiredPairing()
      const candidate = parsed.data.code.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
      if (!this.activePairing || candidate !== this.activePairing.code) {
        this.recordAuthFailure(ip)
        this.onLog?.('warn', `[remote] Failed pairing attempt from ${ip}`)
        sendError(res, 401, 'INVALID_PAIRING_CODE', 'Invalid or expired pairing code.')
        return
      }

      // Single-use pairing code consumed immediately
      this.cancelPairingInternal()
      this.clearRateLimit(ip)

      const rawSessionToken = crypto.randomBytes(32).toString('base64url')
      const csrfToken = crypto.randomBytes(16).toString('hex')
      const nowMs = this.now()
      const session: StoredRemoteSession = {
        id: `sess-${crypto.randomBytes(6).toString('hex')}`,
        deviceName: parsed.data.deviceName.trim(),
        tokenHash: sha256Hex(rawSessionToken),
        csrfToken,
        createdAt: new Date(nowMs).toISOString(),
        lastSeenAt: new Date(nowMs).toISOString(),
        expiresAt: new Date(nowMs + SESSION_TTL_MS).toISOString()
      }

      this.config.sessions = [session, ...this.config.sessions]
      this.persistConfig()
      this.emitState()
      this.onLog?.('info', `[remote] Paired device "${session.deviceName}" from ${ip}`)

      const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000)
      res.setHeader(
        'Set-Cookie',
        `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawSessionToken)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}`
      )
      const data: RemoteSessionInfo = {
        sessionId: session.id,
        deviceName: session.deviceName,
        expiresAt: session.expiresAt,
        csrfToken: session.csrfToken,
        adminProtected: this.lockScreenController.isAdminProtected()
      }
      sendJson(res, 200, { ok: true, data })
      return
    }

    if (method === 'GET' && pathname === '/api/v1/auth/session') {
      const auth = this.authenticate(req, { requireCsrf: false })
      if (!auth || auth.kind !== 'session') {
        sendError(res, 401, 'UNAUTHORIZED', 'No active session.')
        return
      }
      const data: RemoteSessionInfo = {
        sessionId: auth.session.id,
        deviceName: auth.session.deviceName,
        expiresAt: auth.session.expiresAt,
        csrfToken: auth.session.csrfToken,
        adminProtected: this.lockScreenController.isAdminProtected()
      }
      sendJson(res, 200, { ok: true, data })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/auth/logout') {
      const auth = this.authenticate(req, { requireCsrf: false })
      if (auth?.kind === 'session') {
        this.config.sessions = this.config.sessions.filter((s) => s.id !== auth.session.id)
        this.persistConfig()
        this.emitState()
        this.audit(auth, 'logout')
      }
      res.setHeader(
        'Set-Cookie',
        `${SESSION_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`
      )
      sendJson(res, 200, { ok: true, data: { loggedOut: true } })
      return
    }

    // --- Kiosk-scoped endpoints ---
    if (method === 'GET' && pathname === '/api/v1/status') {
      this.requireAuth(req, 'kiosk')
      sendJson(res, 200, { ok: true, data: await this.facade.getSummary() })
      return
    }

    if (method === 'GET' && pathname === '/api/v1/services') {
      this.requireAuth(req, 'kiosk')
      sendJson(res, 200, { ok: true, data: this.facade.getServices() })
      return
    }

    if (method === 'GET' && pathname === '/api/v1/services/health') {
      this.requireAuth(req, 'kiosk')
      sendJson(res, 200, { ok: true, data: await this.facade.checkServicesHealth() })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/kiosk/open-service') {
      const auth = this.requireAuth(req, 'kiosk')
      const parsed = RemoteOpenServiceInputSchema.safeParse(await readJsonBody(req))
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid input.')
        return
      }
      const result = this.facade.openService(parsed.data.serviceId)
      this.audit(auth, 'open-service', parsed.data.serviceId)
      sendJson(res, 200, { ok: true, data: result })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/kiosk/home') {
      const auth = this.requireAuth(req, 'kiosk')
      const result = this.facade.goHome()
      this.audit(auth, 'go-home')
      sendJson(res, 200, { ok: true, data: result })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/kiosk/reload') {
      const auth = this.requireAuth(req, 'kiosk')
      const parsed = RemoteReloadInputSchema.safeParse(await readJsonBody(req))
      const force = parsed.success ? Boolean(parsed.data?.force) : false
      const result = this.facade.reloadActiveView(force)
      this.audit(auth, force ? 'force-reload' : 'reload', result.serviceId ?? 'shell')
      sendJson(res, 200, { ok: true, data: result })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/kiosk/notify') {
      const auth = this.requireAuth(req, 'kiosk')
      const parsed = RemoteNotifyInputSchema.safeParse(await readJsonBody(req))
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid notification.')
        return
      }
      const toast = this.facade.sendToast(parsed.data)
      this.audit(auth, 'notify', toast.title)
      sendJson(res, 200, { ok: true, data: toast })
      return
    }

    if (method === 'GET' && pathname === '/api/v1/hardware') {
      this.requireAuth(req, 'kiosk')
      sendJson(res, 200, { ok: true, data: await this.facade.getHardwareState() })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/hardware/brightness') {
      const auth = this.requireAuth(req, 'kiosk')
      const parsed = SetBrightnessInputSchema.safeParse(await readJsonBody(req))
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Invalid brightness value.')
        return
      }
      const data = await this.facade.setBrightness(parsed.data.percent)
      this.audit(auth, 'set-brightness', `${parsed.data.percent}%`)
      sendJson(res, 200, { ok: true, data })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/hardware/volume') {
      const auth = this.requireAuth(req, 'kiosk')
      const parsed = SetVolumeInputSchema.safeParse(await readJsonBody(req))
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Invalid volume value.')
        return
      }
      const data = await this.facade.setVolume(parsed.data.percent)
      this.audit(auth, 'set-volume', `${parsed.data.percent}%`)
      sendJson(res, 200, { ok: true, data })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/hardware/muted') {
      const auth = this.requireAuth(req, 'kiosk')
      const parsed = SetMutedInputSchema.safeParse(await readJsonBody(req))
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Invalid mute value.')
        return
      }
      const data = await this.facade.setMuted(parsed.data.muted)
      this.audit(auth, 'set-muted', String(parsed.data.muted))
      sendJson(res, 200, { ok: true, data })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/hardware/blank') {
      const auth = this.requireAuth(req, 'kiosk')
      const data = await this.facade.blankScreen()
      this.audit(auth, 'blank-screen')
      sendJson(res, 200, { ok: true, data })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/hardware/wake') {
      const auth = this.requireAuth(req, 'kiosk')
      const data = await this.facade.wakeDisplay()
      this.audit(auth, 'wake-screen')
      sendJson(res, 200, { ok: true, data })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/kiosk/screensaver') {
      const auth = this.requireAuth(req, 'kiosk')
      const data = await this.facade.startScreensaver()
      this.audit(auth, 'start-screensaver')
      sendJson(res, 200, { ok: true, data })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/lock/lock') {
      const auth = this.requireAuth(req, 'kiosk')
      try {
        const data = this.facade.lockNow()
        this.audit(auth, 'lock-screen')
        sendJson(res, 200, { ok: true, data })
      } catch (err) {
        sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'Unable to lock.')
      }
      return
    }

    // --- Admin-scoped endpoints ---
    if (method === 'POST' && pathname === '/api/v1/lock/unlock') {
      const auth = this.requireAuth(req, 'admin', { allowPinBypassForAdmin: true })
      this.assertNotRateLimited(ip)
      const parsed = UnlockInputSchema.safeParse(await readJsonBody(req))
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Password is required.')
        return
      }
      const result = this.facade.unlock(parsed.data.password)
      if (!result.unlocked) {
        this.recordAuthFailure(ip)
        this.audit(auth, 'unlock-failed')
        sendError(
          res,
          result.retryAfterMs ? 429 : 403,
          result.retryAfterMs ? 'LOCKED_OUT' : 'AUTH_ERROR',
          result.error ?? 'Incorrect password.'
        )
        return
      }
      this.clearRateLimit(ip)
      this.audit(auth, 'unlock-screen')
      sendJson(res, 200, { ok: true, data: result })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/kiosk/clear-session') {
      const auth = this.requireAuth(req, 'admin')
      const parsed = ViewServiceIdInputSchema.safeParse(await readJsonBody(req))
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', 'serviceId is required.')
        return
      }
      const data = await this.facade.clearServiceSession(parsed.data.serviceId)
      this.audit(auth, 'clear-session', parsed.data.serviceId)
      sendJson(res, 200, { ok: true, data })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/services/validate') {
      this.requireAuth(req, 'kiosk')
      const parsed = ServicesValidateYamlInputSchema.safeParse(await readJsonBody(req))
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', 'rawYaml is required.')
        return
      }
      sendJson(res, 200, { ok: true, data: this.facade.validateServicesYaml(parsed.data.rawYaml) })
      return
    }

    if (method === 'PUT' && pathname === '/api/v1/services') {
      const auth = this.requireAuth(req, 'admin')
      const parsed = ServicesSaveInputSchema.safeParse(await readJsonBody(req))
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid services.')
        return
      }
      const saved = this.facade.saveServices(parsed.data)
      this.audit(auth, 'save-services', `${saved.stats.totalServices} services`)
      sendJson(res, 200, { ok: true, data: saved })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/services/reset') {
      const auth = this.requireAuth(req, 'admin')
      const saved = this.facade.resetServices()
      this.audit(auth, 'reset-services')
      sendJson(res, 200, { ok: true, data: saved })
      return
    }

    if (method === 'GET' && pathname === '/api/v1/network/interfaces') {
      this.requireAuth(req, 'admin')
      sendJson(res, 200, { ok: true, data: await this.facade.listInterfaces() })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/network/wifi/scan') {
      this.requireAuth(req, 'admin')
      const parsed = ScanWifiInputSchema.safeParse(await readJsonBody(req))
      sendJson(res, 200, {
        ok: true,
        data: await this.facade.scanWifi(parsed.success ? parsed.data?.iface : undefined)
      })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/network/wifi/connect') {
      const auth = this.requireAuth(req, 'admin')
      const parsed = ConnectWifiInputSchema.safeParse(await readJsonBody(req))
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid Wi-Fi input.')
        return
      }
      await this.facade.connectWifi(parsed.data)
      this.audit(auth, 'wifi-connect', `${parsed.data.iface}:${parsed.data.ssid}`)
      sendJson(res, 200, { ok: true, data: { connected: true } })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/network/wifi/disconnect') {
      const auth = this.requireAuth(req, 'admin')
      const parsed = DisconnectWifiInputSchema.safeParse(await readJsonBody(req))
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Invalid interface name.')
        return
      }
      await this.facade.disconnectWifi(parsed.data.iface)
      this.audit(auth, 'wifi-disconnect', parsed.data.iface)
      sendJson(res, 200, { ok: true, data: { disconnected: true } })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/network/ip') {
      const auth = this.requireAuth(req, 'admin')
      const parsed = ApplyIpConfigInputSchema.safeParse(await readJsonBody(req))
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid IP config.')
        return
      }
      await this.facade.applyIpConfig(parsed.data)
      this.audit(auth, 'apply-ip-config', `${parsed.data.iface}:${parsed.data.mode}`)
      sendJson(res, 200, { ok: true, data: { applied: true } })
      return
    }

    if (method === 'GET' && pathname === '/api/v1/diagnostics') {
      this.requireAuth(req, 'admin')
      sendJson(res, 200, { ok: true, data: this.facade.getDiagnosticsReport() })
      return
    }

    if (method === 'GET' && pathname === '/api/v1/diagnostics/logs.txt') {
      this.requireAuth(req, 'admin')
      const text = this.facade.getFullLogs(2000)
      setSecurityHeaders(res)
      res.statusCode = 200
      res.setHeader('Content-Type', 'text/plain; charset=utf-8')
      res.setHeader('Content-Disposition', 'attachment; filename="homeos-diagnostics.txt"')
      res.setHeader('Cache-Control', 'no-store')
      res.end(text)
      return
    }

    if (method === 'GET' && pathname === '/api/v1/backup') {
      const auth = this.requireAuth(req, 'admin')
      const rawJson = this.facade.exportBackupBundle()
      this.audit(auth, 'export-backup')
      setSecurityHeaders(res)
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Content-Disposition', 'attachment; filename="homeos-backup.json"')
      res.setHeader('Cache-Control', 'no-store')
      res.end(rawJson)
      return
    }

    if (method === 'POST' && pathname === '/api/v1/backup/import') {
      const auth = this.requireAuth(req, 'admin')
      const rawJson = await readRawBody(req, BACKUP_JSON_BODY_LIMIT)
      const data = await this.facade.importBackupBundle(rawJson)
      this.audit(
        auth,
        'import-backup',
        `${data.importedServices} services, ${data.importedWallpapers} wallpapers`
      )
      sendJson(res, 200, { ok: true, data })
      return
    }

    if (method === 'GET' && pathname === '/api/v1/wallpapers') {
      this.requireAuth(req, 'admin')
      sendJson(res, 200, { ok: true, data: this.facade.getWallpaperState() })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/wallpapers/upload') {
      const auth = this.requireAuth(req, 'admin')
      const parsed = RemoteWallpaperUploadInputSchema.safeParse(
        await readJsonBody(req, UPLOAD_JSON_BODY_LIMIT)
      )
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid image upload.')
        return
      }
      const buffer = Buffer.from(parsed.data.dataBase64, 'base64')
      const data = this.facade.uploadWallpaper(buffer, parsed.data.fileName, parsed.data.target)
      this.audit(auth, 'upload-wallpaper', parsed.data.fileName)
      sendJson(res, 200, { ok: true, data })
      return
    }

    if (method === 'DELETE' && pathname.startsWith('/api/v1/wallpapers/')) {
      const auth = this.requireAuth(req, 'admin')
      const id = decodeURIComponent(pathname.slice('/api/v1/wallpapers/'.length))
      if (!id) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Wallpaper ID is required.')
        return
      }
      const data = this.facade.deleteWallpaper(id)
      this.audit(auth, 'delete-wallpaper', id)
      sendJson(res, 200, { ok: true, data })
      return
    }

    if (method === 'GET' && pathname === '/api/v1/tls/trusted') {
      this.requireAuth(req, 'admin')
      sendJson(res, 200, { ok: true, data: this.facade.listTrustedHosts() })
      return
    }

    if (method === 'DELETE' && pathname.startsWith('/api/v1/tls/trusted/')) {
      const auth = this.requireAuth(req, 'admin')
      const host = decodeURIComponent(pathname.slice('/api/v1/tls/trusted/'.length))
      if (!host) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Host is required.')
        return
      }
      const data = this.facade.revokeTrustedHost(host)
      this.audit(auth, 'revoke-tls-host', host)
      sendJson(res, 200, { ok: true, data })
      return
    }

    if (method === 'POST' && pathname === '/api/v1/power') {
      const auth = this.requireAuth(req, 'admin')
      const parsed = RemotePowerActionInputSchema.safeParse(await readJsonBody(req))
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Invalid power action.')
        return
      }
      const data = await this.facade.powerAction(parsed.data.action)
      this.audit(auth, 'power-action', parsed.data.action)
      sendJson(res, 200, { ok: true, data })
      return
    }

    sendError(res, 404, 'NOT_FOUND', `Unknown API endpoint: ${method} ${pathname}`)
  }

  private serveStaticCompanion(res: ServerResponse, pathname: string, headOnly: boolean): void {
    const resolvedRoot = path.resolve(this.companionDir)
    let decodedPath: string
    try {
      decodedPath = decodeURIComponent(pathname)
    } catch {
      sendError(res, 400, 'BAD_REQUEST', 'Malformed path.')
      return
    }

    if (decodedPath.includes('\0')) {
      sendError(res, 400, 'BAD_REQUEST', 'Invalid path.')
      return
    }

    const relative = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '')
    let candidate = path.resolve(resolvedRoot, relative)
    if (candidate !== resolvedRoot && !candidate.startsWith(resolvedRoot + path.sep)) {
      sendError(res, 403, 'FORBIDDEN', 'Path traversal denied.')
      return
    }

    if (!fs.existsSync(candidate) || fs.statSync(candidate).isDirectory()) {
      const ext = path.extname(relative)
      if (!ext || ext === '.html') {
        candidate = path.join(resolvedRoot, 'index.html')
      } else {
        sendError(res, 404, 'NOT_FOUND', 'File not found.')
        return
      }
    }

    if (!fs.existsSync(candidate)) {
      setSecurityHeaders(res)
      res.statusCode = 503
      res.setHeader('Content-Type', 'text/plain; charset=utf-8')
      res.end('HomeOS Companion Web App bundle is not built.')
      return
    }

    const ext = path.extname(candidate).toLowerCase()
    const contentType = MIME_TYPES[ext] ?? 'application/octet-stream'
    const data = fs.readFileSync(candidate)
    setSecurityHeaders(res)
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'"
    )
    res.setHeader('Content-Type', contentType)
    res.setHeader('Cache-Control', ext === '.html' ? 'no-store' : 'public, max-age=3600')
    res.setHeader('Content-Length', data.byteLength)
    res.statusCode = 200
    if (headOnly) res.end()
    else res.end(data)
  }

  private pruneExpiredSessions(): void {
    const now = this.now()
    const kept = this.config.sessions.filter((s) => Date.parse(s.expiresAt) > now)
    if (kept.length !== this.config.sessions.length) {
      this.config.sessions = kept
      this.persistConfig()
    }
  }

  private pruneExpiredPairing(): void {
    if (this.activePairing && this.now() >= this.activePairing.expiresAtMs) {
      this.cancelPairingInternal()
    }
  }

  private cancelPairingInternal(): void {
    this.clearPairingTimer()
    this.activePairing = null
  }

  private clearPairingTimer(): void {
    if (this.pairingExpiryTimer) {
      clearTimeout(this.pairingExpiryTimer)
      this.pairingExpiryTimer = null
    }
  }

  private persistConfig(): void {
    this.store.save(this.config, { backup: this.shouldBackup() })
  }

  private emitState(): RemoteAccessPublicState {
    const state = this.getPublicState()
    this.onStateChanged?.(state)
    return state
  }
}

function toSessionSummary(session: StoredRemoteSession): RemoteSessionSummary {
  return {
    id: session.id,
    deviceName: session.deviceName,
    createdAt: session.createdAt,
    lastSeenAt: session.lastSeenAt,
    expiresAt: session.expiresAt
  }
}

function toTokenSummary(token: StoredRemoteApiToken): RemoteApiTokenSummary {
  return {
    id: token.id,
    label: token.label,
    scope: token.scope,
    prefix: token.prefix,
    createdAt: token.createdAt,
    lastUsedAt: token.lastUsedAt
  }
}
