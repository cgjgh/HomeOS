import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTlsTrustStore, isTrustedCertificate } from '@main/security/tlsTrustStore'
import { normalizeHostKey } from '@shared/viewsSchemas'

describe('tlsTrustStore', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-tls-store-'))
  })

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })

  it('normalizes host keys consistently from URLs or bare hosts', () => {
    expect(normalizeHostKey('https://10.0.60.120/')).toBe('10.0.60.120')
    expect(normalizeHostKey('https://127.0.0.1:8443/dashboard')).toBe('127.0.0.1:8443')
    expect(normalizeHostKey('PLC.LOCAL:8443')).toBe('plc.local:8443')
  })

  it('matches only exact host + fingerprint (case-insensitive)', () => {
    const entries = [
      {
        host: '10.0.60.120',
        fingerprint: 'sha256/abc123def456',
        addedAt: '2026-12-23T00:00:00.000Z'
      }
    ]

    expect(isTrustedCertificate(entries, 'https://10.0.60.120/app', 'SHA256/ABC123DEF456')).toBe(true)
    // Wrong fingerprint
    expect(isTrustedCertificate(entries, 'https://10.0.60.120/app', 'sha256/DIFFERENT')).toBe(false)
    // Different host / port
    expect(isTrustedCertificate(entries, 'https://10.0.60.121/app', 'sha256/abc123def456')).toBe(false)
    expect(isTrustedCertificate(entries, 'https://10.0.60.120:8443/app', 'sha256/abc123def456')).toBe(false)
  })

  it('persists trust, replaces rotated certs for same host, and revokes', () => {
    const store = createTlsTrustStore(tempDir)
    store.load()
    expect(store.list()).toEqual([])

    store.trust({ host: 'https://10.0.60.120/', fingerprint: 'sha256/AAA', label: 'PLC' })
    expect(store.isTrusted('https://10.0.60.120/panel', 'sha256/aaa')).toBe(true)

    // Replace fingerprint for rotated certificate
    store.trust({ host: '10.0.60.120', fingerprint: 'sha256/BBB', label: 'PLC Rotated' })
    expect(store.list()).toHaveLength(1)
    expect(store.isTrusted('10.0.60.120', 'sha256/aaa')).toBe(false)
    expect(store.isTrusted('10.0.60.120', 'sha256/bbb')).toBe(true)

    // Reload from disk confirms persistence
    const reloaded = createTlsTrustStore(tempDir)
    reloaded.load()
    expect(reloaded.isTrusted('10.0.60.120', 'sha256/bbb')).toBe(true)

    reloaded.revoke('10.0.60.120')
    expect(reloaded.list()).toEqual([])
    expect(reloaded.isTrusted('10.0.60.120', 'sha256/bbb')).toBe(false)
  })

  it('recovers cleanly from corrupt tls-trust.json', () => {
    const configDir = path.join(tempDir, 'config')
    fs.mkdirSync(configDir, { recursive: true })
    fs.writeFileSync(path.join(configDir, 'tls-trust.json'), '{broken', 'utf8')

    const store = createTlsTrustStore(tempDir)
    expect(store.load()).toEqual([])
    expect(fs.readdirSync(configDir).some((f) => f.includes('.corrupt.'))).toBe(true)
  })
})
