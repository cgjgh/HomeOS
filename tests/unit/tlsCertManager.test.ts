import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as https from 'node:https'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ensureDeviceCertificates } from '@main/remote/tlsCertManager'

describe('tlsCertManager', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-tls-cert-'))
  })

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })

  it('generates a valid CA and leaf cert accepted by Node strict HTTPS verification', async () => {
    const certs = ensureDeviceCertificates(tempDir, {
      hostname: 'kiosk-pi',
      ips: ['127.0.0.1', '10.0.10.50']
    })

    const ca = new crypto.X509Certificate(certs.caCertPem)
    const leaf = new crypto.X509Certificate(certs.certPem)
    expect(ca.ca).toBe(true)
    expect(leaf.ca).toBe(false)
    expect(leaf.verify(ca.publicKey)).toBe(true)
    expect(leaf.subjectAltName).toContain('DNS:kiosk-pi.local')
    expect(leaf.subjectAltName).toContain('IP Address:10.0.10.50')
    expect(certs.fingerprint).toBe(leaf.fingerprint256)

    const server = https.createServer({ key: certs.keyPem, cert: certs.certPem }, (_req, res) => {
      res.writeHead(200)
      res.end('secure-ok')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const addr = server.address()
    const port = typeof addr === 'object' && addr ? addr.port : 0

    try {
      const body = await new Promise<string>((resolve, reject) => {
        const req = https.request(
          {
            hostname: '127.0.0.1',
            port,
            path: '/',
            ca: certs.caCertPem,
            rejectUnauthorized: true
          },
          (res) => {
            let data = ''
            res.on('data', (c: Buffer) => {
              data += c.toString('utf8')
            })
            res.on('end', () => resolve(data))
          }
        )
        req.on('error', reject)
        req.end()
      })
      expect(body).toBe('secure-ok')
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('re-issues leaf cert when LAN IP changes while keeping the Root CA stable', () => {
    const first = ensureDeviceCertificates(tempDir, {
      hostname: 'kiosk-pi',
      ips: ['127.0.0.1', '10.0.10.50']
    })
    const second = ensureDeviceCertificates(tempDir, {
      hostname: 'kiosk-pi',
      ips: ['127.0.0.1', '10.0.10.50']
    })
    expect(second.certPem).toBe(first.certPem)

    const third = ensureDeviceCertificates(tempDir, {
      hostname: 'kiosk-pi',
      ips: ['127.0.0.1', '192.168.1.42']
    })
    expect(third.caCertPem).toBe(first.caCertPem)
    expect(third.certPem).not.toBe(first.certPem)
    expect(new crypto.X509Certificate(third.certPem).subjectAltName).toContain('IP Address:192.168.1.42')
  })
})
