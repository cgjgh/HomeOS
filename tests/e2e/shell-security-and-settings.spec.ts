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

function createTempUserDataDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-e2e-'))
}

function removeDirSafe(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

test.describe('Shell, Security Posture & App Settings', () => {
  test('launches cleanly and renders shell without console or page errors', async () => {
    const userDataDir = createTempUserDataDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      const pageErrors: string[] = []
      const consoleErrors: string[] = []

      page.on('pageerror', (err) => pageErrors.push(err.message))
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text())
      })

      await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
      await expect(page.getByTestId('topbar-clock')).toBeVisible()
      await expect(page.getByTestId('sidebar')).toBeVisible()
      await expect(page.getByTestId('homeos-shell')).toHaveAttribute('data-theme', 'dark')

      expect(pageErrors).toEqual([])
      expect(consoleErrors).toEqual([])
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('enforces strict Electron security posture in renderer', async () => {
    const userDataDir = createTempUserDataDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await expect(page.getByTestId('homeos-shell')).toBeVisible()

      const posture = await page.evaluate(() => {
        const win = globalThis as unknown as Record<string, unknown>
        return {
          hasRequire: typeof win.require !== 'undefined',
          hasProcess: typeof win.process !== 'undefined',
          hasModule: typeof win.module !== 'undefined',
          hasHomeos: typeof win.homeos === 'object' && win.homeos !== null,
          homeosKeys: Object.keys((win.homeos ?? {}) as Record<string, unknown>).sort()
        }
      })

      expect(posture.hasRequire).toBe(false)
      expect(posture.hasProcess).toBe(false)
      expect(posture.hasModule).toBe(false)
      expect(posture.hasHomeos).toBe(true)
      expect(posture.homeosKeys).toEqual([
        'applyIpConfig',
        'blankScreen',
        'cancelRemotePairing',
        'checkForUpdates',
        'checkServicesHealth',
        'clearViewSession',
        'connectWifi',
        'createRemoteApiToken',
        'deleteWallpaperImage',
        'destroyView',
        'detectWeatherLocation',
        'disconnectWifi',
        'downloadUpdate',
        'exportConfigBundle',
        'exportDiagnostics',
        'forceReload',
        'getAppInfo',
        'getDiagnosticsReport',
        'getDisplayPowerState',
        'getFullscreen',
        'getHardwareState',
        'getLockState',
        'getMqttState',
        'getRemoteAccessState',
        'getSystemStats',
        'getUpdaterState',
        'getViewPoolStatus',
        'getViewState',
        'getWallpaperState',
        'getWeatherState',
        'getWindowMaximized',
        'hideViews',
        'importConfigBundle',
        'importServicesFile',
        'importWallpaperImage',
        'installUpdate',
        'listNetworkInterfaces',
        'listTrustedHosts',
        'loadServices',
        'loadSettings',
        'lockAdmin',
        'lockNow',
        'minimizeWindow',
        'navigateView',
        'onDisplayPowerStateChanged',
        'onFullscreenChanged',
        'onLockStateChanged',
        'onMqttStateChanged',
        'onRemoteAccessStateChanged',
        'onRemoteDataChanged',
        'onRemoteNavigate',
        'onRemoteToast',
        'onUpdaterStateChanged',
        'onViewInputBlur',
        'onViewInputFocus',
        'onViewStateChanged',
        'onWallpaperStateChanged',
        'onWeatherStateChanged',
        'onWindowMaximizedChanged',
        'powerAction',
        'publishMqttNow',
        'quit',
        'refreshOnlineWallpaper',
        'refreshWeather',
        'relaunch',
        'reload',
        'reportUserActivity',
        'resetServices',
        'resetSettings',
        'revokeAllRemoteSessions',
        'revokeRemoteApiToken',
        'revokeRemoteSession',
        'revokeTlsHost',
        'saveServices',
        'scanWifi',
        'searchWeatherLocations',
        'sendKeyToView',
        'setBrightness',
        'setMuted',
        'setViewBounds',
        'setViewOverlayHidden',
        'setViewZoom',
        'setVolume',
        'showView',
        'startRemotePairing',
        'startScreensaver',
        'toggleFullscreen',
        'toggleMaximizeWindow',
        'trustTlsHost',
        'unlock',
        'updateDisplayPowerConfig',
        'updateLockSettings',
        'updateMqttConfig',
        'updateRemoteAccessConfig',
        'updateSettings',
        'updateWallpaperSlot',
        'updateWeatherConfig',
        'validateServicesYaml',
        'verifyLockPassword',
        'wakeDisplay'
      ])
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('persists theme and reduced motion settings across real app restart', async () => {
    const userDataDir = createTempUserDataDir()

    const app1 = await launchHomeOs(userDataDir)
    try {
      const page1 = await app1.firstWindow()
      await page1.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      const dialog = page1.getByRole('dialog')
      await expect(dialog).toBeVisible()

      await dialog.getByRole('tab', { name: 'Appearance' }).click()
      await dialog.getByLabel('Reduced Motion').click()
      await dialog.getByRole('button', { name: 'Light' }).click()

      await expect(page1.getByTestId('homeos-shell')).toHaveAttribute('data-reduced-motion', 'true')
      await expect(page1.getByTestId('homeos-shell')).toHaveAttribute('data-theme', 'light')
    } finally {
      await app1.close()
    }

    const settingsPath = path.join(userDataDir, 'config', 'app-settings.json')
    const diskSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'))
    expect(diskSettings.reducedMotion).toBe(true)
    expect(diskSettings.theme).toBe('light')

    const app2 = await launchHomeOs(userDataDir)
    try {
      const page2 = await app2.firstWindow()
      await expect(page2.getByTestId('homeos-shell')).toHaveAttribute('data-reduced-motion', 'true')
      await expect(page2.getByTestId('homeos-shell')).toHaveAttribute('data-theme', 'light')
    } finally {
      await app2.close()
      removeDirSafe(userDataDir)
    }
  })

  test('displays restart-required banner and creates rotating config backup', async () => {
    const userDataDir = createTempUserDataDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await page.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      await page.getByRole('tab', { name: 'Advanced' }).click()
      await page.getByLabel('Hardware Acceleration').click()

      await expect(page.getByTestId('restart-banner')).toBeVisible()
      await expect(page.getByTestId('restart-banner')).toContainText('Hardware Acceleration')

      const backupDir = path.join(userDataDir, 'config', 'backups')
      expect(fs.existsSync(backupDir)).toBe(true)
      const backups = fs.readdirSync(backupDir).filter((f) => f.endsWith('.bak'))
      expect(backups.length).toBeGreaterThanOrEqual(1)
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('recovers cleanly from corrupt config file on boot', async () => {
    const userDataDir = createTempUserDataDir()
    const configDir = path.join(userDataDir, 'config')
    fs.mkdirSync(configDir, { recursive: true })
    fs.writeFileSync(path.join(configDir, 'app-settings.json'), '{bad json', 'utf8')

    const app = await launchHomeOs(userDataDir)
    try {
      const page = await app.firstWindow()
      await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
      await expect(page.getByText('Configuration recovered')).toBeVisible()

      const files = fs.readdirSync(configDir)
      expect(files.some((f) => f.includes('.corrupt.'))).toBe(true)
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('keeps dialog buttons and close icon clickable with virtual keyboard open', async () => {
    const userDataDir = createTempUserDataDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await expect(page.getByTestId('homeos-shell')).toHaveAttribute('data-theme', 'dark')

      await page.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      const closeBtn = page.getByRole('button', { name: 'Close settings' })
      await expect(closeBtn).toBeVisible()

      // Switch to Security and focus password input to open virtual keyboard and shift dialog to top-3
      await page.getByRole('tab', { name: 'Security' }).click()
      await page.locator('#lock-new-password').click()
      await expect(page.getByTestId('virtual-keyboard')).toBeVisible()

      // Perform a realistic 100ms mouse hold on the Appearance tab button
      const appearanceTab = page.getByRole('tab', { name: 'Appearance' })
      await appearanceTab.scrollIntoViewIfNeeded()
      const appearanceBox = await appearanceTab.boundingBox()
      expect(appearanceBox).not.toBeNull()
      await page.mouse.move(
        appearanceBox!.x + appearanceBox!.width / 2,
        appearanceBox!.y + appearanceBox!.height / 2
      )
      await page.mouse.down()
      await page.waitForTimeout(100)
      await page.mouse.up()

      const lightBtn = page.getByRole('button', { name: 'Light' })
      await expect(lightBtn).toBeVisible()
      await lightBtn.click()

      await expect(page.getByTestId('homeos-shell')).toHaveAttribute('data-theme', 'light')

      // Click the close button directly at its center (over the X icon)
      const closeBox = await closeBtn.boundingBox()
      expect(closeBox).not.toBeNull()
      await page.mouse.click(closeBox!.x + closeBox!.width / 2, closeBox!.y + closeBox!.height / 2)

      await expect(closeBtn).toBeHidden()
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('persists display power pipeline settings and previews/wakes ambient screensaver', async () => {
    const userDataDir = createTempUserDataDir()
    const app1 = await launchHomeOs(userDataDir)
    try {
      const page = await app1.firstWindow()
      await page.getByTestId('sidebar').getByRole('button', { name: 'Settings' }).click()
      await page.getByRole('tab', { name: 'Device' }).click()

      await expect(page.getByRole('heading', { name: 'Idle Power Pipeline' })).toBeVisible()
      await page.getByLabel('Enable Idle Power Pipeline').click()
      await page.getByLabel('Enable Night Schedule').click()
      await page.getByRole('button', { name: 'Minimal' }).click()

      await page.getByTestId('preview-screensaver-btn').click()
      const overlay = page.getByTestId('ambient-screensaver-overlay')
      await expect(overlay).toBeVisible()
      await expect(overlay).toHaveAttribute('data-stage', 'screensaver')
      await expect(overlay).toHaveAttribute('data-mode', 'minimal')

      await overlay.click()
      await expect(overlay).toBeHidden()
    } finally {
      await app1.close()
    }

    const dpPath = path.join(userDataDir, 'config', 'display-power.json')
    expect(fs.existsSync(dpPath)).toBe(true)
    const diskDp = JSON.parse(fs.readFileSync(dpPath, 'utf8'))
    expect(diskDp.enabled).toBe(true)
    expect(diskDp.nightScheduleEnabled).toBe(true)
    expect(diskDp.screensaverMode).toBe('minimal')

    removeDirSafe(userDataDir)
  })
})
