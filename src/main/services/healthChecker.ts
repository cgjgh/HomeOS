import * as http from 'node:http'
import * as https from 'node:https'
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
  now?: () => number
}

function sendHttpRequest(
  targetUrl: URL,
  method: 'HEAD' | 'GET',
  timeoutMs: number,
  tlsTrustStore?: TlsTrustStore
): Promise<{ ok: boolean; statusCode?: number }> {
  const isHttps = targetUrl.protocol === 'https:'
  const hostKey = normalizeHostKey(targetUrl.href)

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
      rejectUnauthorized: true
    }

    if (isHttps && tlsTrustStore) {
      requestOptions.checkServerIdentity = (_host, cert) => {
        if (tlsTrustStore.isTrusted(hostKey, cert.fingerprint256 || '')) {
          return undefined
        }
        return new Error('Untrusted certificate')
      }
      // Still verify CA certs unless explicitly allowlisted via tlsTrustStore
      const trustedEntries = tlsTrustStore.list()
      if (trustedEntries.some((entry) => normalizeHostKey(entry.host) === hostKey)) {
        requestOptions.rejectUnauthorized = false
      }
    }

    const transport = isHttps ? https : http
    const req = transport.request(requestOptions, (res) => {
      const code = res.statusCode ?? 0
      res.resume()
      finish({ ok: code > 0 && code < 500, statusCode: code })
    })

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
  const timeoutMs = options.timeoutMs ?? 2500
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

  let result = await sendHttpRequest(parsed, 'HEAD', timeoutMs, options.tlsTrustStore)
  if (result.statusCode === 405) {
    result = await sendHttpRequest(parsed, 'GET', timeoutMs, options.tlsTrustStore)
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
  const services = config.groups.flatMap((group) => group.services)
  const results: ServiceHealthMap = {}

  let index = 0
  const worker = async (): Promise<void> => {
    while (index < services.length) {
      const current = services[index++]
      results[current.id] = await probeServiceUrl(current.url, options)
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, services.length) }, () => worker())
  await Promise.all(workers)
  return results
}
