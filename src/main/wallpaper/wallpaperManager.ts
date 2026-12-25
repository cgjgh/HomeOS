import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  buildWallpaperMediaUrl,
  DEFAULT_WALLPAPER_CONFIG,
  validateCustomWallpaperUrl,
  WALLPAPER_REFRESH_INTERVAL_MS,
  WallpaperConfigSchema,
  type LocalWallpaperEntry,
  type LocalWallpaperView,
  type ResolvedWallpaperSlot,
  type UpdateWallpaperSlotInput,
  type WallpaperConfig,
  type WallpaperPublicState,
  type WallpaperSlotConfig,
  type WallpaperTarget
} from '@shared/wallpaperSchemas'
import type { BundledWallpaperAsset } from '@shared/diagnosticsSchemas'
import { ConfigStore } from '../config/configStore'
import { fetchOnlineWallpaper } from './onlineWallpaperSources'
import { detectImageFormatFromBuffer, MAX_WALLPAPER_BYTES } from './wallpaperProtocol'

const FAILURE_BACKOFF_MAX_MS = 5 * 60 * 1000

export interface WallpaperManagerOptions {
  store: ConfigStore<WallpaperConfig>
  wallpapersDir: string
  shouldBackup?: () => boolean
  isTestMode?: boolean
  fetchFn?: typeof fetch
  onStateChanged?: (state: WallpaperPublicState) => void
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void
}

function writeBufferAtomic(targetPath: string, buffer: Buffer): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true })
  const tempPath = `${targetPath}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`
  let fd: number | undefined
  try {
    fd = fs.openSync(tempPath, 'w', 0o600)
    fs.writeFileSync(fd, buffer)
    fs.fsyncSync(fd)
    fs.closeSync(fd)
    fd = undefined
    fs.renameSync(tempPath, targetPath)
  } catch (error) {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd)
      } catch {
        // ignore close error
      }
    }
    if (fs.existsSync(tempPath)) {
      try {
        fs.unlinkSync(tempPath)
      } catch {
        // ignore cleanup error
      }
    }
    throw error
  }
}

export class WallpaperManager {
  private readonly store: ConfigStore<WallpaperConfig>
  private readonly wallpapersDir: string
  private readonly shouldBackup: () => boolean
  private readonly isTestMode: boolean
  private readonly fetchFn?: typeof fetch
  private readonly onStateChanged?: (state: WallpaperPublicState) => void
  private readonly onLog?: (level: 'info' | 'warn' | 'error', message: string) => void

  private config: WallpaperConfig = structuredClone(DEFAULT_WALLPAPER_CONFIG)
  private readonly refreshing: Record<WallpaperTarget, boolean> = {
    homescreen: false,
    lockscreen: false
  }
  private readonly timers: Record<WallpaperTarget, ReturnType<typeof setTimeout> | null> = {
    homescreen: null,
    lockscreen: null
  }
  private readonly inFlight: Record<WallpaperTarget, Promise<WallpaperPublicState> | null> = {
    homescreen: null,
    lockscreen: null
  }

  constructor(options: WallpaperManagerOptions) {
    this.store = options.store
    this.wallpapersDir = options.wallpapersDir
    this.shouldBackup = options.shouldBackup ?? (() => true)
    this.isTestMode = options.isTestMode ?? false
    this.fetchFn = options.fetchFn
    this.onStateChanged = options.onStateChanged
    this.onLog = options.onLog
  }

  public getWallpapersDir(): string {
    return this.wallpapersDir
  }

  public getConfig(): WallpaperConfig {
    return structuredClone(this.config)
  }

  public load(): WallpaperPublicState {
    fs.mkdirSync(this.wallpapersDir, { recursive: true })
    const loaded = this.store.load()
    this.config = loaded.data

    let dirty = false
    const keptLibrary: LocalWallpaperEntry[] = []
    for (const entry of this.config.library) {
      const fullPath = path.join(this.wallpapersDir, entry.fileName)
      if (fs.existsSync(fullPath)) {
        keptLibrary.push(entry)
      } else {
        dirty = true
      }
    }
    if (dirty) {
      this.config.library = keptLibrary
    }

    const validIds = new Set(keptLibrary.map((entry) => entry.id))
    for (const target of ['homescreen', 'lockscreen'] as const) {
      const slot = this.config[target]
      if (slot.localId && !validIds.has(slot.localId)) {
        slot.localId = null
        if (slot.mode === 'local') {
          slot.mode = 'none'
        }
        dirty = true
      }
      if (slot.cachedFileName && !fs.existsSync(path.join(this.wallpapersDir, slot.cachedFileName))) {
        slot.cachedFileName = null
        dirty = true
      }
    }

    if (dirty) {
      this.persistConfig()
    }

    this.scheduleTarget('homescreen')
    this.scheduleTarget('lockscreen')
    return this.getPublicState()
  }

  public getPublicState(): WallpaperPublicState {
    const libraryViews: LocalWallpaperView[] = this.config.library.map((entry) => ({
      ...entry,
      url: buildWallpaperMediaUrl(entry.fileName, entry.addedAt)
    }))
    const libraryById = new Map(libraryViews.map((entry) => [entry.id, entry]))

    const resolveSlot = (target: WallpaperTarget, slot: WallpaperSlotConfig): ResolvedWallpaperSlot => {
      let resolvedUrl: string | null = null
      if (slot.mode === 'local' && slot.localId) {
        resolvedUrl = libraryById.get(slot.localId)?.url ?? null
      } else if (slot.mode === 'online' && slot.cachedFileName) {
        resolvedUrl = buildWallpaperMediaUrl(slot.cachedFileName, slot.lastUpdatedAt)
      }
      return {
        ...slot,
        resolvedUrl,
        refreshing: this.refreshing[target]
      }
    }

    return {
      homescreen: resolveSlot('homescreen', this.config.homescreen),
      lockscreen: {
        ...resolveSlot('lockscreen', this.config.lockscreen),
        sameAsHomescreen: this.config.lockscreen.sameAsHomescreen
      },
      library: libraryViews
    }
  }

  public updateSlot(input: UpdateWallpaperSlotInput): WallpaperPublicState {
    const target = input.target
    const currentSlot = this.config[target]
    const prevProvider = currentSlot.onlineProvider
    const prevCustomUrl = currentSlot.customUrl

    const nextSlot: WallpaperSlotConfig = {
      ...currentSlot,
      ...(input.mode !== undefined ? { mode: input.mode } : {}),
      ...(input.presetId !== undefined ? { presetId: input.presetId } : {}),
      ...(input.gradient !== undefined
        ? {
            gradient: {
              ...input.gradient,
              colors: [...input.gradient.colors]
            }
          }
        : {}),
      ...(input.localId !== undefined ? { localId: input.localId } : {}),
      ...(input.onlineProvider !== undefined ? { onlineProvider: input.onlineProvider } : {}),
      ...(input.customUrl !== undefined ? { customUrl: input.customUrl.trim() } : {}),
      ...(input.refreshInterval !== undefined ? { refreshInterval: input.refreshInterval } : {}),
      ...(input.fit !== undefined ? { fit: input.fit } : {}),
      ...(input.overlayOpacity !== undefined ? { overlayOpacity: input.overlayOpacity } : {}),
      ...(input.blurPx !== undefined ? { blurPx: input.blurPx } : {}),
      ...(input.vignette !== undefined ? { vignette: input.vignette } : {})
    }

    if (input.onlineProvider !== undefined && input.onlineProvider !== prevProvider) {
      nextSlot.lastError = null
    }
    if (input.customUrl !== undefined && input.customUrl.trim() !== prevCustomUrl) {
      nextSlot.lastError = null
    }
    if (input.mode !== undefined && input.mode !== 'online') {
      nextSlot.lastError = null
    }

    if (target === 'lockscreen') {
      this.config.lockscreen = {
        ...nextSlot,
        sameAsHomescreen:
          input.sameAsHomescreen !== undefined
            ? input.sameAsHomescreen
            : this.config.lockscreen.sameAsHomescreen
      }
    } else {
      this.config.homescreen = nextSlot
    }

    this.persistConfig()
    this.scheduleTarget(target)
    return this.emitState()
  }

  public importLocalImage(
    filePath: string,
    target?: WallpaperTarget
  ): { entry: LocalWallpaperView; state: WallpaperPublicState } {
    const stat = fs.statSync(filePath)
    if (!stat.isFile()) {
      throw new Error('Selected path is not a file.')
    }
    if (stat.size > MAX_WALLPAPER_BYTES) {
      throw new Error(
        `Image exceeds maximum allowed size (${Math.round(MAX_WALLPAPER_BYTES / (1024 * 1024))} MB).`
      )
    }

    const buffer = fs.readFileSync(filePath)
    const baseName = path.basename(filePath, path.extname(filePath)).trim() || 'Wallpaper'
    return this.importLocalImageBuffer(buffer, baseName, target)
  }

  public importLocalImageBuffer(
    buffer: Buffer,
    originalName: string,
    target?: WallpaperTarget
  ): { entry: LocalWallpaperView; state: WallpaperPublicState } {
    if (buffer.byteLength === 0) {
      throw new Error('Image data is empty.')
    }
    if (buffer.byteLength > MAX_WALLPAPER_BYTES) {
      throw new Error(
        `Image exceeds maximum allowed size (${Math.round(MAX_WALLPAPER_BYTES / (1024 * 1024))} MB).`
      )
    }

    const format = detectImageFormatFromBuffer(buffer)
    if (!format) {
      throw new Error('Selected file is not a supported raster image (PNG, JPEG, WebP, GIF, or AVIF).')
    }

    fs.mkdirSync(this.wallpapersDir, { recursive: true })
    const id = `local-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`
    const fileName = `${id}${format.ext}`
    const destPath = path.join(this.wallpapersDir, fileName)
    writeBufferAtomic(destPath, buffer)

    const baseName = path.basename(originalName, path.extname(originalName)).trim() || 'Wallpaper'
    const entry: LocalWallpaperEntry = {
      id,
      name: baseName.slice(0, 120),
      fileName,
      mimeType: format.mimeType,
      sizeBytes: buffer.byteLength,
      addedAt: new Date().toISOString()
    }

    this.config.library = [entry, ...this.config.library]

    if (target) {
      this.config[target].mode = 'local'
      this.config[target].localId = id
      this.config[target].lastError = null
      if (target === 'lockscreen') {
        this.config.lockscreen.sameAsHomescreen = false
      }
      this.scheduleTarget(target)
    }

    this.persistConfig()
    const state = this.emitState()
    const entryView = state.library.find((item) => item.id === id)!
    this.onLog?.('info', `Imported wallpaper "${entry.name}" (${entry.fileName})`)
    return { entry: entryView, state }
  }

  public deleteLocalImage(id: string): WallpaperPublicState {
    const existing = this.config.library.find((entry) => entry.id === id)
    if (!existing) {
      return this.getPublicState()
    }

    this.config.library = this.config.library.filter((entry) => entry.id !== id)

    const filePath = path.join(this.wallpapersDir, existing.fileName)
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath)
      }
    } catch (error) {
      this.onLog?.(
        'warn',
        `Failed to delete wallpaper file "${existing.fileName}": ${error instanceof Error ? error.message : String(error)}`
      )
    }

    for (const target of ['homescreen', 'lockscreen'] as const) {
      if (this.config[target].localId === id) {
        this.config[target].localId = null
        if (this.config[target].mode === 'local') {
          this.config[target].mode = 'none'
        }
      }
    }

    this.persistConfig()
    return this.emitState()
  }

  public async refreshOnline(target: WallpaperTarget): Promise<WallpaperPublicState> {
    if (this.inFlight[target]) {
      return this.inFlight[target]!
    }

    const promise = this.doRefreshOnline(target).finally(() => {
      this.inFlight[target] = null
    })
    this.inFlight[target] = promise
    return promise
  }

  private async doRefreshOnline(target: WallpaperTarget): Promise<WallpaperPublicState> {
    const slot = this.config[target]
    if (slot.onlineProvider === 'custom-url') {
      const check = validateCustomWallpaperUrl(slot.customUrl)
      if (!check.valid) {
        slot.lastError = check.error ?? 'Invalid custom wallpaper URL.'
        this.persistConfig()
        this.scheduleTarget(target)
        return this.emitState()
      }
    }

    this.refreshing[target] = true
    slot.lastError = null
    this.emitState()

    try {
      const result = await fetchOnlineWallpaper({
        provider: slot.onlineProvider,
        customUrl: slot.customUrl,
        previousSourceUrl: slot.sourceUrl,
        fetchFn: this.fetchFn
      })

      fs.mkdirSync(this.wallpapersDir, { recursive: true })
      const newFileName = `online-${target}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}${result.ext}`
      const destPath = path.join(this.wallpapersDir, newFileName)
      writeBufferAtomic(destPath, result.buffer)

      const previousCached = slot.cachedFileName
      slot.mode = 'online'
      slot.cachedFileName = newFileName
      slot.lastUpdatedAt = new Date().toISOString()
      slot.attribution = result.attribution
      slot.sourceUrl = result.sourceUrl
      slot.lastError = null
      if (target === 'lockscreen') {
        this.config.lockscreen.sameAsHomescreen = false
      }

      if (previousCached && previousCached !== newFileName) {
        this.cleanupOldOnlineFile(previousCached, target)
      }

      this.persistConfig()
      this.onLog?.('info', `Updated ${target} online wallpaper from ${slot.onlineProvider}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to fetch online wallpaper.'
      slot.lastError = message
      this.persistConfig()
      this.onLog?.('warn', `Failed to update ${target} online wallpaper: ${message}`)
    } finally {
      this.refreshing[target] = false
      this.scheduleTarget(target)
    }

    return this.emitState()
  }

  public replaceConfig(nextConfig: WallpaperConfig): WallpaperPublicState {
    this.config = WallpaperConfigSchema.parse(nextConfig)
    this.pruneMissingReferences()
    this.persistConfig()
    this.scheduleTarget('homescreen')
    this.scheduleTarget('lockscreen')
    return this.emitState()
  }

  public exportLocalAssets(): BundledWallpaperAsset[] {
    const assets: BundledWallpaperAsset[] = []
    for (const entry of this.config.library) {
      if (!isSafeFlatFileName(entry.fileName)) continue
      const fullPath = path.join(this.wallpapersDir, entry.fileName)
      try {
        if (!fs.existsSync(fullPath)) continue
        const stat = fs.statSync(fullPath)
        if (!stat.isFile() || stat.size === 0 || stat.size > MAX_WALLPAPER_BYTES) continue
        const buffer = fs.readFileSync(fullPath)
        assets.push({
          fileName: entry.fileName,
          mimeType: entry.mimeType,
          dataBase64: buffer.toString('base64')
        })
      } catch (error) {
        this.onLog?.(
          'warn',
          `Skipped wallpaper asset "${entry.fileName}" during export: ${error instanceof Error ? error.message : String(error)}`
        )
      }
    }
    return assets
  }

  public importBundledConfig(
    nextConfig: WallpaperConfig,
    assets: BundledWallpaperAsset[] = []
  ): { state: WallpaperPublicState; importedWallpapers: number } {
    fs.mkdirSync(this.wallpapersDir, { recursive: true })
    let importedWallpapers = 0

    for (const asset of assets) {
      if (!isSafeFlatFileName(asset.fileName)) {
        this.onLog?.('warn', `Skipped unsafe wallpaper asset filename "${asset.fileName}" during import`)
        continue
      }
      let buffer: Buffer
      try {
        buffer = Buffer.from(asset.dataBase64, 'base64')
      } catch {
        continue
      }
      if (buffer.byteLength === 0 || buffer.byteLength > MAX_WALLPAPER_BYTES) {
        continue
      }
      if (!detectImageFormatFromBuffer(buffer)) {
        this.onLog?.('warn', `Skipped invalid image asset "${asset.fileName}" during import`)
        continue
      }
      try {
        writeBufferAtomic(path.join(this.wallpapersDir, asset.fileName), buffer)
        importedWallpapers++
      } catch (error) {
        this.onLog?.(
          'warn',
          `Failed to restore wallpaper asset "${asset.fileName}": ${error instanceof Error ? error.message : String(error)}`
        )
      }
    }

    this.config = WallpaperConfigSchema.parse(nextConfig)
    this.pruneMissingReferences()
    this.persistConfig()
    this.scheduleTarget('homescreen')
    this.scheduleTarget('lockscreen')
    return { state: this.emitState(), importedWallpapers }
  }

  private pruneMissingReferences(): boolean {
    let dirty = false
    const keptLibrary: LocalWallpaperEntry[] = []
    for (const entry of this.config.library) {
      const fullPath = path.join(this.wallpapersDir, entry.fileName)
      if (isSafeFlatFileName(entry.fileName) && fs.existsSync(fullPath)) {
        keptLibrary.push(entry)
      } else {
        dirty = true
      }
    }
    if (dirty) {
      this.config.library = keptLibrary
    }

    const validIds = new Set(keptLibrary.map((entry) => entry.id))
    for (const target of ['homescreen', 'lockscreen'] as const) {
      const slot = this.config[target]
      if (slot.localId && !validIds.has(slot.localId)) {
        slot.localId = null
        if (slot.mode === 'local') {
          slot.mode = 'none'
        }
        dirty = true
      }
      if (
        slot.cachedFileName &&
        (!isSafeFlatFileName(slot.cachedFileName) ||
          !fs.existsSync(path.join(this.wallpapersDir, slot.cachedFileName)))
      ) {
        slot.cachedFileName = null
        dirty = true
      }
    }
    return dirty
  }

  public dispose(): void {
    this.clearTimer('homescreen')
    this.clearTimer('lockscreen')
  }

  private cleanupOldOnlineFile(fileName: string, target: WallpaperTarget): void {
    if (!fileName.startsWith(`online-${target}-`)) return
    const otherTarget: WallpaperTarget = target === 'homescreen' ? 'lockscreen' : 'homescreen'
    if (this.config[otherTarget].cachedFileName === fileName) return
    const fullPath = path.join(this.wallpapersDir, fileName)
    try {
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath)
      }
    } catch {
      // Non-fatal cleanup error
    }
  }

  private clearTimer(target: WallpaperTarget): void {
    const existing = this.timers[target]
    if (existing) {
      clearTimeout(existing)
      this.timers[target] = null
    }
  }

  private scheduleTarget(target: WallpaperTarget): void {
    this.clearTimer(target)
    if (this.isTestMode) return

    if (target === 'lockscreen' && this.config.lockscreen.sameAsHomescreen) {
      return
    }

    const slot = this.config[target]
    if (slot.mode !== 'online') return

    const intervalMs = WALLPAPER_REFRESH_INTERVAL_MS[slot.refreshInterval]
    if (!intervalMs) return

    let delayMs: number
    if (slot.lastError) {
      delayMs = Math.min(intervalMs, FAILURE_BACKOFF_MAX_MS)
    } else if (!slot.lastUpdatedAt || !slot.cachedFileName) {
      delayMs = 5_000
    } else {
      const elapsed = Date.now() - Date.parse(slot.lastUpdatedAt)
      if (!Number.isFinite(elapsed) || elapsed >= intervalMs) {
        delayMs = 5_000
      } else {
        delayMs = Math.max(5_000, intervalMs - elapsed)
      }
    }

    this.timers[target] = setTimeout(() => {
      this.timers[target] = null
      void this.refreshOnline(target)
    }, delayMs)
  }

  private persistConfig(): void {
    this.store.save(this.config, { backup: this.shouldBackup() })
  }

  private emitState(): WallpaperPublicState {
    const publicState = this.getPublicState()
    this.onStateChanged?.(publicState)
    return publicState
  }
}

function isSafeFlatFileName(fileName: string): boolean {
  if (!fileName || fileName.includes('..') || fileName.includes('/') || fileName.includes('\\')) {
    return false
  }
  return path.basename(fileName) === fileName
}

export function createWallpaperManager(
  userDataDir: string,
  options: Omit<WallpaperManagerOptions, 'store' | 'wallpapersDir'> = {}
): WallpaperManager {
  const store = new ConfigStore<WallpaperConfig>({
    filePath: path.join(userDataDir, 'config', 'wallpaper.json'),
    format: 'json',
    schema: WallpaperConfigSchema,
    defaults: DEFAULT_WALLPAPER_CONFIG,
    maxBackups: 10
  })

  return new WallpaperManager({
    store,
    wallpapersDir: path.join(userDataDir, 'wallpapers'),
    ...options
  })
}
