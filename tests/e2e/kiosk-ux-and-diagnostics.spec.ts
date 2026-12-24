import * as fs from 'node:fs'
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
  return fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-e2e-kiosk-'))
}

function removeDirSafe(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

test.describe('Kiosk UX, Offline Icons, Backup & Diagnostics', () => {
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

      // Confirm zoom persisted to services.yaml
      const rawYaml = fs.readFileSync(path.join(userDataDir, 'config', 'services.yaml'), 'utf8')
      expect(rawYaml).toContain('zoomFactor: 1.1')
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

      // Open Diagnostics in Settings -> Backup & Data
      await page.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('tab', { name: 'Backup & Data' }).click()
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
})
