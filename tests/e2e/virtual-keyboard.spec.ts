import * as fs from 'node:fs'
import * as http from 'node:http'
import * as os from 'node:os'
import * as path from 'node:path'
import type { AddressInfo } from 'node:net'
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'
import yaml from 'js-yaml'
import type { HomeOsApi } from '@shared/api'

const MAIN_ENTRY = path.resolve(__dirname, '../../out/main/index.js')
const VIEW_PRELOAD = path.resolve(__dirname, '../../out/preload/view-input.js')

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

function createTempDir(prefix = 'homeos-e2e-p4-'): string {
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
        id: 'test-inputs',
        name: 'Input Tests',
        icon: 'mdi:keyboard',
        services: [
          {
            id,
            name,
            url,
            icon: 'mdi:form-textbox',
            description: 'Cross-origin embedded input page',
            pinned: true
          }
        ]
      }
    ]
  }
  fs.writeFileSync(path.join(configDir, 'services.yaml'), yaml.dump(data), 'utf8')
}

async function startInputTestServer(): Promise<{ server: http.Server; url: string }> {
  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>TXT=;NUM=</title>
    <style>
      html, body { margin: 0; padding: 0; font-family: sans-serif; background: #111; color: #fff; }
      input { display: block; width: 100%; height: 60px; font-size: 24px; box-sizing: border-box; margin: 0; padding: 8px; }
    </style>
  </head>
  <body>
    <input id="txt" type="text" placeholder="Text input" />
    <input id="num" type="number" inputmode="numeric" placeholder="Number input" />
    <script>
      const txt = document.getElementById('txt');
      const num = document.getElementById('num');
      function sync() {
        document.title = 'TXT=' + txt.value + ';NUM=' + num.value;
      }
      txt.addEventListener('input', sync);
      num.addEventListener('input', sync);
    </script>
  </body>
</html>`

  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' })
    res.end(html)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  return { server, url: `http://127.0.0.1:${port}` }
}

test.describe('Virtual Keyboard & Embedded Input Bridge', () => {
  test('emits standalone sandbox-safe preload bundle with zero relative chunk requires', () => {
    expect(fs.existsSync(VIEW_PRELOAD)).toBe(true)
    const content = fs.readFileSync(VIEW_PRELOAD, 'utf8')
    expect(content).not.toMatch(/require\(["']\.\//)
  })

  test('types into shell search input via Virtual Keyboard and filters dashboard', async () => {
    const userDataDir = createTempDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await expect(page.getByTestId('service-card')).toHaveCount(6)

      const sidebar = page.getByTestId('sidebar')
      const sidebarBefore = await sidebar.boundingBox()
      expect(sidebarBefore).not.toBeNull()

      const search = page.getByRole('searchbox', { name: 'Search services' })
      await search.click()

      const kb = page.getByTestId('virtual-keyboard')
      await expect(kb).toBeVisible()
      await expect(kb).toHaveAttribute('data-target', 'shell')
      await expect(kb).toHaveAttribute('data-floating', 'true')

      const sidebarAfter = await sidebar.boundingBox()
      expect(sidebarAfter).not.toBeNull()
      expect(Math.abs(sidebarAfter!.height - sidebarBefore!.height)).toBeLessThanOrEqual(1)

      await kb.getByRole('button', { name: 'n', exact: true }).click()
      await kb.getByRole('button', { name: 'o', exact: true }).click()
      await kb.getByRole('button', { name: 'd', exact: true }).click()
      await kb.getByRole('button', { name: 'e', exact: true }).click()

      await expect(search).toHaveValue('node')
      await expect(page.getByTestId('service-card')).toHaveCount(1)

      await kb.getByRole('button', { name: 'Hide virtual keyboard' }).click()
      await expect(kb).toBeHidden()
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('auto-switches to numeric layout in Keyboard Settings and persists Show on Focus', async () => {
    const userDataDir = createTempDir()

    const app1 = await launchHomeOs(userDataDir)
    try {
      const page1 = await app1.firstWindow()
      await page1.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      const settingsDialog = page1.getByTestId('app-settings-dialog')
      await settingsDialog.getByRole('tab', { name: 'Device' }).click()
      await settingsDialog.getByRole('button', { name: 'Virtual Keyboard' }).click()
      const dialog = page1.getByTestId('keyboard-settings-dialog')
      await expect(dialog).toBeVisible()

      const numInput = dialog.getByLabel('Test Numeric Input')
      await numInput.click()

      const kb = page1.getByTestId('virtual-keyboard')
      await expect(kb).toBeVisible()
      await expect(kb).toHaveAttribute('data-layout', 'numeric')

      await kb.getByRole('button', { name: '4', exact: true }).click()
      await kb.getByRole('button', { name: '2', exact: true }).click()
      await expect(numInput).toHaveValue('42')

      await dialog.getByLabel('Show on Focus').click()
      await expect(kb).toBeHidden()
    } finally {
      await app1.close()
    }

    const app2 = await launchHomeOs(userDataDir)
    try {
      const page2 = await app2.firstWindow()
      await page2.getByRole('searchbox', { name: 'Search services' }).click()
      await expect(page2.getByTestId('virtual-keyboard')).toBeHidden()
    } finally {
      await app2.close()
      removeDirSafe(userDataDir)
    }
  })

  test('auto-hides on shell input blur and respects Auto-Hide on Focus Loss toggle', async () => {
    const userDataDir = createTempDir()
    const app = await launchHomeOs(userDataDir)
    try {
      const page = await app.firstWindow()
      const search = page.getByRole('searchbox', { name: 'Search services' })
      await search.click()
      const kb = page.getByTestId('virtual-keyboard')
      await expect(kb).toBeVisible()

      // Clicking non-input shell heading blurs the input and auto-hides the keyboard
      await page.getByRole('heading', { name: 'Dashboard' }).click()
      await expect(kb).toBeHidden()

      // Disable Auto-Hide on Focus Loss in Keyboard Settings and verify blur keeps it open
      await page.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      const settingsDialog = page.getByTestId('app-settings-dialog')
      await settingsDialog.getByRole('tab', { name: 'Device' }).click()
      await settingsDialog.getByRole('button', { name: 'Virtual Keyboard' }).click()
      const dialog = page.getByTestId('keyboard-settings-dialog')
      await expect(dialog).toBeVisible()

      const autoHideSwitch = dialog.getByLabel('Auto-Hide on Focus Loss')
      await expect(autoHideSwitch).toBeChecked()
      await autoHideSwitch.click()
      await expect(autoHideSwitch).not.toBeChecked()

      await dialog.getByLabel('Test Text Input').click()
      await expect(kb).toBeVisible()
      await dialog.getByText('Keyboard Size').click()
      await expect(kb).toBeVisible()
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('bridges Virtual Keyboard into cross-origin WebContentsView and shrinks viewport', async () => {
    const userDataDir = createTempDir()
    const { server, url } = await startInputTestServer()
    seedService(userDataDir, 'input-app', 'Input App', url)

    const app = await launchHomeOs(userDataDir)
    try {
      const page = await app.firstWindow()
      await page.getByRole('button', { name: 'Open Input App' }).click()
      await expect(page.getByTestId('service-toolbar')).toBeVisible()

      await expect
        .poll(async () => {
          const res = await page.evaluate(() =>
            (globalThis as unknown as { homeos: HomeOsApi }).homeos.getViewState('input-app')
          )
          return res.ok && res.data ? res.data.title : ''
        })
        .toBe('TXT=;NUM=')

      const sidebar = page.getByTestId('sidebar')
      const sidebarBefore = await sidebar.boundingBox()
      expect(sidebarBefore).not.toBeNull()

      const viewport = page.getByTestId('service-viewport')
      const boxBefore = await viewport.boundingBox()
      expect(boxBefore).not.toBeNull()

      // Send a real Chromium mouse click directly into the child WebContentsView
      // (Playwright's page.mouse.click only targets the parent shell WebContents).
      const clickInsideChildView = async (x: number, y: number): Promise<void> => {
        await app.evaluate(
          async ({ BrowserWindow }, coords) => {
            const win = BrowserWindow.getAllWindows()[0]
            win.show()
            win.focus()
            const child = win.contentView.children[0] as unknown as {
              webContents: {
                focus: () => void
                sendInputEvent: (event: Record<string, unknown>) => void
                executeJavaScript: (code: string) => Promise<unknown>
              }
            }
            child.webContents.focus()
            child.webContents.sendInputEvent({
              type: 'mouseMove',
              x: coords.x,
              y: coords.y
            })
            child.webContents.sendInputEvent({
              type: 'mouseDown',
              x: coords.x,
              y: coords.y,
              button: 'left',
              clickCount: 1
            })
            child.webContents.sendInputEvent({
              type: 'mouseUp',
              x: coords.x,
              y: coords.y,
              button: 'left',
              clickCount: 1
            })
            // Ensure headless Xvfb focuses the element at (x, y) if X11 drops child window focus
            await child.webContents.executeJavaScript(
              `(() => {
                const el = document.elementFromPoint(${coords.x}, ${coords.y});
                if (el && typeof el.focus === 'function' && document.activeElement !== el) {
                  el.focus();
                }
              })()`
            )
          },
          { x, y }
        )
      }

      // Click inside the embedded page's text input (<input id="txt"> is top 60px)
      await clickInsideChildView(120, 30)

      const kb = page.getByTestId('virtual-keyboard')
      await expect(kb).toBeVisible({ timeout: 5000 })
      await expect(kb).toHaveAttribute('data-target', 'view')
      await expect(kb).toHaveAttribute('data-layout', 'default')
      await expect(kb).toHaveAttribute('data-floating', 'false')

      // Viewport must shrink when the non-floating virtual keyboard opens, while sidebar stays full-height
      const boxAfter = await viewport.boundingBox()
      expect(boxAfter!.height).toBeLessThan(boxBefore!.height - 100)
      const sidebarAfter = await sidebar.boundingBox()
      expect(sidebarAfter).not.toBeNull()
      expect(Math.abs(sidebarAfter!.height - sidebarBefore!.height)).toBeLessThanOrEqual(1)

      await kb.getByRole('button', { name: 'h', exact: true }).click()
      await kb.getByRole('button', { name: 'i', exact: true }).click()

      await expect
        .poll(async () => {
          const res = await page.evaluate(() =>
            (globalThis as unknown as { homeos: HomeOsApi }).homeos.getViewState('input-app')
          )
          return res.ok && res.data ? res.data.title : ''
        })
        .toBe('TXT=hi;NUM=')

      // Click inside the embedded page's number input (<input id="num"> is y: 60..120)
      await clickInsideChildView(120, 90)
      await expect(kb).toHaveAttribute('data-layout', 'numeric', { timeout: 5000 })

      await kb.getByRole('button', { name: '7', exact: true }).click()
      await kb.getByRole('button', { name: '5', exact: true }).click()

      await expect
        .poll(async () => {
          const res = await page.evaluate(() =>
            (globalThis as unknown as { homeos: HomeOsApi }).homeos.getViewState('input-app')
          )
          return res.ok && res.data ? res.data.title : ''
        })
        .toBe('TXT=hi;NUM=75')
    } finally {
      await app.close()
      server.close()
      removeDirSafe(userDataDir)
    }
  })
})
