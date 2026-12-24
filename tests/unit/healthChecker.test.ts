import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as http from 'node:http'
import * as https from 'node:https'
import * as os from 'node:os'
import * as path from 'node:path'
import { X509Certificate } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import {
  checkServicesHealth,
  computeElectronCertFingerprint,
  probeServiceUrl
} from '@main/services/healthChecker'
import { createTlsTrustStore } from '@main/security/tlsTrustStore'
import type { ServicesConfig } from '@shared/servicesSchemas'

function resolveOpenSsl(): string {
  if (process.platform === 'win32') {
    const gitOpenSsl = 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe'
    if (fs.existsSync(gitOpenSsl)) return gitOpenSsl
  }
  return 'openssl'
}

function generateSelfSignedCert(dir: string): {
  key: string
  cert: string
  electronFingerprint: string
} {
  const keyPath = path.join(dir, 'key.pem')
  const certPath = path.join(dir, 'cert.pem')
  const openssl = resolveOpenSsl()
  execFileSync(
    openssl,
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-keyout',
      keyPath,
      '-out',
      certPath,
      '-days',
      '7',
      '-nodes',
      '-subj',
      '/CN=127.0.0.1',
      '-addext',
      'subjectAltName=IP:127.0.0.1,DNS:localhost'
    ],
    { stdio: 'ignore' }
  )
  const key = fs.readFileSync(keyPath, 'utf8')
  const cert = fs.readFileSync(certPath, 'utf8')
  const x509 = new X509Certificate(cert)
  return {
    key,
    cert,
    electronFingerprint: computeElectronCertFingerprint(x509.raw)
  }
}

describe('healthChecker', () => {
  const servers: Array<http.Server | https.Server> = []
  const tempDirs: string[] = []

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (server) =>
          new Promise<void>((resolve) => {
            server.close(() => resolve())
          })
      )
    )
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    }
  })

  it('probes reachable HTTP server (including 405 HEAD -> GET fallback) and detects offline port', async () => {
    const server = http.createServer((req, res) => {
      if (req.method === 'HEAD') {
        res.writeHead(405)
        res.end()
        return
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' })
      res.end('ok')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    servers.push(server)
    const addr = server.address()
    const port = typeof addr === 'object' && addr ? addr.port : 0

    const online = await probeServiceUrl(`http://127.0.0.1:${port}/health`)
    expect(online.status).toBe('online')
    expect(online.statusCode).toBe(200)
    expect(typeof online.latencyMs).toBe('number')

    // Closed port should report offline
    const deadServer = http.createServer()
    await new Promise<void>((resolve) => deadServer.listen(0, '127.0.0.1', () => resolve()))
    const deadAddr = deadServer.address()
    const deadPort = typeof deadAddr === 'object' && deadAddr ? deadAddr.port : 0
    await new Promise<void>((resolve) => deadServer.close(() => resolve()))

    const offline = await probeServiceUrl(`http://127.0.0.1:${deadPort}/`, { timeoutMs: 500 })
    expect(offline.status).toBe('offline')

    const config: ServicesConfig = {
      groups: [
        {
          id: 'g1',
          name: 'G1',
          icon: 'mdi:folder',
          services: [
            {
              id: 'svc-up',
              name: 'Up',
              url: `http://127.0.0.1:${port}/`,
              icon: 'mdi:check',
              description: '',
              pinned: false,
              zoomFactor: 1,
              refreshIntervalSec: 0,
              restrictToOrigin: false,
              healthCheck: true,
              healthUrl: ''
            },
            {
              id: 'svc-down',
              name: 'Down',
              url: `http://127.0.0.1:${deadPort}/`,
              icon: 'mdi:close',
              description: '',
              pinned: false,
              zoomFactor: 1,
              refreshIntervalSec: 0,
              restrictToOrigin: false,
              healthCheck: true,
              healthUrl: ''
            },
            {
              id: 'svc-custom-health',
              name: 'Custom Health',
              url: `http://127.0.0.1:${deadPort}/`,
              icon: 'mdi:heart',
              description: '',
              pinned: false,
              zoomFactor: 1,
              refreshIntervalSec: 0,
              restrictToOrigin: false,
              healthCheck: true,
              healthUrl: `http://127.0.0.1:${port}/health`
            },
            {
              id: 'svc-skip-health',
              name: 'Skip Health',
              url: `http://127.0.0.1:${deadPort}/`,
              icon: 'mdi:minus-circle',
              description: '',
              pinned: false,
              zoomFactor: 1,
              refreshIntervalSec: 0,
              restrictToOrigin: false,
              healthCheck: false,
              healthUrl: ''
            }
          ]
        }
      ]
    }
    const map = await checkServicesHealth(config, { timeoutMs: 500 })
    expect(map['svc-up'].status).toBe('online')
    expect(map['svc-down'].status).toBe('offline')
    expect(map['svc-custom-health'].status).toBe('online')
    expect(map['svc-skip-health']).toBeUndefined()
  })

  it('validates normal CA-signed HTTPS and enforces pinned fingerprints for self-signed hosts', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-health-tls-'))
    tempDirs.push(tempDir)
    const { key, cert, electronFingerprint } = generateSelfSignedCert(tempDir)

    const server = https.createServer({ key, cert }, (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' })
      res.end('secure-ok')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    servers.push(server)
    const addr = server.address()
    const port = typeof addr === 'object' && addr ? addr.port : 0
    const url = `https://127.0.0.1:${port}/`
    const hostKey = `127.0.0.1:${port}`

    const tlsTrustStore = createTlsTrustStore(tempDir)
    tlsTrustStore.load()

    // (a) Valid CA-signed HTTPS with empty tlsTrustStore MUST succeed (regression for all-red bug)
    const caSigned = await probeServiceUrl(url, { tlsTrustStore, ca: cert })
    expect(caSigned.status).toBe('online')
    expect(caSigned.statusCode).toBe(200)

    // (b) Untrusted self-signed HTTPS without CA or pin MUST fail
    const untrusted = await probeServiceUrl(url, { tlsTrustStore })
    expect(untrusted.status).toBe('offline')

    // (c) Self-signed HTTPS pinned with Electron sha256/<base64> fingerprint MUST succeed
    tlsTrustStore.trust({ host: hostKey, fingerprint: electronFingerprint, label: 'Test HTTPS' })
    const pinned = await probeServiceUrl(url, { tlsTrustStore })
    expect(pinned.status).toBe('online')
    expect(pinned.statusCode).toBe(200)

    // (d) Mismatched pinned fingerprint on same host MUST fail
    tlsTrustStore.trust({ host: hostKey, fingerprint: 'sha256/wrongfingerprint==', label: 'Bad Pin' })
    const mismatched = await probeServiceUrl(url, { tlsTrustStore })
    expect(mismatched.status).toBe('offline')
  })
})
