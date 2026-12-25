import * as fs from 'node:fs'
import * as https from 'node:https'
import * as os from 'node:os'
import * as path from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-e2e-remote-'))
}

function removeDirSafe(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  } catch {
    // Ignore transient Windows handle teardown locks
  }
}

function httpsReq(
  port: number,
  ca: string,
  options: { method?: string; path: string; headers?: Record<string, string>; body?: string }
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
          ...(options.body
            ? {
                'Content-Type': 'application/json',
                'Content-Length': String(Buffer.byteLength(options.body))
              }
            : {}),
          ...options.headers
        }
      },
      (res) => {
        let data = ''
        res.on('data', (chunk: Buffer) => {
          data += chunk.toString('utf8')
        })
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: data }))
      }
    )
    req.on('error', reject)
    if (options.body) req.write(options.body)
    req.end()
  })
}

test.describe('Remote Access & Companion Web App', () => {
  test('enables HTTPS server, serves built Companion app, pairs, pushes toast & navigates kiosk', async () => {
    const userDataDir = makeTempDir()
    const app = await electron.launch({
      args: [path.resolve('out/main/index.js')],
      env: {
        ...process.env,
        HOMEOS_USER_DATA_DIR: userDataDir,
        HOMEOS_TEST_MODE: '1'
      }
    })

    try {
      const page = await app.firstWindow()
      await page.waitForSelector('[data-testid="homeos-shell"]')

      // Open Settings -> Remote Access -> pick random free-ish port, set Localhost Only, enable
      await page.getByRole('button', { name: 'Settings' }).click()
      const dialog = page.getByTestId('app-settings-dialog')
      await dialog.getByRole('tab', { name: 'Remote Access' }).click()
      await dialog.getByRole('button', { name: 'Localhost Only' }).click()
      await dialog.getByLabel('HTTPS Port').fill('18443')
      await dialog.getByRole('button', { name: 'Apply Port' }).click()
      await dialog.getByLabel('Enable Remote Access').click()

      await expect(dialog.getByTestId('remote-connection-card')).toContainText('Port 18443')
      await dialog.getByRole('button', { name: 'Generate Pairing QR' }).click()
      const code = (await dialog.getByTestId('remote-pairing-code').textContent())?.trim() ?? ''
      expect(code.length).toBe(6)

      // Read generated CA cert directly from isolated userDataDir for strict TLS client verification
      const caPem = fs.readFileSync(path.join(userDataDir, 'certs', 'ca-cert.pem'), 'utf8')

      // Built Companion Web App HTML is served over HTTPS at /
      const htmlRes = await httpsReq(18443, caPem, { path: '/' })
      expect(htmlRes.status).toBe(200)
      expect(htmlRes.body).toContain('HomeOS Companion')

      // Pair using the displayed QR pairing code
      const pairRes = await httpsReq(18443, caPem, {
        method: 'POST',
        path: '/api/v1/auth/pair',
        body: JSON.stringify({ code, deviceName: 'Playwright Phone' })
      })
      expect(pairRes.status).toBe(200)
      const cookie = String(pairRes.headers['set-cookie']).split(';')[0]
      const csrf = JSON.parse(pairRes.body).data.csrfToken as string

      // Close settings so toast & navigation are visible on main shell
      await dialog.getByRole('button', { name: 'Close settings' }).click()

      // Push on-screen notification from remote API
      const toastRes = await httpsReq(18443, caPem, {
        method: 'POST',
        path: '/api/v1/kiosk/notify',
        headers: { Cookie: cookie, 'X-HomeOS-CSRF': csrf },
        body: JSON.stringify({ title: 'Doorbell', message: 'Front door motion', tone: 'info' })
      })
      expect(toastRes.status).toBe(200)
      await expect(page.getByTestId('remote-toast-banner')).toContainText('Front door motion')

      // Trigger remote navigation to Plex
      const navRes = await httpsReq(18443, caPem, {
        method: 'POST',
        path: '/api/v1/kiosk/open-service',
        headers: { Cookie: cookie, 'X-HomeOS-CSRF': csrf },
        body: JSON.stringify({ serviceId: 'plex' })
      })
      expect(navRes.status).toBe(200)
      await expect(page.getByTestId('topbar-subtitle')).toHaveText('Plex')
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })
})
