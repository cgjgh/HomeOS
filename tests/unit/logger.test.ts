import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppLogger } from '@main/logging/logger'

describe('AppLogger', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-logger-test-'))
  })

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })

  it('writes timestamped log lines and reads recent entries', () => {
    const logger = createAppLogger(tempDir)
    logger.info('Booted')
    logger.warn('Slow probe')
    logger.error('Crash\ndetails')

    const lines = logger.readRecentLines(2)
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain('[WARN] Slow probe')
    expect(lines[1]).toContain('[ERROR] Crash | details')
  })

  it('rotates log file when exceeding maxBytes', () => {
    const logger = createAppLogger(tempDir, 120)
    logger.info('First line with enough padding to fill log file quickly')
    logger.info('Second line that should trigger rotation to backup file')
    logger.info('Third line after rotation')

    const backupPath = `${logger.getLogFilePath()}.1`
    expect(fs.existsSync(backupPath)).toBe(true)
    expect(fs.existsSync(logger.getLogFilePath())).toBe(true)
    expect(logger.readRecentLines(10).some((l) => l.includes('Third line'))).toBe(true)

    const allLogs = logger.readAllLogs(20)
    expect(allLogs.some((l) => l.includes('Second line'))).toBe(true)
    expect(allLogs.some((l) => l.includes('Third line'))).toBe(true)
  })
})
