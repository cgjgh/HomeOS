import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { ConfigStore } from '@main/config/configStore'

const SampleSchema = z.object({
  name: z.string().min(1),
  count: z.number().int().min(0),
  enabled: z.boolean()
})

type Sample = z.infer<typeof SampleSchema>

const DEFAULTS: Sample = { name: 'default', count: 1, enabled: true }

describe('ConfigStore', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-config-test-'))
  })

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })

  it('creates default JSON file when missing', () => {
    const filePath = path.join(tempDir, 'nested', 'app.json')
    const store = new ConfigStore({
      filePath,
      format: 'json',
      schema: SampleSchema,
      defaults: DEFAULTS
    })

    const result = store.load()
    expect(result.recovered).toBe(false)
    expect(result.data).toEqual(DEFAULTS)
    expect(fs.existsSync(filePath)).toBe(true)
    expect(JSON.parse(fs.readFileSync(filePath, 'utf8'))).toEqual(DEFAULTS)
  })

  it('supports YAML read and write', () => {
    const filePath = path.join(tempDir, 'settings.yaml')
    const store = new ConfigStore({
      filePath,
      format: 'yaml',
      schema: SampleSchema,
      defaults: DEFAULTS
    })

    store.save({ name: 'kiosk', count: 4, enabled: false })
    const loaded = store.load()
    expect(loaded.recovered).toBe(false)
    expect(loaded.data).toEqual({ name: 'kiosk', count: 4, enabled: false })
  })

  it('writes atomically leaving no leftover temp files', () => {
    const filePath = path.join(tempDir, 'atomic.json')
    const store = new ConfigStore({
      filePath,
      format: 'json',
      schema: SampleSchema,
      defaults: DEFAULTS
    })

    store.save({ name: 'first', count: 1, enabled: true })
    store.save({ name: 'second', count: 2, enabled: false })

    const files = fs.readdirSync(tempDir)
    expect(files).toEqual(['atomic.json'])
    expect(store.load().data).toEqual({ name: 'second', count: 2, enabled: false })
  })

  it('creates rotating backups and prunes older ones beyond maxBackups', () => {
    const filePath = path.join(tempDir, 'app-settings.json')
    const store = new ConfigStore({
      filePath,
      format: 'json',
      schema: SampleSchema,
      defaults: DEFAULTS,
      maxBackups: 3
    })

    store.save({ name: 'v0', count: 0, enabled: true })
    for (let i = 1; i <= 5; i++) {
      store.save({ name: `v${i}`, count: i, enabled: true }, { backup: true })
    }

    const backupDir = path.join(tempDir, 'backups')
    const backups = fs.readdirSync(backupDir).filter((f) => f.endsWith('.bak'))
    expect(backups).toHaveLength(3)
  })

  it('quarantines corrupt JSON and recovers to defaults', () => {
    const filePath = path.join(tempDir, 'corrupt.json')
    fs.writeFileSync(filePath, '{ not valid json', 'utf8')

    const store = new ConfigStore({
      filePath,
      format: 'json',
      schema: SampleSchema,
      defaults: DEFAULTS
    })

    const result = store.load()
    expect(result.recovered).toBe(true)
    expect(result.data).toEqual(DEFAULTS)
    expect(result.error).toBeTruthy()

    const quarantined = fs.readdirSync(tempDir).filter((f) => f.includes('.corrupt.'))
    expect(quarantined).toHaveLength(1)
    expect(fs.readFileSync(path.join(tempDir, quarantined[0]), 'utf8')).toBe('{ not valid json')
  })

  it('quarantines schema-invalid YAML and recovers to defaults', () => {
    const filePath = path.join(tempDir, 'invalid.yaml')
    fs.writeFileSync(filePath, 'name: ""\ncount: -5\nenabled: "nope"\n', 'utf8')

    const store = new ConfigStore({
      filePath,
      format: 'yaml',
      schema: SampleSchema,
      defaults: DEFAULTS
    })

    const result = store.load()
    expect(result.recovered).toBe(true)
    expect(result.data).toEqual(DEFAULTS)

    const quarantined = fs.readdirSync(tempDir).filter((f) => f.includes('.corrupt.'))
    expect(quarantined).toHaveLength(1)
  })

  it('rejects invalid save payload without modifying existing file', () => {
    const filePath = path.join(tempDir, 'safe.json')
    const store = new ConfigStore({
      filePath,
      format: 'json',
      schema: SampleSchema,
      defaults: DEFAULTS
    })

    const original: Sample = { name: 'original', count: 42, enabled: true }
    store.save(original)

    expect(() =>
      store.save({ name: '', count: -1, enabled: true })
    ).toThrow()

    expect(store.load().data).toEqual(original)
  })

  it('resets config back to defaults with optional backup', () => {
    const filePath = path.join(tempDir, 'reset.json')
    const store = new ConfigStore({
      filePath,
      format: 'json',
      schema: SampleSchema,
      defaults: DEFAULTS
    })

    store.save({ name: 'custom', count: 99, enabled: false })
    const resetResult = store.reset({ backup: true })
    expect(resetResult).toEqual(DEFAULTS)
    expect(store.load().data).toEqual(DEFAULTS)

    const backupDir = path.join(tempDir, 'backups')
    expect(fs.readdirSync(backupDir).filter((f) => f.endsWith('.bak'))).toHaveLength(1)
  })
})
