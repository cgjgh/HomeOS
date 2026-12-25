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

function createTempUserDataDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-e2e-p2-'))
}

function removeDirSafe(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

test.describe('Services Catalog, Search & Health Checks', () => {
  test('renders starter catalog, sidebar pins, and filters live via search', async () => {
    const userDataDir = createTempUserDataDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await expect(page.getByTestId('service-card')).toHaveCount(6)

      const pinned = page.getByTestId('pinned-services-section')
      await expect(pinned.getByRole('button', { name: 'Home Assistant' })).toBeVisible()
      await expect(pinned.getByRole('button', { name: 'Node-RED' })).toBeVisible()
      await expect(pinned.getByRole('button', { name: 'Plex' })).toBeVisible()

      const search = page.getByRole('searchbox', { name: 'Search services' })
      await search.fill('Node-RED')
      await expect(page.getByTestId('service-card')).toHaveCount(1)

      await page.getByRole('button', { name: 'Clear search' }).click()
      await expect(page.getByTestId('service-card')).toHaveCount(6)
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('persists pin toggle across real app restart', async () => {
    const userDataDir = createTempUserDataDir()

    const app1 = await launchHomeOs(userDataDir)
    try {
      const page1 = await app1.firstWindow()
      await expect(page1.getByTestId('service-card')).toHaveCount(6)

      await page1.getByRole('button', { name: 'Pin Grafana' }).click()
      const pinned1 = page1.getByTestId('pinned-services-section')
      await expect(pinned1.getByRole('button', { name: 'Grafana' })).toBeVisible()
    } finally {
      await app1.close()
    }

    const yamlOnDisk = fs.readFileSync(path.join(userDataDir, 'config', 'services.yaml'), 'utf8')
    expect(yamlOnDisk).toContain('Grafana')

    const app2 = await launchHomeOs(userDataDir)
    try {
      const page2 = await app2.firstWindow()
      const pinned2 = page2.getByTestId('pinned-services-section')
      await expect(pinned2.getByRole('button', { name: 'Grafana' })).toBeVisible()
    } finally {
      await app2.close()
      removeDirSafe(userDataDir)
    }
  })

  test('adds group and service via Visual Editor and persists across restart', async () => {
    const userDataDir = createTempUserDataDir()

    const app1 = await launchHomeOs(userDataDir)
    try {
      const page1 = await app1.firstWindow()
      await expect(page1.getByTestId('service-card')).toHaveCount(6)

      await page1.getByTestId('sidebar').getByRole('button', { name: 'Manage Services' }).click()
      const dialog = page1.getByTestId('service-manager-dialog')
      await expect(dialog).toBeVisible()

      await dialog.getByRole('button', { name: 'Add Group' }).click()
      await dialog.getByLabel('Group Name').fill('PLC Lab')

      await dialog.getByRole('button', { name: 'Add Service', exact: true }).click()
      await dialog.getByLabel('Service Name').fill('Weidmüller PLC')
      await dialog.getByLabel('Service URL').fill('https://10.0.60.120/')
      await dialog.getByLabel('Pin to sidebar').click()

      await dialog.getByRole('button', { name: 'Save Changes' }).click()
      await expect(dialog.getByText('Services saved successfully.')).toBeVisible()
      await dialog.getByRole('button', { name: 'Close service manager' }).click()

      await expect(page1.getByTestId('service-card')).toHaveCount(7)
      await expect(
        page1.getByTestId('pinned-services-section').getByRole('button', { name: 'Weidmüller PLC' })
      ).toBeVisible()
    } finally {
      await app1.close()
    }

    const app2 = await launchHomeOs(userDataDir)
    try {
      const page2 = await app2.firstWindow()
      await expect(page2.getByTestId('service-card')).toHaveCount(7)
      await expect(
        page2.getByTestId('pinned-services-section').getByRole('button', { name: 'Weidmüller PLC' })
      ).toBeVisible()
    } finally {
      await app2.close()
      removeDirSafe(userDataDir)
    }
  })

  test('validates broken YAML, saves valid YAML, and creates rotating backup', async () => {
    const userDataDir = createTempUserDataDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await expect(page.getByTestId('service-card')).toHaveCount(6)

      await page.getByTestId('sidebar').getByRole('button', { name: 'Manage Services' }).click()
      const dialog = page.getByTestId('service-manager-dialog')
      await dialog.getByRole('tab', { name: 'YAML Editor' }).click()

      const editor = dialog.getByTestId('yaml-editor')
      await editor.fill('groups: [unterminated')

      await expect(dialog.getByTestId('yaml-validation-banner')).toContainText('YAML syntax error')
      await expect(dialog.getByRole('button', { name: 'Save Changes' })).toBeDisabled()

      const validYaml = [
        'groups:',
        '  - name: IIoT',
        '    icon: mdi:chip',
        '    services:',
        '      - name: EMQX Broker',
        '        url: http://10.0.10.200:18083',
        '        icon: mdi:email-arrow-right-outline',
        '        description: MQTT broker UI',
        '        pinned: true'
      ].join('\n')

      await editor.fill(validYaml)
      await expect(dialog.getByTestId('yaml-validation-banner')).toContainText('Valid YAML')

      await dialog.getByRole('button', { name: 'Save Changes' }).click()
      await expect(dialog.getByText('services.yaml saved successfully.')).toBeVisible()
      await dialog.getByRole('button', { name: 'Close service manager' }).click()

      await expect(page.getByTestId('service-card')).toHaveCount(1)
      await expect(page.getByRole('button', { name: 'Open EMQX Broker' })).toBeVisible()

      const backupDir = path.join(userDataDir, 'config', 'backups')
      const backups = fs.readdirSync(backupDir).filter((f) => f.startsWith('services.yaml.') && f.endsWith('.bak'))
      expect(backups.length).toBeGreaterThanOrEqual(1)
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('recovers cleanly from corrupt services.yaml on boot', async () => {
    const userDataDir = createTempUserDataDir()
    const configDir = path.join(userDataDir, 'config')
    fs.mkdirSync(configDir, { recursive: true })
    fs.writeFileSync(path.join(configDir, 'services.yaml'), 'groups: [bad yaml', 'utf8')

    const app = await launchHomeOs(userDataDir)
    try {
      const page = await app.firstWindow()
      await expect(page.getByText('Services catalog recovered')).toBeVisible()
      await expect(page.getByTestId('service-card')).toHaveCount(6)

      const files = fs.readdirSync(configDir)
      expect(files.some((f) => f.startsWith('services.yaml.corrupt.'))).toBe(true)
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })

  test('probes live local HTTP service and renders online health dot on Dashboard', async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' })
      res.end('ok')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const addr = server.address()
    const port = typeof addr === 'object' && addr ? addr.port : 0

    const userDataDir = createTempUserDataDir()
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
    } finally {
      await app.close()
      await new Promise<void>((resolve) => server.close(() => resolve()))
      removeDirSafe(userDataDir)
    }
  })

  test('keeps YAML Editor Save Changes clickable above virtual keyboard on compact screens', async () => {
    const userDataDir = createTempUserDataDir()
    const app = await launchHomeOs(userDataDir)

    try {
      const page = await app.firstWindow()
      await expect(page.getByTestId('service-card')).toHaveCount(6)

      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.setSize(1024, 728)
      })
      await page.waitForTimeout(200)

      await page.getByTestId('sidebar').getByRole('button', { name: 'Manage Services' }).click()
      const dialog = page.getByTestId('service-manager-dialog')
      await dialog.getByRole('tab', { name: 'YAML Editor' }).click()

      const editor = dialog.getByTestId('yaml-editor')
      const validYaml = [
        'groups:',
        '  - name: IIoT',
        '    icon: mdi:chip',
        '    services:',
        '      - name: EMQX Broker',
        '        url: http://10.0.10.200:18083',
        '        icon: mdi:email-arrow-right-outline',
        '        description: MQTT broker UI',
        '        pinned: true'
      ].join('\n')

      await editor.fill(validYaml)
      await expect(dialog.getByTestId('yaml-validation-banner')).toContainText('Valid YAML')
      const vk = page.getByTestId('virtual-keyboard')
      await expect(vk).toBeVisible()

      const saveBtn = dialog.getByRole('button', { name: 'Save Changes' })
      await expect(saveBtn).toBeEnabled()

      const layoutCheck = await page.evaluate(() => {
        const dlg = document.querySelector('[data-testid="service-manager-dialog"]')
        const save = dlg
          ? Array.from(dlg.querySelectorAll('button')).find((b) => b.textContent?.includes('Save Changes'))
          : null
        if (!dlg || !save) return { ok: false, scrollTop: -1, hitIsSave: false }
        const sr = save.getBoundingClientRect()
        const hit = document.elementFromPoint(sr.left + sr.width / 2, sr.top + sr.height / 2)
        return {
          ok: true,
          scrollTop: dlg.scrollTop,
          hitIsSave: Boolean(hit && (hit === save || save.contains(hit)))
        }
      })

      expect(layoutCheck.ok).toBe(true)
      expect(layoutCheck.scrollTop).toBe(0)
      expect(layoutCheck.hitIsSave).toBe(true)

      const dialogBox = await dialog.boundingBox()
      const saveBox = await saveBtn.boundingBox()
      const vkBox = await vk.boundingBox()
      expect(dialogBox).not.toBeNull()
      expect(saveBox).not.toBeNull()
      expect(vkBox).not.toBeNull()
      if (dialogBox && saveBox && vkBox) {
        expect(saveBox.y).toBeGreaterThanOrEqual(dialogBox.y)
        expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(dialogBox.y + dialogBox.height + 1)
        expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(vkBox.y)
      }

      await saveBtn.click()
      await expect(dialog.getByText('services.yaml saved successfully.')).toBeVisible()
    } finally {
      await app.close()
      removeDirSafe(userDataDir)
    }
  })
})
