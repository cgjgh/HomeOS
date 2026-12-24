import * as fs from 'node:fs'
import * as http from 'node:http'
import * as os from 'node:os'
import * as path from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'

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

function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-e2e-p8-'))
}

function removeDirSafe(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

test.describe('HomeOS Phase 8 E2E (Parity & Kiosk Hardening)', () => {
  test('renders offline bundled icons, windowed controls, and handles global shortcuts', async () => {
    const userDataDir = createTempDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      const iconifyRequests: string[] = []
      page.on('request', (req) => {
        if (req.url().includes('iconify.design')) {
          iconifyRequests.push(req.url())
        }
      })

      await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
      await expect(page.getByTestId('window-controls')).toBeVisible()
      await expect(page.getByTestId('topbar-stats-chip')).toBeVisible()

      // Verify SVG icons actually rendered from local bundled collections
      const svgCount = await page.locator('svg').count()
      expect(svgCount).toBeGreaterThan(5)
      expect(iconifyRequests).toHaveLength(0)

      // Global shortcut Ctrl+B toggles sidebar collapsed state
      await expect(page.getByTestId('sidebar')).toHaveAttribute('data-collapsed', 'false')
      await page.keyboard.press('Control+b')
      await expect(page.getByTestId('sidebar')).toHaveAttribute('data-collapsed', 'true')
      await page.keyboard.press('Control+b')
      await expect(page.getByTestId('sidebar')).toHaveAttribute('data-collapsed', 'false')

      // Open service, verify TopBar stats chip stays visible, test zoom + Focus Mode + Ctrl+H
      await page.getByRole('button', { name: 'Open Plex' }).click()
      await expect(page.getByTestId('service-toolbar')).toBeVisible()
      await expect(page.getByTestId('topbar-stats-chip')).toBeVisible()

      await page.getByRole('button', { name: 'Zoom in' }).click()
      await expect(page.getByTestId('zoom-reset-button')).toHaveText('110%')

      await page.getByRole('button', { name: 'Enter focus mode' }).click()
      await expect(page.getByTestId('zen-mode-bar')).toBeVisible()
      await expect(page.getByTestId('sidebar')).toBeHidden()
      await page.getByRole('button', { name: 'Exit focus mode' }).click()
      await expect(page.getByTestId('service-toolbar')).toBeVisible()

      // Return to dashboard via Ctrl+H
      await page.keyboard.press('Control+h')
      await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()

      // Reopen Plex and confirm zoom persisted to services.yaml
      const rawYaml = fs.readFileSync(path.join(userDataDir, 'config', 'services.yaml'), 'utf8')
      expect(rawYaml).toContain('zoomFactor: 1.1')
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('protects admin dialogs with Touch PIN Pad and allows removing password', async () => {
    const userDataDir = createTempDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await page.getByTestId('sidebar').getByRole('button', { name: 'App Settings' }).click()
      const settingsDialog = page.getByRole('dialog')

      await settingsDialog.locator('#lock-new-password').fill('2468')
      await settingsDialog.locator('#lock-confirm-password').fill('2468')
      await settingsDialog.locator('#lock-protect-admin').click()
      await settingsDialog.locator('#lock-pin-pad').click()
      await settingsDialog.getByRole('button', { name: 'Save Lock Settings' }).click()
      await expect(settingsDialog.getByTestId('lock-settings-status')).toContainText('saved')

      await settingsDialog.getByRole('button', { name: 'Close settings' }).click()

      // Re-opening App Settings now prompts AdminGateDialog with Touch PIN Pad
      await page.getByTestId('sidebar').getByRole('button', { name: 'App Settings' }).click()
      const gate = page.getByTestId('admin-gate-dialog')
      await expect(gate).toBeVisible()
      await expect(gate.getByTestId('pin-pad')).toBeVisible()

      for (const digit of ['2', '4', '6', '8']) {
        await gate.getByRole('button', { name: digit, exact: true }).click()
      }
      await gate.getByRole('button', { name: 'Verify' }).click()

      const reopened = page.getByRole('dialog')
      await expect(reopened).toBeVisible()
      await expect(reopened.getByRole('heading', { name: 'Application Settings' })).toBeVisible()

      // Remove password cleanly
      await reopened.locator('#lock-current-password').fill('2468')
      await reopened.getByTestId('lock-clear-password-btn').click()
      await expect(reopened.getByTestId('lock-settings-status')).toContainText('removed')
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('exports/imports config backup bundle and shows diagnostics report', async () => {
    const userDataDir = createTempDir()
    const backupPath = path.join(userDataDir, 'test-backup.json')
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()

      // Export & import bundle via IPC test filePath override
      const exportRes = await page.evaluate(async (fp) => {
        return window.homeos?.exportConfigBundle(fp)
      }, backupPath)
      expect(exportRes?.ok).toBe(true)
      expect(fs.existsSync(backupPath)).toBe(true)

      // Modify exported theme to verify import applies it
      const bundle = JSON.parse(fs.readFileSync(backupPath, 'utf8'))
      bundle.appSettings.theme = 'light'
      fs.writeFileSync(backupPath, JSON.stringify(bundle, null, 2), 'utf8')

      const importRes = await page.evaluate(async (fp) => {
        return window.homeos?.importConfigBundle(fp)
      }, backupPath)
      expect(importRes?.ok).toBe(true)
      if (importRes?.ok) {
        expect(importRes.data.importedServices).toBe(6)
      }

      // Open Diagnostics in App Settings
      await page.getByTestId('sidebar').getByRole('button', { name: 'App Settings' }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('button', { name: 'View Diagnostics' }).click()
      const panel = dialog.getByTestId('diagnostics-panel')
      await expect(panel).toBeVisible()
      await expect(panel).toContainText('Electron:')
      await expect(panel).toContainText('homeos.log')
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('opens Hardware Controls from TopBar and probes live local service health dot', async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' })
      res.end('ok')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const addr = server.address()
    const port = typeof addr === 'object' && addr ? addr.port : 0

    const userDataDir = createTempDir()
    fs.mkdirSync(path.join(userDataDir, 'config'), { recursive: true })
    fs.writeFileSync(
      path.join(userDataDir, 'config', 'services.yaml'),
      `groups:\n  - id: lab\n    name: Lab\n    icon: mdi:server\n    services:\n      - id: local-ok\n        name: Local OK\n        url: http://127.0.0.1:${port}/\n        icon: mdi:check\n        description: Health test\n        pinned: false\n`,
      'utf8'
    )

    const app = await launchHomeOs(userDataDir)
    try {
      const page = await app.firstWindow()
      const card = page.getByTestId('service-card')
      await expect(card).toHaveCount(1)
      await expect(card.getByTestId('service-health-dot')).toHaveAttribute('data-status', 'online', {
        timeout: 5000
      })

      await page.getByRole('button', { name: 'Hardware controls' }).click()
      const dialog = page.getByTestId('hardware-controls-dialog')
      await expect(dialog).toBeVisible()
      await dialog.getByRole('button', { name: 'Blank Screen Now' }).click()
      await expect(dialog.getByTestId('hardware-status')).toContainText('Simulated screen blank')
    } finally {
      await app.close()
      await new Promise<void>((resolve) => server.close(() => resolve()))
      removeDirSafe(userDataDir)
    }
  })
})
