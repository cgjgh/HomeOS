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
  return fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-e2e-p6-'))
}

function removeDirSafe(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

test.describe('System Telemetry, Network, Power & Hardware Controls', () => {
  test('displays live system stats strip on Dashboard', async () => {
    const userDataDir = createTempDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      const strip = page.getByTestId('system-stats-strip')
      await expect(strip).toBeVisible()
      await expect(strip).toContainText('%', { timeout: 10000 })
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('validates static IPv4 inside Network Settings dialog', async () => {
    const userDataDir = createTempDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await page.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      const settingsDialog = page.getByTestId('app-settings-dialog')
      await settingsDialog.getByRole('tab', { name: 'Device' }).click()
      await settingsDialog.getByRole('button', { name: 'Network' }).click()
      const dialog = page.getByTestId('network-settings-dialog')
      await expect(dialog).toBeVisible()

      // Wait for host interfaces to finish loading
      await expect(dialog.getByRole('button', { name: 'Static' })).toBeVisible({ timeout: 10000 })
      await dialog.getByRole('button', { name: 'Static' }).click()
      const ipInput = dialog.getByLabel('IP Address')
      await ipInput.fill('999.999.1.1')
      await dialog.getByRole('button', { name: 'Apply IP Settings' }).click()

      await expect(ipInput).toHaveAttribute('aria-invalid', 'true')
      await expect(dialog.getByText(/valid IPv4/i)).toBeVisible()
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('executes two-step confirmed Reboot in dry-run test mode without rebooting host', async () => {
    const userDataDir = createTempDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await page.getByTestId('sidebar').getByRole('button', { name: 'Power Controls' }).click()
      const dialog = page.getByTestId('power-controls-dialog')
      await expect(dialog).toBeVisible()

      await dialog.getByRole('button', { name: 'Reboot Device' }).click()
      const confirmDialog = page.getByRole('alertdialog')
      await expect(confirmDialog).toHaveAttribute('data-testid', 'confirm-dialog')

      await confirmDialog.getByRole('button', { name: 'Confirm Reboot' }).click()
      await expect(dialog.getByTestId('power-status')).toContainText('Simulated reboot')
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('opens Hardware Controls from TopBar and triggers dry-run screen blank', async () => {
    const userDataDir = createTempDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await page.getByRole('button', { name: 'Hardware controls' }).click()
      const dialog = page.getByTestId('hardware-controls-dialog')
      await expect(dialog).toBeVisible()
      await dialog.getByRole('button', { name: 'Blank Screen Now' }).click()
      await expect(dialog.getByTestId('hardware-status')).toContainText('Simulated screen blank')
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })
})
