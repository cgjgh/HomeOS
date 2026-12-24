import * as fs from 'node:fs'
import * as path from 'node:path'

export type LogLevel = 'INFO' | 'WARN' | 'ERROR'

export interface AppLoggerOptions {
  logDir: string
  fileName?: string
  maxBytes?: number
  now?: () => Date
}

export class AppLogger {
  private readonly logFilePath: string
  private readonly backupFilePath: string
  private readonly maxBytes: number
  private readonly now: () => Date

  constructor(options: AppLoggerOptions) {
    const fileName = options.fileName ?? 'homeos.log'
    this.logFilePath = path.join(options.logDir, fileName)
    this.backupFilePath = `${this.logFilePath}.1`
    this.maxBytes = options.maxBytes ?? 2 * 1024 * 1024
    this.now = options.now ?? (() => new Date())
  }

  public getLogFilePath(): string {
    return this.logFilePath
  }

  public info(message: string): void {
    this.write('INFO', message)
  }

  public warn(message: string): void {
    this.write('WARN', message)
  }

  public error(message: string): void {
    this.write('ERROR', message)
  }

  public readRecentLines(limit = 100): string[] {
    if (limit <= 0) return []
    try {
      if (!fs.existsSync(this.logFilePath)) return []
      const content = fs.readFileSync(this.logFilePath, 'utf8')
      const lines = content
        .split(/\r?\n/)
        .map((line) => line.trimEnd())
        .filter((line) => line.length > 0)
      return lines.slice(-limit)
    } catch {
      return []
    }
  }

  public readAllLogs(maxLines = 2000): string[] {
    if (maxLines <= 0) return []
    const combined: string[] = []
    for (const filePath of [this.backupFilePath, this.logFilePath]) {
      try {
        if (!fs.existsSync(filePath)) continue
        const content = fs.readFileSync(filePath, 'utf8')
        for (const raw of content.split(/\r?\n/)) {
          const line = raw.trimEnd()
          if (line.length > 0) combined.push(line)
        }
      } catch {
        // Ignore unreadable log slice
      }
    }
    return combined.slice(-maxLines)
  }

  private write(level: LogLevel, message: string): void {
    const sanitized = message.replace(/\r?\n/g, ' | ')
    const line = `[${this.now().toISOString()}] [${level}] ${sanitized}\n`

    try {
      fs.mkdirSync(path.dirname(this.logFilePath), { recursive: true })
      this.rotateIfNeeded(Buffer.byteLength(line, 'utf8'))
      fs.appendFileSync(this.logFilePath, line, 'utf8')
    } catch {
      // Never crash the kiosk shell because of a logging failure
    }
  }

  private rotateIfNeeded(incomingBytes: number): void {
    try {
      if (!fs.existsSync(this.logFilePath)) return
      const stat = fs.statSync(this.logFilePath)
      if (stat.size + incomingBytes <= this.maxBytes) return

      if (fs.existsSync(this.backupFilePath)) {
        fs.rmSync(this.backupFilePath, { force: true })
      }
      fs.renameSync(this.logFilePath, this.backupFilePath)
    } catch {
      // Ignore transient rotation errors
    }
  }
}

export function createAppLogger(userDataDir: string, maxBytes?: number): AppLogger {
  return new AppLogger({
    logDir: path.join(userDataDir, 'logs'),
    maxBytes
  })
}
