import { join } from 'node:path'
import { WebContentsView, type BrowserWindow, type Certificate } from 'electron'
import { VIEW_INPUT_CHANNELS } from '@shared/viewInputChannels'
import { isAllowedServiceUrl } from '@shared/servicesSchemas'
import {
  normalizeHostKey,
  type ViewBounds,
  type ViewNavAction,
  type ViewPoolStatus,
  type ViewShowInput,
  type ViewState
} from '@shared/viewsSchemas'
import type { TlsTrustStore } from '../security/tlsTrustStore'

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
  send(channel: string, payload: unknown): void
  destroy(): void
  attach(): void
  detach(): void
  on(event: 'did-start-loading', listener: () => void): void
  on(event: 'did-stop-loading', listener: () => void): void
  on(
    event: 'did-fail-load',
    listener: (errorCode: number, errorDescription: string, validatedURL: string, isMainFrame: boolean) => void
  ): void
  on(event: 'page-title-updated', listener: (title: string) => void): void
  on(event: 'did-navigate', listener: (url: string) => void): void
  on(event: 'did-navigate-in-page', listener: (url: string, isMainFrame: boolean) => void): void
}

export type ViewHandleFactory = (serviceId: string) => ViewHandle

interface ManagedView {
  serviceId: string
  handle: ViewHandle
  lastRequestedUrl: string
  state: ViewState
}

const DEFAULT_BOUNDS: ViewBounds = { x: 0, y: 0, width: 0, height: 0 }

export interface ViewManagerOptions {
  maxWarmViews: number
  tlsTrustStore: TlsTrustStore
  createView: ViewHandleFactory
  onStateChanged?: (state: ViewState) => void
}

export class ViewManager {
  private readonly views = new Map<string, ManagedView>()
  private readonly webContentsToService = new Map<number, string>()
  private readonly tlsTrustStore: TlsTrustStore
  private readonly createView: ViewHandleFactory
  private readonly onStateChanged?: (state: ViewState) => void

  private maxWarmViews: number
  private activeServiceId: string | null = null
  private overlayHidden = false
  private lastBounds: ViewBounds = { ...DEFAULT_BOUNDS }

  constructor(options: ViewManagerOptions) {
    this.maxWarmViews = Math.max(1, Math.round(options.maxWarmViews))
    this.tlsTrustStore = options.tlsTrustStore
    this.createView = options.createView
    this.onStateChanged = options.onStateChanged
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
    const { serviceId, url, bounds } = input
    this.lastBounds = normalizeBounds(bounds)

    let entry = this.views.get(serviceId)
    let needsLoad = false

    if (entry) {
      // Touch for LRU ordering (Map preserves insertion order; newest sits at end)
      this.views.delete(serviceId)
      this.views.set(serviceId, entry)

      if (entry.lastRequestedUrl !== url) {
        entry.lastRequestedUrl = url
        entry.state = {
          ...entry.state,
          url,
          error: null,
          certError: null
        }
        needsLoad = true
      }
    } else {
      entry = this.createManagedView(serviceId, url)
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

    if (action === 'back' && entry.handle.canGoBack()) {
      entry.handle.goBack()
    } else if (action === 'forward' && entry.handle.canGoForward()) {
      entry.handle.goForward()
    } else if (action === 'reload') {
      entry.state.error = null
      entry.state.certError = null
      this.emitState(entry.state)
      entry.handle.reload()
    } else if (action === 'force-reload') {
      entry.state.error = null
      entry.state.certError = null
      this.emitState(entry.state)
      entry.handle.reloadIgnoringCache()
    }

    this.refreshNavFlags(entry)
    return { ...entry.state }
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

  private createManagedView(serviceId: string, url: string): ManagedView {
    const handle = this.createView(serviceId)
    const entry: ManagedView = {
      serviceId,
      handle,
      lastRequestedUrl: url,
      state: {
        serviceId,
        url,
        title: '',
        loading: false,
        canGoBack: false,
        canGoForward: false,
        error: null,
        certError: null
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
      this.refreshNavFlags(entry)
      this.emitState(entry.state)
    })

    handle.on('did-navigate-in-page', (nextUrl, isMainFrame) => {
      if (!isMainFrame) return
      entry.state.url = nextUrl
      this.refreshNavFlags(entry)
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
      if (canShowActive && serviceId === this.activeServiceId) {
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

export function createElectronViewFactory(getMainWindow: () => BrowserWindow | null): ViewHandleFactory {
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
    wc.setWindowOpenHandler(({ url }) => {
      if (isAllowedServiceUrl(url)) {
        void wc.loadURL(url)
      }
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
        }
      }
    }
  }
}
