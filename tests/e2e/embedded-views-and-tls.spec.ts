import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as http from 'node:http'
import * as https from 'node:https'
import * as os from 'node:os'
import * as path from 'node:path'
import type { AddressInfo } from 'node:net'
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'
import yaml from 'js-yaml'
import type { HomeOsApi } from '@shared/api'

const MAIN_ENTRY = path.resolve(__dirname, '../../out/main/index.js')

async function launchHomeOs(userDataDir: string): Promise<ElectronApplication> {
  return electron.launch({
    args: [MAIN_ENTRY],
    env: {
      ...process.env,
      HOMEOS_USER_DATA_DIR: userDataDir,
      HOMEOS_TEST_MODE: '1'
    }
  })
}

function createTempDir(prefix = 'homeos-e2e-p3-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

function removeDirSafe(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

function seedServices(
  userDataDir: string,
  services: Array<{ id: string; name: string; url: string; pinned?: boolean }>
): void {
  const configDir = path.join(userDataDir, 'config')
  fs.mkdirSync(configDir, { recursive: true })
  const data = {
    groups: [
      {
        id: 'local-tests',
        name: 'Local Test Servers',
        icon: 'mdi:server',
        services: services.map((s) => ({
          id: s.id,
          name: s.name,
          url: s.url,
          icon: 'mdi:web',
          description: `Test server ${s.name}`,
          pinned: s.pinned ?? true
        }))
      }
    ]
  }
  fs.writeFileSync(path.join(configDir, 'services.yaml'), yaml.dump(data), 'utf8')
}

function seedSettings(userDataDir: string, settings: Record<string, unknown>): void {
  const configDir = path.join(userDataDir, 'config')
  fs.mkdirSync(configDir, { recursive: true })
  fs.writeFileSync(
    path.join(configDir, 'app-settings.json'),
    JSON.stringify({
      showCursor: true,
      kioskMode: false,
      enableGpuAcceleration: true,
      reducedMotion: false,
      backupOnSave: true,
      theme: 'dark',
      sidebarCollapsed: false,
      maxWarmViews: 4,
      ...settings
    }),
    'utf8'
  )
}

async function startHttpServer(handler: http.RequestListener): Promise<{ server: http.Server; url: string }> {
  const server = http.createServer(handler)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  return { server, url: `http://127.0.0.1:${port}` }
}

function findOpenSsl(): string {
  if (process.platform === 'win32') {
    const gitOpenSsl = 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe'
    if (fs.existsSync(gitOpenSsl)) return gitOpenSsl
  }
  return 'openssl'
}

async function startSelfSignedHttpsServer(certDir: string): Promise<{ server: https.Server; url: string }> {
  const openssl = findOpenSsl()
  const keyPath = path.join(certDir, 'key.pem')
  const certPath = path.join(certDir, 'cert.pem')

  execFileSync(openssl, [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-keyout',
    keyPath,
    '-out',
    certPath,
    '-days',
    '1',
    '-nodes',
    '-subj',
    '/CN=127.0.0.1'
  ])

  const server = https.createServer(
    {
      key: fs.readFileSync(keyPath),
      cert: fs.readFileSync(certPath)
    },
    (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' })
      res.end('<html><head><title>Self-Signed PLC</title></head><body><h1>PLC OK</h1></body></html>')
    }
  )

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  return { server, url: `https://127.0.0.1:${port}` }
}

async function getFreeClosedPort(): Promise<number> {
  const server = http.createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  await new Promise<void>((resolve) => server.close(() => resolve()))
  return port
}

test.describe('Embedded WebContentsView, LRU Pool & Scoped TLS', () => {
  test('opens local HTTP service in WebContentsView, handles nav, and detaches on return', async () => {
    const userDataDir = createTempDir()
    const { server, url } = await startHttpServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' })
      if (req.url === '/page2') {
        res.end('<html><head><title>Local Page 2</title></head><body>Page 2</body></html>')
      } else {
        res.end('<html><head><title>Local Page 1</title></head><body>Page 1</body></html>')
      }
    })

    seedServices(userDataDir, [{ id: 'local-app', name: 'Local App', url }])
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await page.getByRole('button', { name: 'Open Local App' }).click()
      await expect(page.getByTestId('service-toolbar')).toBeVisible()
      await expect
        .poll(async () => {
          const pool = await page.evaluate(() => (globalThis as unknown as { homeos: HomeOsApi }).homeos.getViewPoolStatus())
          return pool.ok ? `${pool.data.warmServiceIds.length}/${pool.data.maxWarmViews}` : ''
        })
        .toBe('1/4')

      await expect
        .poll(async () => {
          const res = await page.evaluate(() => (globalThis as unknown as { homeos: HomeOsApi }).homeos.getViewState('local-app'))
          return res.ok && res.data ? res.data.title : ''
        })
        .toBe('Local Page 1')

      // Returning to Dashboard detaches active view while keeping it warm
      await page.getByRole('button', { name: 'Back to Dashboard' }).click()
      await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()

      const pool = await page.evaluate(() => (globalThis as unknown as { homeos: HomeOsApi }).homeos.getViewPoolStatus())
      expect(pool.ok).toBe(true)
      if (pool.ok) {
        expect(pool.data.activeServiceId).toBeNull()
        expect(pool.data.warmServiceIds).toEqual(['local-app'])
      }
    } finally {
      await app.close()
      server.close()
      removeDirSafe(userDataDir)
    }
  })

  test('hides native WebContentsView when a shell dialog opens and re-attaches on close', async () => {
    const userDataDir = createTempDir()
    const { server, url } = await startHttpServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' })
      res.end('<html><head><title>Overlay Check</title></head><body>Hello</body></html>')
    })

    seedServices(userDataDir, [{ id: 'overlay-svc', name: 'Overlay Svc', url }])
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await page.getByRole('button', { name: 'Open Overlay Svc' }).click()
      await expect(page.getByTestId('service-toolbar')).toBeVisible()

      await page.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()

      await expect
        .poll(async () => {
          const pool = await page.evaluate(() => (globalThis as unknown as { homeos: HomeOsApi }).homeos.getViewPoolStatus())
          return pool.ok ? pool.data.overlayHidden : false
        })
        .toBe(true)

      await page.getByRole('button', { name: 'Close settings' }).click()

      await expect
        .poll(async () => {
          const pool = await page.evaluate(() => (globalThis as unknown as { homeos: HomeOsApi }).homeos.getViewPoolStatus())
          return pool.ok ? pool.data.overlayHidden : true
        })
        .toBe(false)
    } finally {
      await app.close()
      server.close()
      removeDirSafe(userDataDir)
    }
  })

  test('enforces LRU pool hibernation when exceeding maxWarmViews', async () => {
    const userDataDir = createTempDir()
    const { server, url } = await startHttpServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' })
      res.end(`<html><head><title>${req.url}</title></head><body>${req.url}</body></html>`)
    })

    seedSettings(userDataDir, { maxWarmViews: 2 })
    seedServices(userDataDir, [
      { id: 'svc-1', name: 'Service One', url: `${url}/1` },
      { id: 'svc-2', name: 'Service Two', url: `${url}/2` },
      { id: 'svc-3', name: 'Service Three', url: `${url}/3` }
    ])

    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      const pinned = page.getByTestId('pinned-services-section')

      await pinned.getByRole('button', { name: 'Service One' }).click()
      await expect
        .poll(async () => {
          const pool = await page.evaluate(() => (globalThis as unknown as { homeos: HomeOsApi }).homeos.getViewPoolStatus())
          return pool.ok ? `${pool.data.activeServiceId}:${pool.data.warmServiceIds.length}/${pool.data.maxWarmViews}` : ''
        })
        .toBe('svc-1:1/2')

      await pinned.getByRole('button', { name: 'Service Two' }).click()
      await expect
        .poll(async () => {
          const pool = await page.evaluate(() => (globalThis as unknown as { homeos: HomeOsApi }).homeos.getViewPoolStatus())
          return pool.ok ? `${pool.data.activeServiceId}:${pool.data.warmServiceIds.length}/${pool.data.maxWarmViews}` : ''
        })
        .toBe('svc-2:2/2')

      await pinned.getByRole('button', { name: 'Service Three' }).click()
      await expect
        .poll(async () => {
          const pool = await page.evaluate(() => (globalThis as unknown as { homeos: HomeOsApi }).homeos.getViewPoolStatus())
          return pool.ok ? `${pool.data.activeServiceId}:${pool.data.warmServiceIds.length}/${pool.data.maxWarmViews}` : ''
        })
        .toBe('svc-3:2/2')

      const pool = await page.evaluate(() => (globalThis as unknown as { homeos: HomeOsApi }).homeos.getViewPoolStatus())
      expect(pool.ok).toBe(true)
      if (pool.ok) {
        expect(pool.data.warmServiceIds).toEqual(['svc-3', 'svc-2'])
      }
    } finally {
      await app.close()
      server.close()
      removeDirSafe(userDataDir)
    }
  })

  test('shows error overlay for unreachable service URL', async () => {
    const userDataDir = createTempDir()
    const closedPort = await getFreeClosedPort()
    seedServices(userDataDir, [
      { id: 'dead-svc', name: 'Offline Service', url: `http://127.0.0.1:${closedPort}` }
    ])

    const app = await launchHomeOs(userDataDir)
    try {
      const page = await app.firstWindow()
      await page.getByRole('button', { name: 'Open Offline Service' }).click()

      await expect(page.getByTestId('view-error-overlay')).toBeVisible({ timeout: 10000 })
      await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('blocks self-signed HTTPS by default, allows after scoped trust, and revokes', async () => {
    const userDataDir = createTempDir()
    const certDir = createTempDir('homeos-cert-')
    const { server, url } = await startSelfSignedHttpsServer(certDir)
    const expectedHost = new URL(url).host

    seedServices(userDataDir, [{ id: 'self-signed-plc', name: 'Self-Signed PLC', url }])
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await page.getByRole('button', { name: 'Open Self-Signed PLC' }).click()

      // Must block by default and show cert error overlay (NOT silently ignored!)
      const overlay = page.getByTestId('cert-error-overlay')
      await expect(overlay).toBeVisible({ timeout: 10000 })
      await expect(overlay).toContainText(expectedHost)

      // Explicitly trust this host + fingerprint
      await page.getByRole('button', { name: 'Trust This Host & Retry' }).click()
      await expect(overlay).toBeHidden({ timeout: 10000 })

      await expect
        .poll(async () => {
          const res = await page.evaluate(() => (globalThis as unknown as { homeos: HomeOsApi }).homeos.getViewState('self-signed-plc'))
          return res.ok && res.data ? res.data.title : ''
        })
        .toBe('Self-Signed PLC')

      // Verify persisted in config/tls-trust.json
      const trustJson = JSON.parse(
        fs.readFileSync(path.join(userDataDir, 'config', 'tls-trust.json'), 'utf8')
      )
      expect(trustJson.hosts).toHaveLength(1)
      expect(trustJson.hosts[0].host).toBe(expectedHost)

      // Revoke in Settings -> Security
      await page.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      const dialog = page.getByTestId('app-settings-dialog')
      await dialog.getByRole('tab', { name: 'Security' }).click()
      await expect(dialog.getByTestId('trusted-hosts-list')).toContainText(expectedHost)
      await dialog.getByRole('button', { name: `Revoke trust for ${expectedHost}` }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: 'Revoke' }).click()

      await expect
        .poll(async () => {
          const res = await page.evaluate(() => (globalThis as unknown as { homeos: HomeOsApi }).homeos.listTrustedHosts())
          return res.ok ? res.data.length : -1
        })
        .toBe(0)
    } finally {
      await app.close()
      server.close()
      removeDirSafe(userDataDir)
      removeDirSafe(certDir)
    }
  })
})
