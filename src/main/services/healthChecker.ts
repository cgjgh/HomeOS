import * as crypto from 'node:crypto'
import * as http from 'node:http'
import * as https from 'node:https'
import type { TLSSocket } from 'node:tls'
import {
  type ServiceHealthEntry,
  type ServiceHealthMap,
  type ServicesConfig
} from '@shared/servicesSchemas'
import { normalizeHostKey } from '@shared/viewsSchemas'
import type { TlsTrustStore } from '../security/tlsTrustStore'

export interface ProbeServiceOptions {
  timeoutMs?: number
  tlsTrustStore?: TlsTrustStore
  ca?: string | Buffer
  now?: () => number
}

export function computeElectronCertFingerprint(raw: Buffer): string {
  return `sha256/${crypto.createHash('sha256').update(raw).digest('base64')}`
}

function sendHttpRequest(
  targetUrl: URL,
  method: 'HEAD' | 'GET',
  timeoutMs: number,
  tlsTrustStore?: TlsTrustStore,
  ca?: string | Buffer
): Promise<{ ok: boolean; statusCode?: number }> {
  const isHttps = targetUrl.protocol === 'https:'
  const hostKey = normalizeHostKey(targetUrl.href)
  const isHostPinned = Boolean(
    isHttps &&
      tlsTrustStore &&
      tlsTrustStore.list().some((entry) => normalizeHostKey(entry.host) === hostKey)
  )

  return new Promise((resolve) => {
    let settled = false
    const finish = (result: { ok: boolean; statusCode?: number }): void => {
      if (settled) return
      settled = true
      resolve(result)
    }

    const requestOptions: https.RequestOptions = {
      method,
      hostname: targetUrl.hostname,
      port: targetUrl.port || (isHttps ? 443 : 80),
      path: `${targetUrl.pathname || '/'}${targetUrl.search || ''}`,
      timeout: timeoutMs,
      headers: {
        'User-Agent': 'HomeOS/1.0'
      },
      // For normal HTTPS hosts, keep Node's standard CA & hostname verification intact.
      // Only bypass CA validation for hosts explicitly pinned in tlsTrustStore, then
      // enforce exact certificate fingerprint pinning on secureConnect below.
      rejectUnauthorized: !isHostPinned,
      ...(ca && !isHostPinned ? { ca } : {})
    }

    const transport = isHttps ? https : http
    const req = transport.request(requestOptions, (res) => {
      const code = res.statusCode ?? 0
      res.resume()
      finish({ ok: code > 0 && code < 500, statusCode: code })
    })

    if (isHostPinned && tlsTrustStore) {
      req.on('socket', (socket) => {
        socket.once('secureConnect', () => {
          const tlsSocket = socket as TLSSocket
          const cert = tlsSocket.getPeerCertificate(false)
          if (!cert || (!cert.raw && !cert.fingerprint256)) {
            req.destroy(new Error('Missing peer certificate'))
            return
          }
          const electronFp = cert.raw ? computeElectronCertFingerprint(cert.raw) : ''
          const hexFp = cert.fingerprint256 || ''
          const trusted =
            (electronFp && tlsTrustStore.isTrusted(hostKey, electronFp)) ||
            (hexFp && tlsTrustStore.isTrusted(hostKey, hexFp))
          if (!trusted) {
            req.destroy(new Error('Pinned certificate mismatch'))
          }
        })
      })
    }

    req.on('timeout', () => {
      req.destroy()
      finish({ ok: false })
    })
    req.on('error', () => {
      finish({ ok: false })
    })
    req.end()
  })
}

export async function probeServiceUrl(
  url: string,
  options: ProbeServiceOptions = {}
): Promise<ServiceHealthEntry> {
  const timeoutMs = options.timeoutMs ?? 4000
  const now = options.now ?? (() => Date.now())
  const start = now()

  let parsed: URL
  try {
    parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { status: 'unknown', checkedAt: now() }
    }
  } catch {
    return { status: 'unknown', checkedAt: now() }
  }

  let result = await sendHttpRequest(parsed, 'HEAD', timeoutMs, options.tlsTrustStore, options.ca)
  if (result.statusCode === 405) {
    result = await sendHttpRequest(parsed, 'GET', timeoutMs, options.tlsTrustStore, options.ca)
  }

  const end = now()
  const latencyMs = Math.max(0, end - start)

  if (result.ok) {
    return {
      status: 'online',
      latencyMs,
      statusCode: result.statusCode,
      checkedAt: end
    }
  }

  return {
    status: 'offline',
    statusCode: result.statusCode,
    checkedAt: end
  }
}

export interface CheckServicesHealthOptions extends ProbeServiceOptions {
  concurrency?: number
}

export async function checkServicesHealth(
  config: ServicesConfig,
  options: CheckServicesHealthOptions = {}
): Promise<ServiceHealthMap> {
  const concurrency = Math.max(1, Math.min(12, options.concurrency ?? 6))
  const services = config.groups
    .flatMap((group) => group.services)
    .filter((service) => service.healthCheck !== false)
  const results: ServiceHealthMap = {}

  let index = 0
  const worker = async (): Promise<void> => {
    while (index < services.length) {
      const current = services[index++]
      const targetUrl = current.healthUrl?.trim() || current.url
      results[current.id] = await probeServiceUrl(targetUrl, options)
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, services.length) }, () => worker())
  await Promise.all(workers)
  return results
}
