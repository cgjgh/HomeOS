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

test.describe('Lock Screen, Touch PIN Pad & Admin Protection', () => {
  test('hashes password with scrypt on disk, locks, and unlocks via Virtual Keyboard', async () => {
    const userDataDir = createTempDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await page.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('tab', { name: 'Security' }).click()

      await dialog.getByLabel('New Password').fill('home')
      await dialog.getByLabel('Confirm Password').fill('home')
      await dialog.getByRole('button', { name: 'Set Password' }).click()
      await expect(dialog.getByTestId('lock-settings-status')).toContainText('Password set')

      await dialog.getByLabel('Inactivity Lock').click()
      await expect(dialog.getByLabel('Inactivity Lock')).toBeChecked()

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

  test('protects admin dialogs with Touch PIN Pad and allows removing password', async () => {
    const userDataDir = createTempDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await page.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      const settingsDialog = page.getByRole('dialog')
      await settingsDialog.getByRole('tab', { name: 'Security' }).click()

      await settingsDialog.locator('#lock-new-password').fill('2468')
      await settingsDialog.locator('#lock-confirm-password').fill('2468')
      await settingsDialog.getByRole('button', { name: 'Set Password' }).click()
      await expect(settingsDialog.getByTestId('lock-settings-status')).toContainText('Password set')

      await settingsDialog.locator('#lock-protect-admin').click()
      await expect(settingsDialog.locator('#lock-protect-admin')).toBeChecked()
      await settingsDialog.locator('#lock-pin-pad').click()
      await expect(settingsDialog.locator('#lock-pin-pad')).toBeChecked()

      await settingsDialog.getByRole('button', { name: 'Close settings' }).click()

      // Re-opening Settings now prompts AdminGateDialog with Touch PIN Pad
      await page.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      const gate = page.getByTestId('admin-gate-dialog')
      await expect(gate).toBeVisible()
      await expect(gate.getByTestId('pin-pad')).toBeVisible()

      for (const digit of ['2', '4', '6', '8']) {
        await gate.getByRole('button', { name: digit, exact: true }).click()
      }
      await gate.getByRole('button', { name: 'Verify' }).click()

      const reopened = page.getByRole('dialog')
      await expect(reopened).toBeVisible()
      await expect(reopened.getByRole('heading', { name: 'Settings' })).toBeVisible()

      // Closing Settings and opening Manage Services reuses the active admin session without re-prompting
      await reopened.getByRole('button', { name: 'Close settings' }).click()
      const lockAdminBtn = page.getByTestId('topbar-lock-admin-btn')
      await expect(lockAdminBtn).toBeVisible()
      await page.getByTestId('sidebar').getByRole('button', { name: 'Manage Services' }).click()
      await expect(page.getByTestId('admin-gate-dialog')).toBeHidden()
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.getByRole('button', { name: 'Close service manager' }).click()

      // Clicking the TopBar Admin button immediately re-arms protection and enforces IPC AUTH_ERROR
      await lockAdminBtn.click()
      await expect(lockAdminBtn).toBeHidden()
      const blockedIpc = await page.evaluate(() =>
        (globalThis as unknown as { homeos: HomeOsApi }).homeos.updateSettings({ kioskMode: true })
      )
      expect(blockedIpc.ok).toBe(false)
      if (!blockedIpc.ok) {
        expect(blockedIpc.error.code).toBe('AUTH_ERROR')
      }

      // Re-open Settings, switch AdminGateDialog to keyboard mode, and verify vertical centering above VK
      await page.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      const gate2 = page.getByTestId('admin-gate-dialog')
      await expect(gate2).toBeVisible()
      await gate2.getByRole('button', { name: 'Use Keyboard' }).click()
      await gate2.getByRole('button', { name: 'Toggle admin keyboard' }).click()
      const vk = page.getByTestId('virtual-keyboard')
      await expect(vk).toBeVisible()
      const gateBox = await gate2.boundingBox()
      const vkBox = await vk.boundingBox()
      expect(gateBox).not.toBeNull()
      expect(vkBox).not.toBeNull()
      if (gateBox && vkBox) {
        const expectedCenter = vkBox.y / 2
        const actualCenter = gateBox.y + gateBox.height / 2
        expect(Math.abs(actualCenter - expectedCenter)).toBeLessThan(24)
        expect(gateBox.y + gateBox.height).toBeLessThan(vkBox.y)
      }
      await gate2.getByLabel('Admin password').fill('2468')
      await gate2.getByRole('button', { name: 'Verify' }).click()

      const reopenedAgain = page.getByRole('dialog')
      await expect(reopenedAgain).toBeVisible()

      // Remove password cleanly
      await reopenedAgain.getByRole('tab', { name: 'Security' }).click()
      await reopenedAgain.getByTestId('lock-clear-password-btn').click()
      const confirmDialog = page.getByRole('alertdialog')
      await confirmDialog.getByLabel('Current password').fill('2468')
      await confirmDialog.getByRole('button', { name: 'Remove Password' }).click()
      await expect(reopenedAgain.getByTestId('lock-settings-status')).toContainText('removed')
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })
})
