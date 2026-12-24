import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_SERVICES_CONFIG } from '@shared/servicesSchemas'
import { createServicesStore } from '@main/services/servicesStore'

describe('servicesStore', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-services-store-'))
  })

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })

  it('writes starter defaults on first load', () => {
    const store = createServicesStore(tempDir)
    const loaded = store.load()

    expect(loaded.recovered).toBe(false)
    expect(loaded.data).toEqual(DEFAULT_SERVICES_CONFIG)
    expect(fs.existsSync(path.join(tempDir, 'config', 'services.yaml'))).toBe(true)
  })

  it('creates rotating backup on save when backup=true', () => {
    const store = createServicesStore(tempDir, 2)
    store.load()

    const custom = {
      groups: [
        {
          id: 'lab',
          name: 'Lab',
          icon: 'mdi:chip',
          services: [
            {
              id: 'plc',
              name: 'PLC',
              url: 'https://10.0.60.120/',
              icon: 'mdi:chip',
              description: 'Main PLC',
              pinned: true,
              zoomFactor: 1,
              refreshIntervalSec: 0,
              restrictToOrigin: false,
              healthCheck: true,
              healthUrl: ''
            }
          ]
        }
      ]
    }

    store.save(custom, { backup: true })
    store.save(custom, { backup: true })
    store.save(custom, { backup: true })

    const backupDir = path.join(tempDir, 'config', 'backups')
    const backups = fs.readdirSync(backupDir).filter((f) => f.endsWith('.bak'))
    expect(backups).toHaveLength(2)
  })

  it('quarantines corrupt services.yaml and recovers starter defaults', () => {
    const configDir = path.join(tempDir, 'config')
    fs.mkdirSync(configDir, { recursive: true })
    fs.writeFileSync(path.join(configDir, 'services.yaml'), 'groups: [unterminated', 'utf8')

    const store = createServicesStore(tempDir)
    const loaded = store.load()

    expect(loaded.recovered).toBe(true)
    expect(loaded.data).toEqual(DEFAULT_SERVICES_CONFIG)
    expect(fs.readdirSync(configDir).some((f) => f.includes('.corrupt.'))).toBe(true)
  })
})
