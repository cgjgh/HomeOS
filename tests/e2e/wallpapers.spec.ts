import * as fs from 'node:fs'
import * as http from 'node:http'
import * as os from 'node:os'
import * as path from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'

const MAIN_ENTRY = path.resolve(__dirname, '../../out/main/index.js')

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x02, 0x00, 0x00, 0x00, 0x02,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x72, 0xb6, 0x0d,
  0x24, 0x00, 0x00, 0x00, 0x14, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x64, 0x60, 0xf8, 0xcf,
  0xc0, 0x50, 0x0f, 0x00, 0x05, 0x10, 0x01, 0x00,
  0x0a, 0x01, 0x02, 0xfe, 0x05, 0x5a, 0x0c, 0x6b,
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
  0xae, 0x42, 0x60, 0x82
])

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

function createTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

function removeDirSafe(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

test.describe('Wallpapers (Homescreen, Lockscreen & Online Auto-Update)', () => {
  test('imports local wallpaper, persists across restart, and loads online lockscreen wallpaper', async () => {
    const userDataDir = createTempDir('homeos-wall-e2e-')
    const samplePng = path.join(userDataDir, 'local-bg.png')
    fs.writeFileSync(samplePng, VALID_PNG)

    const server = http.createServer((req, res) => {
      if (req.url === '/online.png') {
        res.writeHead(200, { 'Content-Type': 'image/png' })
        res.end(VALID_PNG)
        return
      }
      res.writeHead(404)
      res.end()
    })

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const addr = server.address() as { port: number }
    const onlineUrl = `http://127.0.0.1:${addr.port}/online.png`

    try {
      const app1 = await launchHomeOs(userDataDir)
      try {
        const page1 = await app1.firstWindow()
        const consoleErrors: string[] = []
        const pageErrors: string[] = []
        page1.on('pageerror', (err) => pageErrors.push(err.message))
        page1.on('console', (msg) => {
          if (msg.type() === 'error') consoleErrors.push(msg.text())
        })

        await expect(page1.getByRole('heading', { name: 'Dashboard' })).toBeVisible()

        // Import local PNG for homescreen via IPC (test mode supports filePath override)
        const importRes = await page1.evaluate(async (filePath) => {
          return window.homeos!.importWallpaperImage('homescreen', filePath)
        }, samplePng)
        expect(importRes.ok).toBe(true)

        await expect(page1.getByTestId('homeos-shell')).toHaveAttribute('data-has-wallpaper', 'true')
        await expect(page1.getByTestId('homescreen-wallpaper')).toHaveAttribute(
          'data-wallpaper-mode',
          'local'
        )

        // Verify homeos-media:// image actually resolves via img-src + custom protocol handler
        const imgLoad = await page1.evaluate(async (url) => {
          return new Promise<{ loaded: boolean; width: number; height: number }>((resolve) => {
            const img = new Image()
            img.onload = () => resolve({ loaded: true, width: img.naturalWidth, height: img.naturalHeight })
            img.onerror = () => resolve({ loaded: false, width: 0, height: 0 })
            img.src = url
          })
        }, importRes.ok ? importRes.data.entry!.url : '')
        expect(imgLoad).toEqual({ loaded: true, width: 2, height: 2 })

        // Configure lockscreen online wallpaper from local HTTP server
        const updateRes = await page1.evaluate(async (url) => {
          await window.homeos!.updateWallpaperSlot({
            target: 'lockscreen',
            mode: 'online',
            onlineProvider: 'custom-url',
            customUrl: url,
            sameAsHomescreen: false
          })
          return window.homeos!.refreshOnlineWallpaper('lockscreen')
        }, onlineUrl)
        expect(updateRes.ok).toBe(true)
        if (updateRes.ok) {
          expect(updateRes.data.lockscreen.lastError).toBeNull()
          expect(updateRes.data.lockscreen.resolvedUrl).toContain('homeos-media://wallpapers/')
        }

        // Enable lock password and lock the screen
        await page1.evaluate(async () => {
          await window.homeos!.updateLockSettings({ isEnabled: true, newPassword: '1234' })
          await window.homeos!.lockNow()
        })

        const lockOverlay = page1.getByTestId('lock-screen-overlay')
        await expect(lockOverlay).toBeVisible()
        await expect(lockOverlay).toHaveAttribute('data-has-wallpaper', 'true')
        await expect(page1.getByTestId('lockscreen-wallpaper')).toHaveAttribute(
          'data-wallpaper-mode',
          'online'
        )

        expect(pageErrors).toEqual([])
        expect(consoleErrors).toEqual([])
      } finally {
        await app1.close()
      }

      // Verify persistence across real app restart
      const app2 = await launchHomeOs(userDataDir)
      try {
        const page2 = await app2.firstWindow()
        await expect(page2.getByTestId('homeos-shell')).toHaveAttribute('data-has-wallpaper', 'true')
        await expect(page2.getByTestId('homescreen-wallpaper')).toHaveAttribute(
          'data-wallpaper-mode',
          'local'
        )
      } finally {
        await app2.close()
      }
    } finally {
      server.close()
      removeDirSafe(userDataDir)
    }
  })
})
