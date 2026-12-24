import * as fs from 'node:fs'
import * as http from 'node:http'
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

function createTempDir(prefix = 'homeos-e2e-p5-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

function removeDirSafe(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

function seedService(userDataDir: string, id: string, name: string, url: string): void {
  const configDir = path.join(userDataDir, 'config')
  fs.mkdirSync(configDir, { recursive: true })
  const data = {
    groups: [
      {
        id: 'lock-tests',
        name: 'Lock Tests',
        icon: 'mdi:lock',
        services: [
          {
            id,
            name,
            url,
            icon: 'mdi:web',
            description: 'Test view behind lock screen',
            pinned: true
          }
        ]
      }
    ]
  }
  fs.writeFileSync(path.join(configDir, 'services.yaml'), yaml.dump(data), 'utf8')
}

async function startSimpleServer(): Promise<{ server: http.Server; url: string }> {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' })
    res.end('<html><head><title>Secret Dashboard</title></head><body>Private</body></html>')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  return { server, url: `http://127.0.0.1:${port}` }
}

test.describe('HomeOS Phase 5 E2E (Secure Lock Screen)', () => {
  test('hashes password with scrypt on disk, locks, and unlocks via Virtual Keyboard', async () => {
    const userDataDir = createTempDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await page.getByTestId('sidebar').getByRole('button', { name: 'App Settings' }).click()
      const dialog = page.getByRole('dialog')

      await dialog.getByLabel('New Password').fill('home')
      await dialog.getByLabel('Confirm Password').fill('home')
      await dialog.getByLabel('Enable Inactivity Lock').click()
      await dialog.getByRole('button', { name: 'Save Lock Settings' }).click()
      await expect(dialog.getByTestId('lock-settings-status')).toContainText('saved')

      // Verify password is scrypt-hashed on disk (NO plaintext!)
      const lockFile = path.join(userDataDir, 'config', 'lock-screen.json')
      const rawContent = fs.readFileSync(lockFile, 'utf8')
      const parsed = JSON.parse(rawContent)
      expect(parsed.passwordHash).toMatch(/^scrypt\$/)
      expect(rawContent).not.toContain('"home"')

      // Also verify renderer never receives passwordHash
      const publicState = await page.evaluate(() =>
        (globalThis as unknown as { homeos: HomeOsApi }).homeos.getLockState()
      )
      expect(publicState.ok).toBe(true)
      if (publicState.ok) {
        expect(publicState.data.hasPassword).toBe(true)
        expect('passwordHash' in publicState.data).toBe(false)
      }

      await dialog.getByRole('button', { name: 'Lock Now' }).click()
      const overlay = page.getByTestId('lock-screen-overlay')
      await expect(overlay).toBeVisible()

      // Wrong password fails
      const pwInput = overlay.getByLabel('Unlock password')
      await pwInput.fill('wrong')
      await overlay.getByRole('button', { name: 'Unlock' }).click()
      await expect(overlay.getByTestId('lock-error')).toContainText('Incorrect password')

      // Unlock using Virtual Keyboard touch keys
      const kb = overlay.getByTestId('virtual-keyboard')
      await expect(kb).toBeVisible()
      await kb.getByRole('button', { name: 'h', exact: true }).click()
      await kb.getByRole('button', { name: 'o', exact: true }).click()
      await kb.getByRole('button', { name: 'm', exact: true }).click()
      await kb.getByRole('button', { name: 'e', exact: true }).click()
      await overlay.getByRole('button', { name: 'Unlock' }).click()

      await expect(overlay).toBeHidden()
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('hides active WebContentsView when locked and triggers rate-limit lockout', async () => {
    const userDataDir = createTempDir()
    const { server, url } = await startSimpleServer()
    seedService(userDataDir, 'secret-app', 'Secret App', url)

    const app = await launchHomeOs(userDataDir)
    try {
      const page = await app.firstWindow()
      await page.getByRole('button', { name: 'Open Secret App' }).click()
      await expect(page.getByTestId('service-toolbar')).toBeVisible()

      await page.evaluate(() =>
        (globalThis as unknown as { homeos: HomeOsApi }).homeos.updateLockSettings({
          isEnabled: true,
          newPassword: 'correct-pin'
        })
      )
      await page.evaluate(() =>
        (globalThis as unknown as { homeos: HomeOsApi }).homeos.lockNow()
      )

      const overlay = page.getByTestId('lock-screen-overlay')
      await expect(overlay).toBeVisible()

      await expect
        .poll(async () => {
          const pool = await page.evaluate(() =>
            (globalThis as unknown as { homeos: HomeOsApi }).homeos.getViewPoolStatus()
          )
          return pool.ok ? pool.data.overlayHidden : false
        })
        .toBe(true)

      // 3 consecutive wrong passwords trigger progressive lockout
      const pwInput = overlay.getByLabel('Unlock password')
      for (let i = 0; i < 3; i++) {
        await pwInput.fill(`bad-${i}`)
        await overlay.getByRole('button', { name: 'Unlock' }).click()
      }

      await expect(overlay.getByTestId('lock-error')).toContainText('Too many failed attempts')
      await expect(overlay.getByRole('button', { name: /Locked \(/ })).toBeDisabled()
    } finally {
      await app.close()
      server.close()
      removeDirSafe(userDataDir)
    }
  })

  test('persists lock settings and auto-locks after inactivity timeout across restart', async () => {
    const userDataDir = createTempDir()

    const app1 = await launchHomeOs(userDataDir)
    try {
      const page1 = await app1.firstWindow()
      const res = await page1.evaluate(() =>
        (globalThis as unknown as { homeos: HomeOsApi }).homeos.updateLockSettings({
          isEnabled: true,
          timeoutMs: 1200,
          newPassword: 'idle-unlock'
        })
      )
      expect(res.ok).toBe(true)
    } finally {
      await app1.close()
    }

    const app2 = await launchHomeOs(userDataDir)
    try {
      const page2 = await app2.firstWindow()
      await expect(page2.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
      // Wait for main-process idle monitor to lock automatically (HOMEOS_TEST_MODE uses app timer)
      await expect(page2.getByTestId('lock-screen-overlay')).toBeVisible({ timeout: 6000 })
    } finally {
      await app2.close()
      removeDirSafe(userDataDir)
    }
  })
})
