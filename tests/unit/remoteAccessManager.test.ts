import * as fs from 'node:fs'
import * as https from 'node:https'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLockScreenController } from '@main/security/lockScreenController'
import type { KioskControlFacade } from '@main/remote/kioskControlFacade'
import { RemoteAccessManager } from '@main/remote/remoteAccessManager'
import { DEFAULT_SERVICES_CONFIG } from '@shared/servicesSchemas'

function requestHttps(
  port: number,
  ca: string,
  options: {
    method?: string
    path: string
    headers?: Record<string, string>
    body?: string
  }
): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: '127.0.0.1',
        port,
        method: options.method ?? 'GET',
        path: options.path,
        ca,
        rejectUnauthorized: true,
        headers: {
          ...(options.body ? { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(options.body)) } : {}),
          ...options.headers
        }
      },
      (res) => {
        let data = ''
        res.on('data', (chunk: Buffer) => {
          data += chunk.toString('utf8')
        })
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: data })
        })
      }
    )
    req.on('error', reject)
    if (options.body) req.write(options.body)
    req.end()
  })
}

describe('RemoteAccessManager', () => {
  let tempDir: string
  let companionDir: string
  let lockController: ReturnType<typeof createLockScreenController>
  let manager: RemoteAccessManager
  let facade: KioskControlFacade
  let logs: string[]

  beforeEach(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-remote-'))
    companionDir = path.join(tempDir, 'companion')
    fs.mkdirSync(companionDir, { recursive: true })
    fs.writeFileSync(path.join(companionDir, 'index.html'), '<!doctype html><html><body>Companion OK</body></html>', 'utf8')
    logs = []

    lockController = createLockScreenController(tempDir, { useSystemIdleTime: false })
    lockController.load()
    lockController.updateSettings({ newPassword: '2468', protectAdminActions: true, isEnabled: true })
    lockController.lockAdmin()

    facade = {
      getDeviceInfo: () => ({ name: 'HomeOS', hostname: 'test-pi', version: '0.6.0', platform: 'linux', arch: 'arm64' }),
      getSummary: vi.fn(async () => ({
        appInfo: { name: 'HomeOS', version: '0.6.0', platform: 'linux', arch: 'arm64', isElectron: true as const, userDataPath: tempDir, isKiosk: true },
        hostname: 'test-pi',
        lockState: lockController.getPublicState(),
        poolStatus: { maxWarmViews: 4, activeServiceId: null, overlayHidden: false, warmServiceIds: [] },
        activeViewState: null,
        stats: null,
        updaterState: { status: 'idle' as const, currentVersion: '0.6.0', canAutoInstall: false },
        servicesStats: { totalGroups: 3, totalServices: 6, pinnedServices: 3 }
      })),
      openService: vi.fn((serviceId: string) => ({ serviceId })),
      goHome: vi.fn(() => ({ serviceId: null })),
      reloadActiveView: vi.fn(() => ({ reloaded: true, serviceId: null })),
      clearServiceSession: vi.fn(async () => null),
      sendToast: vi.fn((input) => ({ id: 't1', ...input })),
      getServices: vi.fn(() => ({
        config: DEFAULT_SERVICES_CONFIG,
        rawYaml: 'groups: []',
        filePath: path.join(tempDir, 'services.yaml'),
        recovered: false,
        stats: { totalGroups: 3, totalServices: 6, pinnedServices: 3 }
      })),
      validateServicesYaml: vi.fn(() => ({ valid: true })),
      saveServices: vi.fn(() => ({
        config: DEFAULT_SERVICES_CONFIG,
        rawYaml: 'groups: []',
        filePath: path.join(tempDir, 'services.yaml'),
        stats: { totalGroups: 3, totalServices: 6, pinnedServices: 3 }
      })),
      resetServices: vi.fn(() => ({
        config: DEFAULT_SERVICES_CONFIG,
        rawYaml: 'groups: []',
        filePath: path.join(tempDir, 'services.yaml'),
        stats: { totalGroups: 3, totalServices: 6, pinnedServices: 3 }
      })),
      checkServicesHealth: vi.fn(async () => ({})),
      getHardwareState: vi.fn(async () => ({
        brightness: { supported: true, percent: 80 },
        ambientLight: { supported: false, lux: null },
        volume: { supported: true, percent: 50, muted: false },
        blankSupported: true
      })),
      setBrightness: vi.fn(async () => ({
        brightness: { supported: true, percent: 40 },
        ambientLight: { supported: false, lux: null },
        volume: { supported: true, percent: 50, muted: false },
        blankSupported: true
      })),
      setVolume: vi.fn(async () => ({
        brightness: { supported: true, percent: 80 },
        ambientLight: { supported: false, lux: null },
        volume: { supported: true, percent: 50, muted: false },
        blankSupported: true
      })),
      setMuted: vi.fn(async () => ({
        brightness: { supported: true, percent: 80 },
        ambientLight: { supported: false, lux: null },
        volume: { supported: true, percent: 50, muted: true },
        blankSupported: true
      })),
      blankScreen: vi.fn(async () => ({ dryRun: true, message: 'ok' })),
      wakeDisplay: vi.fn(async () => ({ dryRun: true, message: 'woken' })),
      startScreensaver: vi.fn(async () => null),
      getDisplayPowerState: vi.fn(() => null),
      lockNow: vi.fn(() => lockController.lockNow()),
      unlock: vi.fn((pw: string) => lockController.unlock(pw)),
      listInterfaces: vi.fn(async () => []),
      scanWifi: vi.fn(async () => []),
      connectWifi: vi.fn(async () => undefined),
      disconnectWifi: vi.fn(async () => undefined),
      applyIpConfig: vi.fn(async () => undefined),
      getDiagnosticsReport: vi.fn(() => ({
        appInfo: { name: 'HomeOS', version: '0.6.0', platform: 'linux', arch: 'arm64', isElectron: true as const, userDataPath: tempDir, isKiosk: true },
        electronVersion: '35',
        chromeVersion: '134',
        nodeVersion: '22',
        memoryUsageMb: { rss: 100, heapUsed: 40, heapTotal: 60 },
        warmViewCount: 0,
        logFilePath: path.join(tempDir, 'homeos.log'),
        recentLogs: []
      })),
      getFullLogs: vi.fn(() => 'logs'),
      exportBackupBundle: vi.fn(() => '{}'),
      importBackupBundle: vi.fn(async () => ({ importedServices: 0, importedTrustedHosts: 0, importedWallpapers: 0 })),
      getWallpaperState: vi.fn(() => ({ homescreen: {} as never, lockscreen: {} as never, library: [] })),
      uploadWallpaper: vi.fn(() => ({ entry: {} as never, state: {} as never })),
      deleteWallpaper: vi.fn(() => ({ homescreen: {} as never, lockscreen: {} as never, library: [] })),
      updateWallpaperSlot: vi.fn(() => ({ homescreen: {} as never, lockscreen: {} as never, library: [] })),
      listTrustedHosts: vi.fn(() => []),
      revokeTrustedHost: vi.fn(() => []),
      powerAction: vi.fn(async (action: string) => ({ action, dryRun: true, message: `sim ${action}` }))
    }

    manager = new RemoteAccessManager({
      userDataDir: tempDir,
      facade,
      lockScreenController: lockController,
      companionDir,
      isTestMode: false,
      onLog: (_level, msg) => logs.push(msg)
    })
    await manager.load()
    await manager.updateConfig({ enabled: true, bindMode: 'localhost' }, { overrideListenPort: 0 })
  })

  afterEach(async () => {
    await manager.dispose()
    lockController.dispose()
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })

  it('serves companion HTML and blocks unauthenticated API + path traversal', async () => {
    const state = manager.getPublicState()
    const port = state.boundPort!
    const ca = manager.getCaCertificatePem()!

    const html = await requestHttps(port, ca, { path: '/' })
    expect(html.status).toBe(200)
    expect(html.body).toContain('Companion OK')

    const pub = await requestHttps(port, ca, { path: '/api/v1/public/info' })
    expect(pub.status).toBe(200)
    expect(JSON.parse(pub.body).data.hostname).toBe('test-pi')

    const caRes = await requestHttps(port, ca, { path: '/api/v1/ca.crt' })
    expect(caRes.status).toBe(200)
    expect(caRes.body).toContain('BEGIN CERTIFICATE')

    const unauth = await requestHttps(port, ca, { path: '/api/v1/status' })
    expect(unauth.status).toBe(401)

    const traversal = await requestHttps(port, ca, { path: '/..%2f..%2fsecret.txt' })
    expect([403, 404]).toContain(traversal.status)
  })

  it('supports single-use QR pairing, CSRF protection, and remote admin PIN without elevating local kiosk', async () => {
    const port = manager.getPublicState().boundPort!
    const ca = manager.getCaCertificatePem()!

    const pairedState = await manager.startPairing()
    const code = pairedState.activePairing!.code

    const pairRes = await requestHttps(port, ca, {
      method: 'POST',
      path: '/api/v1/auth/pair',
      body: JSON.stringify({ code, deviceName: 'iPhone 16' })
    })
    expect(pairRes.status).toBe(200)
    const setCookie = String(pairRes.headers['set-cookie'])
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('Secure')
    expect(setCookie).toContain('SameSite=Strict')
    const cookie = setCookie.split(';')[0]
    const csrfToken = JSON.parse(pairRes.body).data.csrfToken as string

    // Code is single-use
    const reuse = await requestHttps(port, ca, {
      method: 'POST',
      path: '/api/v1/auth/pair',
      body: JSON.stringify({ code, deviceName: 'Attacker' })
    })
    expect(reuse.status).toBe(401)

    // Mutating request without CSRF is rejected
    const noCsrf = await requestHttps(port, ca, {
      method: 'POST',
      path: '/api/v1/kiosk/notify',
      headers: { Cookie: cookie },
      body: JSON.stringify({ title: 'Hi', message: 'Test' })
    })
    expect(noCsrf.status).toBe(403)

    // Valid CSRF succeeds on kiosk endpoint
    const notifyOk = await requestHttps(port, ca, {
      method: 'POST',
      path: '/api/v1/kiosk/notify',
      headers: { Cookie: cookie, 'X-HomeOS-CSRF': csrfToken },
      body: JSON.stringify({ title: 'Door', message: 'Ring!' })
    })
    expect(notifyOk.status).toBe(200)
    expect(facade.sendToast).toHaveBeenCalledTimes(1)

    // Admin endpoint requires X-HomeOS-Admin-Pin
    const noPin = await requestHttps(port, ca, {
      method: 'POST',
      path: '/api/v1/power',
      headers: { Cookie: cookie, 'X-HomeOS-CSRF': csrfToken },
      body: JSON.stringify({ action: 'reboot' })
    })
    expect(noPin.status).toBe(403)
    expect(JSON.parse(noPin.body).error.code).toBe('ADMIN_PIN_REQUIRED')

    // Valid PIN succeeds AND leaves local kiosk admin session locked
    const withPin = await requestHttps(port, ca, {
      method: 'POST',
      path: '/api/v1/power',
      headers: { Cookie: cookie, 'X-HomeOS-CSRF': csrfToken, 'X-HomeOS-Admin-Pin': '2468' },
      body: JSON.stringify({ action: 'reboot' })
    })
    expect(withPin.status).toBe(200)
    expect(lockController.isAdminAuthorized()).toBe(false)
    expect(logs.some((l) => l.includes('power-action'))).toBe(true)
  })

  it('enforces scoped Bearer tokens (kiosk vs admin) and rate-limits bad pairing attempts', async () => {
    const port = manager.getPublicState().boundPort!
    const ca = manager.getCaCertificatePem()!

    const kioskToken = manager.createApiToken({ label: 'HA Kiosk', scope: 'kiosk' }).token
    const adminToken = manager.createApiToken({ label: 'Fleet Admin', scope: 'admin' }).token

    const openOk = await requestHttps(port, ca, {
      method: 'POST',
      path: '/api/v1/kiosk/open-service',
      headers: { Authorization: `Bearer ${kioskToken}` },
      body: JSON.stringify({ serviceId: 'plex' })
    })
    expect(openOk.status).toBe(200)

    const wakeOk = await requestHttps(port, ca, {
      method: 'POST',
      path: '/api/v1/hardware/wake',
      headers: { Authorization: `Bearer ${kioskToken}` }
    })
    expect(wakeOk.status).toBe(200)
    expect(facade.wakeDisplay).toHaveBeenCalledTimes(1)

    const ssOk = await requestHttps(port, ca, {
      method: 'POST',
      path: '/api/v1/kiosk/screensaver',
      headers: { Authorization: `Bearer ${kioskToken}` }
    })
    expect(ssOk.status).toBe(200)
    expect(facade.startScreensaver).toHaveBeenCalledTimes(1)

    const kioskAdminDenied = await requestHttps(port, ca, {
      method: 'POST',
      path: '/api/v1/power',
      headers: { Authorization: `Bearer ${kioskToken}` },
      body: JSON.stringify({ action: 'reboot' })
    })
    expect(kioskAdminDenied.status).toBe(403)

    const adminOk = await requestHttps(port, ca, {
      method: 'POST',
      path: '/api/v1/power',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'reboot' })
    })
    expect(adminOk.status).toBe(200)

    // Rate-limit bad pairing attempts
    for (let i = 0; i < 5; i++) {
      await requestHttps(port, ca, {
        method: 'POST',
        path: '/api/v1/auth/pair',
        body: JSON.stringify({ code: 'BAD999', deviceName: 'Bot' })
      })
    }
    const limited = await requestHttps(port, ca, {
      method: 'POST',
      path: '/api/v1/auth/pair',
      body: JSON.stringify({ code: 'BAD999', deviceName: 'Bot' })
    })
    expect(limited.status).toBe(429)
  })
})
