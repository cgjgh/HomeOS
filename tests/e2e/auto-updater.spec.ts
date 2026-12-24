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
  return fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-e2e-p7-'))
}

function removeDirSafe(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

test.describe('In-App Auto-Updater', () => {
  test('reports unpackaged updater state cleanly without errors', async () => {
    const userDataDir = createTempDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await page.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      const dialog = page.getByRole('dialog')

      await dialog.getByRole('tab', { name: 'Updates' }).click()
      await dialog.getByRole('button', { name: 'Check for Updates' }).click()
      await expect(dialog.getByTestId('updater-status-text')).toContainText(
        'Auto-updates are available in packaged builds.'
      )
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })
})
