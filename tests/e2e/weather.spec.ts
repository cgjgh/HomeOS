import * as fs from 'node:fs'
import * as http from 'node:http'
import * as os from 'node:os'
import * as path from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'

const MAIN_ENTRY = path.resolve(__dirname, '../../out/main/index.js')

async function launchHomeOs(
  userDataDir: string,
  weatherApiBase: string
): Promise<ElectronApplication> {
  return electron.launch({
    args: [MAIN_ENTRY],
    env: {
      ...process.env,
      HOMEOS_USER_DATA_DIR: userDataDir,
      HOMEOS_TEST_MODE: '1',
      HOMEOS_WEATHER_API_BASE: weatherApiBase
    }
  })
}

function createTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

function removeDirSafe(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

test.describe('Weather Integration (Open-Meteo, TopBar, LockScreen & Persistence)', () => {
  test('searches city, fetches forecast, switches to Imperial, shows on lock screen, and persists across restart', async () => {
    const userDataDir = createTempDir('homeos-weather-e2e-')

    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (url.pathname === '/v1/search') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            results: [
              {
                name: 'Denver',
                admin1: 'Colorado',
                country: 'United States',
                country_code: 'US',
                latitude: 39.7392,
                longitude: -104.9903,
                timezone: 'America/Denver'
              }
            ]
          })
        )
        return
      }
      if (url.pathname === '/v1/forecast') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            timezone: 'America/Denver',
            current: {
              time: '2026-12-24T10:00',
              temperature_2m: 10,
              relative_humidity_2m: 40,
              apparent_temperature: 8,
              is_day: 1,
              precipitation: 0,
              weather_code: 0,
              surface_pressure: 1016,
              wind_speed_10m: 15,
              wind_direction_10m: 225
            },
            hourly: {
              time: Array.from({ length: 12 }, (_, idx) =>
                `2026-12-24T${String(10 + idx).padStart(2, '0')}:00`
              ),
              temperature_2m: Array.from({ length: 12 }, (_, idx) => 10 + (idx < 4 ? idx : 4)),
              precipitation_probability: Array.from({ length: 12 }, () => 5),
              weather_code: Array.from({ length: 12 }, () => 0),
              is_day: Array.from({ length: 12 }, (_, idx) => (idx < 7 ? 1 : 0)),
              uv_index: Array.from({ length: 12 }, () => 3)
            },
            daily: {
              time: Array.from({ length: 6 }, (_, idx) => `2026-12-${String(24 + idx).padStart(2, '0')}`),
              weather_code: [0, 1, 2, 61, 0, 1],
              temperature_2m_max: [12, 13, 11, 8, 10, 12],
              temperature_2m_min: [1, 2, 0, -1, 0, 1],
              sunrise: Array.from({ length: 6 }, (_, idx) => `2026-12-${String(24 + idx).padStart(2, '0')}T07:18`),
              sunset: Array.from({ length: 6 }, (_, idx) => `2026-12-${String(24 + idx).padStart(2, '0')}T16:40`),
              uv_index_max: [4, 4, 3, 2, 3, 4],
              precipitation_probability_max: [5, 10, 20, 75, 10, 5]
            }
          })
        )
        return
      }
      if (url.pathname === '/ip-geo') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            city: 'Boulder',
            region: 'Colorado',
            country: 'United States',
            country_code: 'US',
            latitude: '40.015',
            longitude: '-105.2705',
            timezone: 'America/Denver'
          })
        )
        return
      }
      res.writeHead(404)
      res.end()
    })

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const addr = server.address() as { port: number }
    const weatherApiBase = `http://127.0.0.1:${addr.port}`

    try {
      const app1 = await launchHomeOs(userDataDir, weatherApiBase)
      try {
        const page1 = await app1.firstWindow()
        const consoleErrors: string[] = []
        const pageErrors: string[] = []
        page1.on('pageerror', (err) => pageErrors.push(err.message))
        page1.on('console', (msg) => {
          if (msg.type() === 'error') consoleErrors.push(msg.text())
        })

        await expect(page1.getByTestId('weather-widget')).toHaveAttribute(
          'data-weather-state',
          'unconfigured'
        )

        await page1.getByRole('button', { name: 'Set Up Weather' }).click()
        const dialog = page1.getByTestId('weather-dialog')
        await expect(dialog).toBeVisible()

        await dialog.getByLabel('Search city or location').fill('Denver')
        await dialog.getByRole('button', { name: 'Search' }).click()

        const results = dialog.getByTestId('weather-search-results')
        await results.getByRole('button', { name: /Denver, Colorado, US/i }).click()

        await expect(dialog.getByTestId('weather-dialog-temp')).toHaveText('10°C')
        await expect(page1.getByTestId('topbar-weather-chip')).toContainText('10°C')
        await expect(page1.getByTestId('weather-widget')).toHaveAttribute('data-weather-state', 'ready')

        await dialog.getByRole('tab', { name: 'Settings' }).click()
        await dialog.getByRole('button', { name: /Imperial/i }).click()
        await expect(page1.getByTestId('topbar-weather-chip')).toContainText('50°F')
        await expect(page1.getByTestId('weather-widget-temp')).toHaveText('50°F')

        await dialog.getByRole('button', { name: 'Close weather' }).click()

        await page1.evaluate(async () => {
          await window.homeos!.updateLockSettings({ isEnabled: true, newPassword: '1234' })
          await window.homeos!.lockNow()
        })

        const lockWeather = page1.getByTestId('lock-screen-weather')
        await expect(lockWeather).toBeVisible()
        await expect(lockWeather).toContainText('50°F')
        await expect(lockWeather).toContainText('Denver, Colorado, US')

        expect(pageErrors).toEqual([])
        expect(consoleErrors).toEqual([])
      } finally {
        await app1.close()
      }

      // Verify config + cached snapshot persist across restart
      const app2 = await launchHomeOs(userDataDir, weatherApiBase)
      try {
        const page2 = await app2.firstWindow()
        await expect(page2.getByTestId('weather-widget')).toHaveAttribute('data-weather-state', 'ready')
        await expect(page2.getByTestId('weather-widget-temp')).toHaveText('50°F')
        await expect(page2.getByTestId('topbar-weather-chip')).toContainText('50°F')
      } finally {
        await app2.close()
      }
    } finally {
      server.close()
      removeDirSafe(userDataDir)
    }
  })
})
