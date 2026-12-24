import * as fs from 'node:fs'
import * as path from 'node:path'
import * as crypto from 'node:crypto'
import yaml from 'js-yaml'
import type { z } from 'zod'

export type ConfigFormat = 'json' | 'yaml'

export interface ConfigStoreOptions<T> {
  filePath: string
  format: ConfigFormat
  schema: z.ZodType<T, z.ZodTypeDef, unknown>
  defaults: T
  maxBackups?: number
}

export interface ConfigLoadResult<T> {
  data: T
  recovered: boolean
  error?: string
}

export interface ConfigSaveOptions {
  backup?: boolean
}

export class ConfigStore<T> {
  private readonly filePath: string
  private readonly format: ConfigFormat
  private readonly schema: z.ZodType<T, z.ZodTypeDef, unknown>
  private readonly defaults: T
  private readonly maxBackups: number

  constructor(options: ConfigStoreOptions<T>) {
    this.filePath = options.filePath
    this.format = options.format
    this.schema = options.schema
    this.defaults = options.defaults
    this.maxBackups = options.maxBackups ?? 10
  }

  public getFilePath(): string {
    return this.filePath
  }

  public load(): ConfigLoadResult<T> {
    if (!fs.existsSync(this.filePath)) {
      const defaultsCopy = this.schema.parse(this.defaults)
      this.writeAtomic(defaultsCopy)
      return { data: defaultsCopy, recovered: false }
    }

    try {
      const raw = fs.readFileSync(this.filePath, 'utf8')
      const parsed = this.parse(raw)
      const validated = this.schema.parse(parsed)
      return { data: validated, recovered: false }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.quarantineCorruptFile()
      const defaultsCopy = this.schema.parse(this.defaults)
      this.writeAtomic(defaultsCopy)
      return {
        data: defaultsCopy,
        recovered: true,
        error: message
      }
    }
  }

  public save(value: T, options: ConfigSaveOptions = {}): T {
    const validated = this.schema.parse(value)

    if (options.backup && fs.existsSync(this.filePath)) {
      this.createBackup()
    }

    this.writeAtomic(validated)
    return validated
  }

  public reset(options: ConfigSaveOptions = {}): T {
    return this.save(this.defaults, options)
  }

  private parse(raw: string): unknown {
    if (this.format === 'json') {
      return JSON.parse(raw)
    }
    return yaml.load(raw)
  }

  private serialize(value: T): string {
    if (this.format === 'json') {
      return `${JSON.stringify(value, null, 2)}\n`
    }
    return yaml.dump(value, { indent: 2, lineWidth: -1, noRefs: true, sortKeys: false })
  }

  private writeAtomic(value: T): void {
    const dir = path.dirname(this.filePath)
    fs.mkdirSync(dir, { recursive: true })

    const serialized = this.serialize(value)
    const suffix = `${process.pid}.${crypto.randomBytes(6).toString('hex')}`
    const tempPath = `${this.filePath}.tmp.${suffix}`

    let fd: number | undefined
    try {
      fd = fs.openSync(tempPath, 'w', 0o600)
      fs.writeFileSync(fd, serialized, 'utf8')
      fs.fsyncSync(fd)
      fs.closeSync(fd)
      fd = undefined

      fs.renameSync(tempPath, this.filePath)
    } catch (error) {
      if (fd !== undefined) {
        try {
          fs.closeSync(fd)
        } catch {
          // ignore close error during cleanup
        }
      }
      if (fs.existsSync(tempPath)) {
        try {
          fs.unlinkSync(tempPath)
        } catch {
          // ignore cleanup failure
        }
      }
      throw error
    }
  }

  private quarantineCorruptFile(): void {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
      const random = crypto.randomBytes(3).toString('hex')
      const quarantinePath = `${this.filePath}.corrupt.${timestamp}-${random}`
      fs.renameSync(this.filePath, quarantinePath)
    } catch {
      // If quarantine fails, the subsequent atomic write will still recover the file.
    }
  }

  private createBackup(): void {
    const dir = path.dirname(this.filePath)
    const baseName = path.basename(this.filePath)
    const backupDir = path.join(dir, 'backups')
    fs.mkdirSync(backupDir, { recursive: true })

    const timestamp = Date.now()
    const random = crypto.randomBytes(3).toString('hex')
    const backupPath = path.join(backupDir, `${baseName}.${timestamp}-${random}.bak`)
    fs.copyFileSync(this.filePath, backupPath)

    this.pruneBackups(backupDir, baseName)
  }

  private pruneBackups(backupDir: string, baseName: string): void {
    const prefix = `${baseName}.`
    const suffix = '.bak'
    const files = fs
      .readdirSync(backupDir)
      .filter((name) => name.startsWith(prefix) && name.endsWith(suffix))
      .map((name) => {
        const fullPath = path.join(backupDir, name)
        const stat = fs.statSync(fullPath)
        return { name, fullPath, mtimeMs: stat.mtimeMs }
      })
      .sort((a, b) => {
        if (b.mtimeMs !== a.mtimeMs) return b.mtimeMs - a.mtimeMs
        return b.name.localeCompare(a.name)
      })

    for (const oldFile of files.slice(Math.max(0, this.maxBackups))) {
      try {
        fs.unlinkSync(oldFile.fullPath)
      } catch {
        // ignore pruning failure
      }
    }
  }
}
