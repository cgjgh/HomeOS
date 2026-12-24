import { join } from 'node:path'
import { WebContentsView, type BrowserWindow, type Certificate, type Session } from 'electron'
import type { AppSettings } from '@shared/schemas'
import { VIEW_INPUT_CHANNELS } from '@shared/viewInputChannels'
import { isAllowedServiceUrl } from '@shared/servicesSchemas'
import {
  isSameOriginUrl,
  normalizeHostKey,
  type ViewBounds,
  type ViewNavAction,
  type ViewPoolStatus,
  type ViewShowInput,
  type ViewState
} from '@shared/viewsSchemas'
import type { TlsTrustStore } from '../security/tlsTrustStore'
import { WindowEffectsController } from '../window/windowEffects'

export const ALLOWED_EMBEDDED_PERMISSIONS = new Set([
  'fullscreen',
  'clipboard-sanitized-write'
])

export function isAllowedEmbeddedPermission(permission: string): boolean {
  return ALLOWED_EMBEDDED_PERMISSIONS.has(permission)
}

const configuredSessions = new WeakSet<Session>()

export interface ViewHandle {
  readonly id: number
  setBounds(bounds: ViewBounds): void
  loadURL(url: string): Promise<void>
  getURL(): string
  getTitle(): string
  canGoBack(): boolean
  canGoForward(): boolean
  goBack(): void
  goForward(): void
  reload(): void
  reloadIgnoringCache(): void
  setZoomFactor(factor: number): void
  getZoomFactor(): number
  clearStorageData(): Promise<void>
  insertCSS?(css: string): Promise<string>
  removeInsertedCSS?(key: string): Promise<void>
  setRestrictOrigin?(allowedOriginBaseUrl: string | null): void
  send(channel: string, payload: unknown): void
  destroy(): void
  attach(): void
  detach(): void
  on(event: 'did-start-loading', listener: () => void): void
  on(event: 'did-stop-loading', listener: () => void): void
  on(event: 'did-finish-load', listener: () => void): void
  on(
    event: 'did-fail-load',
    listener: (errorCode: number, errorDescription: string, validatedURL: string, isMainFrame: boolean) => void
  ): void
  on(event: 'page-title-updated', listener: (title: string) => void): void
  on(event: 'did-navigate', listener: (url: string) => void): void
  on(event: 'did-navigate-in-page', listener: (url: string, isMainFrame: boolean) => void): void
  on(event: 'render-process-gone', listener: (reason: string) => void): void
  on(event: 'unresponsive', listener: () => void): void
  on(event: 'responsive', listener: () => void): void
  on(event: 'navigation-blocked', listener: (url: string) => void): void
}

export type ViewHandleFactory = (serviceId: string) => ViewHandle

interface ManagedView {
  serviceId: string
  handle: ViewHandle
  effects: WindowEffectsController
  lastRequestedUrl: string
  restrictToOrigin: boolean
  state: ViewState
}

const DEFAULT_BOUNDS: ViewBounds = { x: 0, y: 0, width: 0, height: 0 }

export interface ViewManagerOptions {
  maxWarmViews: number
  tlsTrustStore: TlsTrustStore
  createView: ViewHandleFactory
  initialEffects?: Pick<AppSettings, 'showCursor' | 'reducedMotion'>
  onStateChanged?: (state: ViewState) => void
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void
}

function clampZoomFactor(factor: number): number {
  if (!Number.isFinite(factor)) return 1
  return Number(Math.max(0.5, Math.min(2.0, factor)).toFixed(2))
}

export class ViewManager {
  private readonly views = new Map<string, ManagedView>()
  private readonly webContentsToService = new Map<number, string>()
  private readonly tlsTrustStore: TlsTrustStore
  private readonly createView: ViewHandleFactory
  private readonly onStateChanged?: (state: ViewState) => void
  private readonly onLog?: (level: 'info' | 'warn' | 'error', message: string) => void

  private maxWarmViews: number
  private effectsSettings: Pick<AppSettings, 'showCursor' | 'reducedMotion'>
  private activeServiceId: string | null = null
  private overlayHidden = false
  private lastBounds: ViewBounds = { ...DEFAULT_BOUNDS }

  constructor(options: ViewManagerOptions) {
    this.maxWarmViews = Math.max(1, Math.round(options.maxWarmViews))
    this.tlsTrustStore = options.tlsTrustStore
    this.createView = options.createView
    this.effectsSettings = options.initialEffects ?? { showCursor: true, reducedMotion: false }
    this.onStateChanged = options.onStateChanged
    this.onLog = options.onLog
  }

  public async applyEffects(
    settings: Pick<AppSettings, 'showCursor' | 'reducedMotion'>
  ): Promise<void> {
    this.effectsSettings = {
      showCursor: settings.showCursor,
      reducedMotion: settings.reducedMotion
    }
    await Promise.all(Array.from(this.views.values(), (entry) => this.applyEffectsToEntry(entry)))
  }

  public ownsWebContents(webContentsId: number): boolean {
    return this.webContentsToService.has(webContentsId)
  }

  public getServiceIdForWebContents(webContentsId: number): string | null {
    return this.webContentsToService.get(webContentsId) ?? null
  }

  public isActiveService(serviceId: string): boolean {
    return this.activeServiceId === serviceId
  }

  public sendKeyboardKey(serviceId: string, key: string): boolean {
    const entry = this.views.get(serviceId)
    if (!entry) return false
    entry.handle.send(VIEW_INPUT_CHANNELS.KEY, key)
    return true
  }

  public setMaxWarmViews(maxWarmViews: number): ViewPoolStatus {
    this.maxWarmViews = Math.max(1, Math.round(maxWarmViews))
    this.evictIfNeeded()
    return this.getPoolStatus()
  }

  public showView(input: ViewShowInput): ViewState {
    const { serviceId, url, bounds, zoomFactor, restrictToOrigin } = input
    this.lastBounds = normalizeBounds(bounds)

    let entry = this.views.get(serviceId)
    let needsLoad = false

    if (entry && entry.state.crashed) {
      this.destroyManagedEntry(serviceId, entry)
      entry = undefined
    }

    if (entry) {
      // Touch for LRU ordering (Map preserves insertion order; newest sits at end)
      this.views.delete(serviceId)
      this.views.set(serviceId, entry)

      if (zoomFactor !== undefined) {
        const nextZoom = clampZoomFactor(zoomFactor)
        entry.state.zoomFactor = nextZoom
        entry.handle.setZoomFactor(nextZoom)
      }

      if (restrictToOrigin !== undefined) {
        entry.restrictToOrigin = Boolean(restrictToOrigin)
      }
      entry.handle.setRestrictOrigin?.(entry.restrictToOrigin ? url : null)

      if (entry.lastRequestedUrl !== url) {
        entry.lastRequestedUrl = url
        entry.state = {
          ...entry.state,
          url,
          error: null,
          certError: null,
          crashed: false,
          crashReason: null,
          unresponsive: false,
          blockedNavigationUrl: null
        }
        needsLoad = true
      }
    } else {
      const initialZoom = clampZoomFactor(zoomFactor ?? 1)
      entry = this.createManagedView(serviceId, url, initialZoom, Boolean(restrictToOrigin))
      this.views.set(serviceId, entry)
      this.webContentsToService.set(entry.handle.id, serviceId)
      needsLoad = true
    }

    this.activeServiceId = serviceId
    this.evictIfNeeded()
    this.syncAttachment()

    if (needsLoad) {
      entry.state.loading = true
      this.emitState(entry.state)
      void entry.handle.loadURL(url).catch(() => {
        // Specific failures arrive via did-fail-load / certificate-error
      })
    } else {
      this.refreshNavFlags(entry)
      this.emitState(entry.state)
    }

    return { ...entry.state }
  }

  public hideAll(): ViewPoolStatus {
    this.activeServiceId = null
    this.syncAttachment()
    return this.getPoolStatus()
  }

  public setBounds(bounds: ViewBounds): void {
    this.lastBounds = normalizeBounds(bounds)
    this.syncAttachment()
  }

  public setOverlayHidden(hidden: boolean): ViewPoolStatus {
    this.overlayHidden = hidden
    this.syncAttachment()
    return this.getPoolStatus()
  }

  public navigate(serviceId: string, action: ViewNavAction): ViewState | null {
    const entry = this.views.get(serviceId)
    if (!entry) return null

    if ((action === 'reload' || action === 'force-reload') && entry.state.crashed) {
      const urlToLoad = entry.lastRequestedUrl
      const zoomToApply = entry.state.zoomFactor
      const restrictToOrigin = entry.restrictToOrigin
      this.destroyManagedEntry(serviceId, entry)
      const fresh = this.createManagedView(serviceId, urlToLoad, zoomToApply, restrictToOrigin)
      this.views.set(serviceId, fresh)
      this.webContentsToService.set(fresh.handle.id, serviceId)
      fresh.state.loading = true
      this.syncAttachment()
      this.emitState(fresh.state)
      void fresh.handle.loadURL(urlToLoad).catch(() => {
        // Specific failures arrive via did-fail-load / certificate-error
      })
      return { ...fresh.state }
    }

    if (action === 'back' && entry.handle.canGoBack()) {
      entry.handle.goBack()
    } else if (action === 'forward' && entry.handle.canGoForward()) {
      entry.handle.goForward()
    } else if (action === 'reload') {
      entry.state.error = null
      entry.state.certError = null
      entry.state.unresponsive = false
      entry.state.blockedNavigationUrl = null
      this.emitState(entry.state)
      entry.handle.reload()
    } else if (action === 'force-reload') {
      entry.state.error = null
      entry.state.certError = null
      entry.state.unresponsive = false
      entry.state.blockedNavigationUrl = null
      this.emitState(entry.state)
      entry.handle.reloadIgnoringCache()
    }

    this.refreshNavFlags(entry)
    return { ...entry.state }
  }

  public setZoom(serviceId: string, zoomFactor: number): ViewState | null {
    const entry = this.views.get(serviceId)
    if (!entry) return null
    const clamped = clampZoomFactor(zoomFactor)
    entry.state.zoomFactor = clamped
    entry.handle.setZoomFactor(clamped)
    this.emitState(entry.state)
    return { ...entry.state }
  }

  public async clearSession(serviceId: string): Promise<ViewState | null> {
    const entry = this.views.get(serviceId)
    if (!entry) return null
    await entry.handle.clearStorageData()
    this.onLog?.('info', `Cleared session storage and cache for service "${serviceId}"`)
    return this.navigate(serviceId, 'force-reload')
  }

  public handleCertificateError(
    webContentsId: number,
    url: string,
    error: string,
    certificate: Pick<Certificate, 'fingerprint' | 'issuerName' | 'validExpiry'>
  ): boolean {
    const serviceId = this.webContentsToService.get(webContentsId)
    if (!serviceId) return false

    const host = normalizeHostKey(url)
    if (this.tlsTrustStore.isTrusted(host, certificate.fingerprint)) {
      const entry = this.views.get(serviceId)
      if (entry && entry.state.certError) {
        entry.state.certError = null
        this.emitState(entry.state)
      }
      return true
    }

    const entry = this.views.get(serviceId)
    if (entry) {
      entry.state.loading = false
      entry.state.error = null
      entry.state.certError = {
        url,
        host,
        error,
        fingerprint: certificate.fingerprint,
        issuerName: certificate.issuerName || 'Unknown issuer',
        validExpiry: certificate.validExpiry ?? 0
      }
      this.emitState(entry.state)
    }

    return false
  }

  public getState(serviceId: string): ViewState | null {
    const entry = this.views.get(serviceId)
    return entry ? { ...entry.state } : null
  }

  public getPoolStatus(): ViewPoolStatus {
    // Return MRU -> LRU order for UI display
    const warmServiceIds = Array.from(this.views.keys()).reverse()
    return {
      maxWarmViews: this.maxWarmViews,
      activeServiceId: this.activeServiceId,
      overlayHidden: this.overlayHidden,
      warmServiceIds
    }
  }

  public destroyView(serviceId: string): ViewPoolStatus {
    const entry = this.views.get(serviceId)
    if (!entry) return this.getPoolStatus()

    if (this.activeServiceId === serviceId) {
      this.activeServiceId = null
    }
    entry.handle.detach()
    this.webContentsToService.delete(entry.handle.id)
    this.views.delete(serviceId)
    entry.handle.destroy()
    return this.getPoolStatus()
  }

  public destroyAll(): void {
    for (const entry of this.views.values()) {
      entry.handle.detach()
      entry.handle.destroy()
    }
    this.views.clear()
    this.webContentsToService.clear()
    this.activeServiceId = null
  }

  private destroyManagedEntry(serviceId: string, entry: ManagedView): void {
    entry.handle.detach()
    this.webContentsToService.delete(entry.handle.id)
    this.views.delete(serviceId)
    entry.handle.destroy()
  }

  private async applyEffectsToEntry(entry: ManagedView): Promise<void> {
    if (!entry.handle.insertCSS || !entry.handle.removeInsertedCSS) return
    const wc = {
      insertCSS: (css: string) => entry.handle.insertCSS!(css),
      removeInsertedCSS: (key: string) => entry.handle.removeInsertedCSS!(key)
    }
    await entry.effects.applyAll(wc, this.effectsSettings).catch(() => undefined)
  }

  private createManagedView(
    serviceId: string,
    url: string,
    initialZoom = 1,
    restrictToOrigin = false
  ): ManagedView {
    const handle = this.createView(serviceId)
    handle.setZoomFactor(initialZoom)
    handle.setRestrictOrigin?.(restrictToOrigin ? url : null)
    const entry: ManagedView = {
      serviceId,
      handle,
      effects: new WindowEffectsController(),
      lastRequestedUrl: url,
      restrictToOrigin,
      state: {
        serviceId,
        url,
        title: '',
        loading: false,
        canGoBack: false,
        canGoForward: false,
        error: null,
        certError: null,
        zoomFactor: initialZoom,
        crashed: false,
        crashReason: null,
        unresponsive: false,
        blockedNavigationUrl: null
      }
    }

    handle.on('did-start-loading', () => {
      entry.state.loading = true
      entry.state.error = null
      this.refreshNavFlags(entry)
      this.emitState(entry.state)
    })

    handle.on('did-stop-loading', () => {
      entry.state.loading = false
      const currentUrl = handle.getURL()
      if (currentUrl) entry.state.url = currentUrl
      const currentTitle = handle.getTitle()
      if (currentTitle) entry.state.title = currentTitle
      this.refreshNavFlags(entry)
      this.emitState(entry.state)
    })

    handle.on('did-finish-load', () => {
      entry.effects.resetKeys()
      void this.applyEffectsToEntry(entry)
    })

    handle.on('did-fail-load', (errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame) return
      // ERR_ABORTED (-3) fires routinely on redirects and manual navigation cancels
      if (errorCode === -3) return
      entry.state.loading = false
      // Preserve actionable certError if certificate-error already fired for this load
      if (!entry.state.certError) {
        entry.state.error = {
          code: errorCode,
          description: errorDescription || 'Failed to load page',
          url: validatedURL || entry.state.url
        }
      }
      this.refreshNavFlags(entry)
      this.emitState(entry.state)
    })

    handle.on('page-title-updated', (title) => {
      entry.state.title = title
      this.emitState(entry.state)
    })

    handle.on('did-navigate', (nextUrl) => {
      entry.state.url = nextUrl
      entry.state.error = null
      entry.state.certError = null
      entry.state.blockedNavigationUrl = null
      this.refreshNavFlags(entry)
      this.emitState(entry.state)
    })

    handle.on('did-navigate-in-page', (nextUrl, isMainFrame) => {
      if (!isMainFrame) return
      entry.state.url = nextUrl
      this.refreshNavFlags(entry)
      this.emitState(entry.state)
    })

    handle.on('render-process-gone', (reason) => {
      entry.state.loading = false
      entry.state.crashed = true
      entry.state.crashReason = reason || 'crashed'
      entry.state.unresponsive = false
      entry.handle.detach()
      this.onLog?.('error', `Embedded view "${serviceId}" render process gone (${entry.state.crashReason})`)
      this.emitState(entry.state)
    })

    handle.on('unresponsive', () => {
      entry.state.unresponsive = true
      this.onLog?.('warn', `Embedded view "${serviceId}" became unresponsive`)
      this.emitState(entry.state)
    })

    handle.on('responsive', () => {
      entry.state.unresponsive = false
      this.emitState(entry.state)
    })

    handle.on('navigation-blocked', (blockedUrl) => {
      entry.state.blockedNavigationUrl = blockedUrl
      this.onLog?.('warn', `Blocked navigation to "${blockedUrl}" in service "${serviceId}"`)
      this.emitState(entry.state)
    })

    return entry
  }

  private evictIfNeeded(): void {
    while (this.views.size > this.maxWarmViews) {
      // Find oldest key that is not currently active
      let keyToEvict: string | null = null
      for (const key of this.views.keys()) {
        if (key !== this.activeServiceId) {
          keyToEvict = key
          break
        }
      }
      if (!keyToEvict) break
      this.destroyView(keyToEvict)
    }
  }

  private syncAttachment(): void {
    const canShowActive =
      this.activeServiceId !== null &&
      !this.overlayHidden &&
      this.lastBounds.width > 0 &&
      this.lastBounds.height > 0

    for (const [serviceId, entry] of this.views.entries()) {
      if (canShowActive && serviceId === this.activeServiceId && !entry.state.crashed) {
        entry.handle.attach()
        entry.handle.setBounds(this.lastBounds)
      } else {
        entry.handle.detach()
      }
    }
  }

  private refreshNavFlags(entry: ManagedView): void {
    entry.state.canGoBack = entry.handle.canGoBack()
    entry.state.canGoForward = entry.handle.canGoForward()
  }

  private emitState(state: ViewState): void {
    this.onStateChanged?.({ ...state })
  }
}

function normalizeBounds(bounds: ViewBounds): ViewBounds {
  return {
    x: Math.max(0, Math.round(bounds.x)),
    y: Math.max(0, Math.round(bounds.y)),
    width: Math.max(0, Math.round(bounds.width)),
    height: Math.max(0, Math.round(bounds.height))
  }
}

export function createElectronViewFactory(
  getMainWindow: () => BrowserWindow | null,
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void
): ViewHandleFactory {
  return (serviceId: string): ViewHandle => {
    const view = new WebContentsView({
      webPreferences: {
        preload: join(__dirname, '../preload/view-input.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        partition: `persist:service-${serviceId}`
      }
    })

    const wc = view.webContents
    let allowedOriginBaseUrl: string | null = null
    const blockedListeners: Array<(url: string) => void> = []
    const emitBlocked = (url: string): void => {
      for (const listener of blockedListeners) {
        listener(url)
      }
    }

    if (!configuredSessions.has(wc.session)) {
      configuredSessions.add(wc.session)
      wc.session.setPermissionRequestHandler((_wc, permission, callback) => {
        const allowed = isAllowedEmbeddedPermission(permission)
        if (!allowed) {
          onLog?.('warn', `Denied permission "${permission}" in service "${serviceId}"`)
        }
        callback(allowed)
      })
      wc.session.setPermissionCheckHandler((_wc, permission) =>
        isAllowedEmbeddedPermission(permission)
      )
      wc.session.on('will-download', (_event, item) => {
        item.cancel()
        onLog?.('warn', `Blocked download "${item.getFilename()}" in service "${serviceId}"`)
      })
    }

    wc.on('will-navigate', (event, url) => {
      if (!isAllowedServiceUrl(url)) {
        event.preventDefault()
        emitBlocked(url)
        return
      }
      if (allowedOriginBaseUrl && !isSameOriginUrl(allowedOriginBaseUrl, url)) {
        event.preventDefault()
        emitBlocked(url)
      }
    })

    wc.setWindowOpenHandler(({ url }) => {
      if (!isAllowedServiceUrl(url)) {
        emitBlocked(url)
        return { action: 'deny' }
      }
      if (allowedOriginBaseUrl && !isSameOriginUrl(allowedOriginBaseUrl, url)) {
        emitBlocked(url)
        return { action: 'deny' }
      }
      void wc.loadURL(url)
      return { action: 'deny' }
    })

    return {
      id: wc.id,
      setBounds: (bounds) => {
        if (!wc.isDestroyed()) {
          view.setBounds(bounds)
        }
      },
      loadURL: async (url) => {
        if (!wc.isDestroyed()) {
          await wc.loadURL(url)
        }
      },
      getURL: () => (wc.isDestroyed() ? '' : wc.getURL()),
      getTitle: () => (wc.isDestroyed() ? '' : wc.getTitle()),
      canGoBack: () => (!wc.isDestroyed() ? wc.navigationHistory.canGoBack() : false),
      canGoForward: () => (!wc.isDestroyed() ? wc.navigationHistory.canGoForward() : false),
      goBack: () => {
        if (!wc.isDestroyed() && wc.navigationHistory.canGoBack()) {
          wc.navigationHistory.goBack()
        }
      },
      goForward: () => {
        if (!wc.isDestroyed() && wc.navigationHistory.canGoForward()) {
          wc.navigationHistory.goForward()
        }
      },
      reload: () => {
        if (!wc.isDestroyed()) wc.reload()
      },
      reloadIgnoringCache: () => {
        if (!wc.isDestroyed()) wc.reloadIgnoringCache()
      },
      setZoomFactor: (factor) => {
        if (!wc.isDestroyed()) wc.setZoomFactor(clampZoomFactor(factor))
      },
      getZoomFactor: () => (wc.isDestroyed() ? 1 : wc.getZoomFactor()),
      clearStorageData: async () => {
        if (wc.isDestroyed()) return
        await wc.session.clearStorageData()
        await wc.session.clearCache()
      },
      insertCSS: (css) =>
        wc.isDestroyed() ? Promise.resolve('') : wc.insertCSS(css, { cssOrigin: 'user' }),
      removeInsertedCSS: (key) =>
        wc.isDestroyed() ? Promise.resolve() : wc.removeInsertedCSS(key),
      setRestrictOrigin: (baseUrl) => {
        allowedOriginBaseUrl = baseUrl
      },
      send: (channel, payload) => {
        if (!wc.isDestroyed()) {
          wc.send(channel, payload)
        }
      },
      destroy: () => {
        if (!wc.isDestroyed()) {
          wc.close()
        }
      },
      attach: () => {
        const win = getMainWindow()
        if (!win || win.isDestroyed() || wc.isDestroyed()) return
        if (!win.contentView.children.includes(view)) {
          win.contentView.addChildView(view)
        }
      },
      detach: () => {
        const win = getMainWindow()
        if (!win || win.isDestroyed()) return
        if (win.contentView.children.includes(view)) {
          win.contentView.removeChildView(view)
        }
      },
      on: (event, listener) => {
        if (event === 'did-start-loading') {
          wc.on('did-start-loading', listener as () => void)
        } else if (event === 'did-stop-loading') {
          wc.on('did-stop-loading', listener as () => void)
        } else if (event === 'did-finish-load') {
          wc.on('did-finish-load', listener as () => void)
        } else if (event === 'did-fail-load') {
          wc.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
            ;(listener as (c: number, d: string, u: string, m: boolean) => void)(
              code,
              desc,
              url,
              isMainFrame
            )
          })
        } else if (event === 'page-title-updated') {
          wc.on('page-title-updated', (_e, title) => {
            ;(listener as (t: string) => void)(title)
          })
        } else if (event === 'did-navigate') {
          wc.on('did-navigate', (_e, url) => {
            ;(listener as (u: string) => void)(url)
          })
        } else if (event === 'did-navigate-in-page') {
          wc.on('did-navigate-in-page', (_e, url, isMainFrame) => {
            ;(listener as (u: string, m: boolean) => void)(url, isMainFrame)
          })
        } else if (event === 'render-process-gone') {
          wc.on('render-process-gone', (_e, details) => {
            ;(listener as (reason: string) => void)(details.reason)
          })
        } else if (event === 'unresponsive') {
          wc.on('unresponsive', listener as () => void)
        } else if (event === 'responsive') {
          wc.on('responsive', listener as () => void)
        } else if (event === 'navigation-blocked') {
          blockedListeners.push(listener as (url: string) => void)
        }
      }
    }
  }
}
