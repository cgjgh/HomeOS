import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTlsTrustStore, type TlsTrustStore } from '@main/security/tlsTrustStore'
import {
  isAllowedEmbeddedPermission,
  ViewManager,
  type ViewHandle
} from '@main/views/viewManager'
import { isSameOriginUrl, type ViewBounds, type ViewState } from '@shared/viewsSchemas'

interface FakeView extends ViewHandle {
  attached: boolean
  destroyed: boolean
  bounds: ViewBounds
  history: string[]
  historyIdx: number
  emit: (event: string, ...args: unknown[]) => void
  loadURLSpy: ReturnType<typeof vi.fn>
  reloadSpy: ReturnType<typeof vi.fn>
  reloadIgnoringCacheSpy: ReturnType<typeof vi.fn>
  clearStorageDataSpy: ReturnType<typeof vi.fn>
  sendSpy: ReturnType<typeof vi.fn>
  insertCSSSpy: ReturnType<typeof vi.fn>
  removeInsertedCSSSpy: ReturnType<typeof vi.fn>
  setRestrictOriginSpy: ReturnType<typeof vi.fn>
  zoomFactor: number
}

function createFakeViewFactory() {
  let nextId = 1
  const created = new Map<string, FakeView>()

  const factory = (serviceId: string): FakeView => {
    const id = nextId++
    const listeners = new Map<string, Array<(...args: unknown[]) => void>>()
    const loadURLSpy = vi.fn(async (url: string) => {
      fake.history = fake.history.slice(0, fake.historyIdx + 1)
      fake.history.push(url)
      fake.historyIdx = fake.history.length - 1
    })
    const reloadSpy = vi.fn()
    const reloadIgnoringCacheSpy = vi.fn()
    const clearStorageDataSpy = vi.fn(async () => undefined)
    const sendSpy = vi.fn()
    let nextCssKey = 1
    const insertCSSSpy = vi.fn(async () => `css-${nextCssKey++}`)
    const removeInsertedCSSSpy = vi.fn(async () => undefined)
    const setRestrictOriginSpy = vi.fn()

    const fake: FakeView = {
      id,
      attached: false,
      destroyed: false,
      bounds: { x: 0, y: 0, width: 0, height: 0 },
      history: [],
      historyIdx: -1,
      zoomFactor: 1,
      loadURLSpy,
      reloadSpy,
      reloadIgnoringCacheSpy,
      clearStorageDataSpy,
      sendSpy,
      insertCSSSpy,
      removeInsertedCSSSpy,
      setRestrictOriginSpy,
      setBounds: (b) => {
        fake.bounds = b
      },
      loadURL: loadURLSpy,
      getURL: () => fake.history[fake.historyIdx] ?? '',
      getTitle: () => `Title of ${serviceId}`,
      canGoBack: () => fake.historyIdx > 0,
      canGoForward: () => fake.historyIdx < fake.history.length - 1,
      goBack: () => {
        if (fake.historyIdx > 0) fake.historyIdx--
      },
      goForward: () => {
        if (fake.historyIdx < fake.history.length - 1) fake.historyIdx++
      },
      reload: reloadSpy,
      reloadIgnoringCache: reloadIgnoringCacheSpy,
      setZoomFactor: (factor) => {
        fake.zoomFactor = factor
      },
      getZoomFactor: () => fake.zoomFactor,
      clearStorageData: clearStorageDataSpy,
      insertCSS: insertCSSSpy,
      removeInsertedCSS: removeInsertedCSSSpy,
      setRestrictOrigin: setRestrictOriginSpy,
      send: sendSpy,
      destroy: () => {
        fake.destroyed = true
      },
      attach: () => {
        fake.attached = true
      },
      detach: () => {
        fake.attached = false
      },
      on: (event, listener) => {
        const list = listeners.get(event) ?? []
        list.push(listener as (...args: unknown[]) => void)
        listeners.set(event, list)
      },
      emit: (event, ...args) => {
        for (const fn of listeners.get(event) ?? []) {
          fn(...args)
        }
      }
    }

    created.set(serviceId, fake)
    return fake
  }

  return { factory, created }
}

const BOUNDS: ViewBounds = { x: 240, y: 64, width: 1040, height: 736 }

describe('ViewManager', () => {
  let tempDir: string
  let tlsStore: TlsTrustStore

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-view-manager-'))
    tlsStore = createTlsTrustStore(tempDir)
    tlsStore.load()
  })

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })

  it('creates, attaches, bounds, and loads a view on showView', () => {
    const { factory, created } = createFakeViewFactory()
    const events: ViewState[] = []
    const manager = new ViewManager({
      maxWarmViews: 4,
      tlsTrustStore: tlsStore,
      createView: factory,
      onStateChanged: (s) => events.push(s)
    })

    manager.showView({ serviceId: 'svc-a', url: 'http://127.0.0.1:8001', bounds: BOUNDS })
    const viewA = created.get('svc-a')!

    expect(viewA.attached).toBe(true)
    expect(viewA.bounds).toEqual(BOUNDS)
    expect(viewA.loadURLSpy).toHaveBeenCalledWith('http://127.0.0.1:8001')
    expect(manager.ownsWebContents(viewA.id)).toBe(true)
    expect(events.length).toBeGreaterThanOrEqual(1)
  })

  it('reuses warm views without reloading URL when switching back', () => {
    const { factory, created } = createFakeViewFactory()
    const manager = new ViewManager({
      maxWarmViews: 4,
      tlsTrustStore: tlsStore,
      createView: factory
    })

    manager.showView({ serviceId: 'svc-a', url: 'http://127.0.0.1:8001', bounds: BOUNDS })
    manager.showView({ serviceId: 'svc-b', url: 'http://127.0.0.1:8002', bounds: BOUNDS })
    expect(created.get('svc-a')!.attached).toBe(false)
    expect(created.get('svc-b')!.attached).toBe(true)

    manager.showView({ serviceId: 'svc-a', url: 'http://127.0.0.1:8001', bounds: BOUNDS })
    expect(created.get('svc-a')!.attached).toBe(true)
    expect(created.get('svc-a')!.loadURLSpy).toHaveBeenCalledTimes(1)
    expect(manager.getPoolStatus().warmServiceIds).toEqual(['svc-a', 'svc-b'])
  })

  it('evicts least-recently-used view when pool exceeds maxWarmViews', () => {
    const { factory, created } = createFakeViewFactory()
    const manager = new ViewManager({
      maxWarmViews: 2,
      tlsTrustStore: tlsStore,
      createView: factory
    })

    manager.showView({ serviceId: 'svc-1', url: 'http://127.0.0.1:1', bounds: BOUNDS })
    manager.showView({ serviceId: 'svc-2', url: 'http://127.0.0.1:2', bounds: BOUNDS })
    // Touch svc-1 so svc-2 becomes LRU
    manager.showView({ serviceId: 'svc-1', url: 'http://127.0.0.1:1', bounds: BOUNDS })
    manager.showView({ serviceId: 'svc-3', url: 'http://127.0.0.1:3', bounds: BOUNDS })

    expect(created.get('svc-2')!.destroyed).toBe(true)
    expect(created.get('svc-1')!.destroyed).toBe(false)
    expect(created.get('svc-3')!.destroyed).toBe(false)
    expect(manager.getPoolStatus().warmServiceIds).toEqual(['svc-3', 'svc-1'])
  })

  it('evicts oldest inactive views when setMaxWarmViews shrinks pool', () => {
    const { factory, created } = createFakeViewFactory()
    const manager = new ViewManager({
      maxWarmViews: 4,
      tlsTrustStore: tlsStore,
      createView: factory
    })

    manager.showView({ serviceId: 'a', url: 'http://127.0.0.1:1', bounds: BOUNDS })
    manager.showView({ serviceId: 'b', url: 'http://127.0.0.1:2', bounds: BOUNDS })
    manager.showView({ serviceId: 'c', url: 'http://127.0.0.1:3', bounds: BOUNDS })

    const status = manager.setMaxWarmViews(1)
    expect(status.warmServiceIds).toEqual(['c'])
    expect(created.get('a')!.destroyed).toBe(true)
    expect(created.get('b')!.destroyed).toBe(true)
    expect(created.get('c')!.destroyed).toBe(false)
  })

  it('detaches without destroying when setOverlayHidden(true) or hideAll()', () => {
    const { factory, created } = createFakeViewFactory()
    const manager = new ViewManager({
      maxWarmViews: 4,
      tlsTrustStore: tlsStore,
      createView: factory
    })

    manager.showView({ serviceId: 'a', url: 'http://127.0.0.1:1', bounds: BOUNDS })
    const viewA = created.get('a')!

    manager.setOverlayHidden(true)
    expect(viewA.attached).toBe(false)
    expect(viewA.destroyed).toBe(false)

    manager.setOverlayHidden(false)
    expect(viewA.attached).toBe(true)

    manager.hideAll()
    expect(viewA.attached).toBe(false)
    expect(manager.getPoolStatus().warmServiceIds).toEqual(['a'])
  })

  it('handles scoped certificate errors: rejects untrusted, allows trusted host+fingerprint', () => {
    const { factory, created } = createFakeViewFactory()
    const manager = new ViewManager({
      maxWarmViews: 4,
      tlsTrustStore: tlsStore,
      createView: factory
    })

    manager.showView({ serviceId: 'plc', url: 'https://10.0.60.120/', bounds: BOUNDS })
    const view = created.get('plc')!

    const allowedBefore = manager.handleCertificateError(
      view.id,
      'https://10.0.60.120/',
      'ERR_CERT_AUTHORITY_INVALID',
      { fingerprint: 'sha256/SELF1', issuerName: 'CN=PLC', validExpiry: 999999 }
    )
    expect(allowedBefore).toBe(false)
    expect(manager.getState('plc')?.certError?.host).toBe('10.0.60.120')

    // Trust exact host + fingerprint
    tlsStore.trust({ host: '10.0.60.120', fingerprint: 'sha256/SELF1' })

    const allowedAfter = manager.handleCertificateError(
      view.id,
      'https://10.0.60.120/',
      'ERR_CERT_AUTHORITY_INVALID',
      { fingerprint: 'sha256/SELF1', issuerName: 'CN=PLC', validExpiry: 999999 }
    )
    expect(allowedAfter).toBe(true)
    expect(manager.getState('plc')?.certError).toBeNull()

    // Different fingerprint on same host is still rejected
    const allowedMismatch = manager.handleCertificateError(
      view.id,
      'https://10.0.60.120/',
      'ERR_CERT_AUTHORITY_INVALID',
      { fingerprint: 'sha256/SPOOFED', issuerName: 'CN=Evil', validExpiry: 999999 }
    )
    expect(allowedMismatch).toBe(false)
  })

  it('ignores ERR_ABORTED (-3) on did-fail-load and preserves real errors', () => {
    const { factory, created } = createFakeViewFactory()
    const manager = new ViewManager({
      maxWarmViews: 4,
      tlsTrustStore: tlsStore,
      createView: factory
    })

    manager.showView({ serviceId: 'a', url: 'http://127.0.0.1:9', bounds: BOUNDS })
    const view = created.get('a')!

    view.emit('did-fail-load', -3, 'ERR_ABORTED', 'http://127.0.0.1:9', true)
    expect(manager.getState('a')?.error).toBeNull()

    view.emit('did-fail-load', -102, 'ERR_CONNECTION_REFUSED', 'http://127.0.0.1:9', true)
    expect(manager.getState('a')?.error).toEqual({
      code: -102,
      description: 'ERR_CONNECTION_REFUSED',
      url: 'http://127.0.0.1:9'
    })
  })

  it('executes navigation actions (back, forward, reload, force-reload)', async () => {
    const { factory, created } = createFakeViewFactory()
    const manager = new ViewManager({
      maxWarmViews: 4,
      tlsTrustStore: tlsStore,
      createView: factory
    })

    manager.showView({ serviceId: 'a', url: 'http://127.0.0.1:1/p1', bounds: BOUNDS })
    const view = created.get('a')!
    await view.loadURL('http://127.0.0.1:1/p2')

    manager.navigate('a', 'back')
    expect(view.getURL()).toBe('http://127.0.0.1:1/p1')

    manager.navigate('a', 'forward')
    expect(view.getURL()).toBe('http://127.0.0.1:1/p2')

    manager.navigate('a', 'reload')
    expect(view.reloadSpy).toHaveBeenCalledTimes(1)

    manager.navigate('a', 'force-reload')
    expect(view.reloadIgnoringCacheSpy).toHaveBeenCalledTimes(1)
  })

  it('tracks active service ownership and sends virtual keyboard keys to managed view', () => {
    const { factory, created } = createFakeViewFactory()
    const manager = new ViewManager({
      maxWarmViews: 4,
      tlsTrustStore: tlsStore,
      createView: factory
    })

    manager.showView({ serviceId: 'svc-a', url: 'http://127.0.0.1:1', bounds: BOUNDS })
    const viewA = created.get('svc-a')!
    expect(manager.getServiceIdForWebContents(viewA.id)).toBe('svc-a')
    expect(manager.isActiveService('svc-a')).toBe(true)
    expect(manager.isActiveService('svc-b')).toBe(false)

    expect(manager.sendKeyboardKey('svc-a', 'x')).toBe(true)
    expect(viewA.sendSpy).toHaveBeenCalledWith('view-input:key', 'x')
    expect(manager.sendKeyboardKey('missing', 'x')).toBe(false)
  })

  it('recovers cleanly from render-process-gone crash on reload and preserves zoomFactor', () => {
    const { factory, created } = createFakeViewFactory()
    const onLog = vi.fn()
    const manager = new ViewManager({
      maxWarmViews: 4,
      tlsTrustStore: tlsStore,
      createView: factory,
      onLog
    })

    manager.showView({ serviceId: 'plc', url: 'http://127.0.0.1:1880', bounds: BOUNDS, zoomFactor: 1.3 })
    const crashedView = created.get('plc')!
    expect(crashedView.zoomFactor).toBe(1.3)

    crashedView.emit('render-process-gone', 'oom')
    expect(manager.getState('plc')?.crashed).toBe(true)
    expect(manager.getState('plc')?.crashReason).toBe('oom')
    expect(crashedView.attached).toBe(false)
    expect(onLog).toHaveBeenCalledWith('error', expect.stringContaining('oom'))

    // Calling reload recreates a fresh handle with the same URL and zoomFactor
    manager.navigate('plc', 'reload')
    const recoveredView = created.get('plc')!
    expect(recoveredView).not.toBe(crashedView)
    expect(crashedView.destroyed).toBe(true)
    expect(recoveredView.zoomFactor).toBe(1.3)
    expect(recoveredView.attached).toBe(true)
    expect(manager.getState('plc')?.crashed).toBe(false)
  })

  it('tracks unresponsive/responsive events, sets clamped zoom, and clears session', async () => {
    const { factory, created } = createFakeViewFactory()
    const manager = new ViewManager({
      maxWarmViews: 4,
      tlsTrustStore: tlsStore,
      createView: factory
    })

    manager.showView({ serviceId: 'ha', url: 'http://127.0.0.1:8123', bounds: BOUNDS })
    const view = created.get('ha')!

    view.emit('unresponsive')
    expect(manager.getState('ha')?.unresponsive).toBe(true)
    view.emit('responsive')
    expect(manager.getState('ha')?.unresponsive).toBe(false)

    manager.setZoom('ha', 5)
    expect(view.zoomFactor).toBe(2)
    expect(manager.getState('ha')?.zoomFactor).toBe(2)

    await manager.clearSession('ha')
    expect(view.clearStorageDataSpy).toHaveBeenCalledTimes(1)
    expect(view.reloadIgnoringCacheSpy).toHaveBeenCalledTimes(1)
  })

  it('applies cursor and reduced-motion CSS across warm views and re-applies on did-finish-load', async () => {
    const { factory, created } = createFakeViewFactory()
    const manager = new ViewManager({
      maxWarmViews: 4,
      tlsTrustStore: tlsStore,
      createView: factory,
      initialEffects: { showCursor: true, reducedMotion: false }
    })

    manager.showView({ serviceId: 'a', url: 'http://127.0.0.1:1', bounds: BOUNDS })
    manager.showView({ serviceId: 'b', url: 'http://127.0.0.1:2', bounds: BOUNDS })
    const viewA = created.get('a')!
    const viewB = created.get('b')!

    await manager.applyEffects({ showCursor: false, reducedMotion: true })
    expect(viewA.insertCSSSpy).toHaveBeenCalledTimes(2)
    expect(viewB.insertCSSSpy).toHaveBeenCalledTimes(2)

    await manager.applyEffects({ showCursor: true, reducedMotion: false })
    expect(viewA.removeInsertedCSSSpy).toHaveBeenCalledTimes(2)
    expect(viewB.removeInsertedCSSSpy).toHaveBeenCalledTimes(2)

    await manager.applyEffects({ showCursor: false, reducedMotion: false })
    expect(viewA.insertCSSSpy).toHaveBeenCalledTimes(3)
    viewA.emit('did-finish-load')
    await Promise.resolve()
    await Promise.resolve()
    expect(viewA.insertCSSSpy).toHaveBeenCalledTimes(4)
  })

  it('enforces permission allowlist, origin restriction helper, and blocked navigation state', () => {
    expect(isAllowedEmbeddedPermission('fullscreen')).toBe(true)
    expect(isAllowedEmbeddedPermission('clipboard-sanitized-write')).toBe(true)
    expect(isAllowedEmbeddedPermission('geolocation')).toBe(false)
    expect(isAllowedEmbeddedPermission('media')).toBe(false)
    expect(isAllowedEmbeddedPermission('notifications')).toBe(false)

    expect(isSameOriginUrl('http://10.0.10.20:8123/lovelace', 'http://10.0.10.20:8123/config')).toBe(true)
    expect(isSameOriginUrl('http://10.0.10.20:8123/', 'https://example.com/')).toBe(false)
    expect(isSameOriginUrl('http://10.0.10.20:8123/', 'not-a-url')).toBe(false)

    const { factory, created } = createFakeViewFactory()
    const onLog = vi.fn()
    const manager = new ViewManager({
      maxWarmViews: 4,
      tlsTrustStore: tlsStore,
      createView: factory,
      onLog
    })

    manager.showView({
      serviceId: 'ha',
      url: 'http://10.0.10.20:8123/',
      bounds: BOUNDS,
      restrictToOrigin: true
    })
    const view = created.get('ha')!
    expect(view.setRestrictOriginSpy).toHaveBeenCalledWith('http://10.0.10.20:8123/')

    view.emit('navigation-blocked', 'https://evil.example.com/')
    expect(manager.getState('ha')?.blockedNavigationUrl).toBe('https://evil.example.com/')
    expect(onLog).toHaveBeenCalledWith('warn', expect.stringContaining('evil.example.com'))

    view.emit('did-navigate', 'http://10.0.10.20:8123/config')
    expect(manager.getState('ha')?.blockedNavigationUrl).toBeNull()
  })
})
