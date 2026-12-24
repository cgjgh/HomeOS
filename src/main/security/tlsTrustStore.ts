import { join } from 'node:path'
import {
  DEFAULT_TLS_TRUST_CONFIG,
  normalizeFingerprint,
  normalizeHostKey,
  TlsTrustConfigSchema,
  type TlsTrustConfig,
  type TlsTrustHostInput,
  type TrustedHostEntry
} from '@shared/viewsSchemas'
import { ConfigStore } from '../config/configStore'

export function isTrustedCertificate(
  entries: readonly TrustedHostEntry[],
  hostOrUrl: string,
  fingerprint: string
): boolean {
  const targetHost = normalizeHostKey(hostOrHostOnly(hostOrUrl))
  const targetFp = normalizeFingerprint(fingerprint)
  if (!targetHost || !targetFp) return false

  return entries.some(
    (entry) =>
      normalizeHostKey(entry.host) === targetHost &&
      normalizeFingerprint(entry.fingerprint) === targetFp
  )
}

function hostOrHostOnly(value: string): string {
  return value.trim()
}

export class TlsTrustStore {
  private readonly store: ConfigStore<TlsTrustConfig>
  private entries: TrustedHostEntry[] = []

  constructor(filePath: string, maxBackups = 10) {
    this.store = new ConfigStore<TlsTrustConfig>({
      filePath,
      format: 'json',
      schema: TlsTrustConfigSchema,
      defaults: DEFAULT_TLS_TRUST_CONFIG,
      maxBackups
    })
  }

  public load(): TrustedHostEntry[] {
    const loaded = this.store.load()
    this.entries = loaded.data.hosts
    return this.list()
  }

  public list(): TrustedHostEntry[] {
    return this.entries.map((entry) => ({ ...entry }))
  }

  public isTrusted(hostOrUrl: string, fingerprint: string): boolean {
    return isTrustedCertificate(this.entries, hostOrUrl, fingerprint)
  }

  public trust(input: TlsTrustHostInput, options: { backup?: boolean } = {}): TrustedHostEntry[] {
    const normalizedHost = normalizeHostKey(input.host)
    const normalizedFp = normalizeFingerprint(input.fingerprint)

    const nextEntry: TrustedHostEntry = {
      host: normalizedHost,
      fingerprint: normalizedFp,
      addedAt: new Date().toISOString(),
      ...(input.label ? { label: input.label.trim() } : {})
    }

    const filtered = this.entries.filter((entry) => normalizeHostKey(entry.host) !== normalizedHost)
    const saved = this.store.save({ hosts: [...filtered, nextEntry] }, options)
    this.entries = saved.hosts
    return this.list()
  }

  public revoke(hostOrUrl: string, options: { backup?: boolean } = {}): TrustedHostEntry[] {
    const targetHost = normalizeHostKey(hostOrUrl)
    const nextHosts = this.entries.filter((entry) => normalizeHostKey(entry.host) !== targetHost)
    const saved = this.store.save({ hosts: nextHosts }, options)
    this.entries = saved.hosts
    return this.list()
  }

  public replaceAll(entries: TrustedHostEntry[], options: { backup?: boolean } = {}): TrustedHostEntry[] {
    const deduped = new Map<string, TrustedHostEntry>()
    for (const entry of entries) {
      const host = normalizeHostKey(entry.host)
      const fingerprint = normalizeFingerprint(entry.fingerprint)
      if (!host || !fingerprint) continue
      deduped.set(host, {
        host,
        fingerprint,
        addedAt: entry.addedAt || new Date().toISOString(),
        ...(entry.label ? { label: entry.label.trim() } : {})
      })
    }
    const saved = this.store.save({ hosts: Array.from(deduped.values()) }, options)
    this.entries = saved.hosts
    return this.list()
  }
}

export function createTlsTrustStore(userDataDir: string, maxBackups = 10): TlsTrustStore {
  return new TlsTrustStore(join(userDataDir, 'config', 'tls-trust.json'), maxBackups)
}
