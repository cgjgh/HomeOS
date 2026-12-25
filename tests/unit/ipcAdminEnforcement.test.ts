import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import type { App, BrowserWindow, IpcMain, IpcMainInvokeEvent } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS } from '@shared/channels'
import {
  AppSettingsSchema,
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type IpcResult
} from '@shared/schemas'
import { ConfigStore } from '@main/config/configStore'
import { registerIpcHandlers } from '@main/ipc/registerHandlers'
import { createLockScreenController } from '@main/security/lockScreenController'

function createFakeIpcMain() {
  const handlers = new Map<
    string,
    (event: IpcMainInvokeEvent, payload: unknown) => Promise<IpcResult<unknown>>
  >()
  const ipcMain = {
    handle(
      channel: string,
      listener: (event: IpcMainInvokeEvent, payload: unknown) => Promise<IpcResult<unknown>>
    ) {
      handlers.set(channel, listener)
    }
  } as unknown as IpcMain

  return {
    ipcMain,
    async invoke<T>(channel: string, payload?: unknown): Promise<IpcResult<T>> {
      const fn = handlers.get(channel)
      if (!fn) throw new Error(`No handler registered for ${channel}`)
      return (await fn({} as IpcMainInvokeEvent, payload)) as IpcResult<T>
    }
  }
}

describe('IPC admin & lock enforcement', () => {
  let tempDir: string
  let fakeNow: number
  let controller: ReturnType<typeof createLockScreenController>
  let fakeIpc: ReturnType<typeof createFakeIpcMain>
  let currentSettings: AppSettings

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-ipc-auth-test-'))
    fakeNow = 1_700_000_000_000
    currentSettings = { ...DEFAULT_APP_SETTINGS }

    const settingsStore = new ConfigStore<AppSettings>({
      filePath: path.join(tempDir, 'config', 'app-settings.json'),
      format: 'json',
      schema: AppSettingsSchema,
      defaults: DEFAULT_APP_SETTINGS,
      maxBackups: 3
    })
    settingsStore.load()

    controller = createLockScreenController(tempDir, {
      now: () => fakeNow,
      useSystemIdleTime: false
    })
    controller.load()

    fakeIpc = createFakeIpcMain()
    const mockApp = {
      getName: () => 'HomeOS',
      getVersion: () => '0.4.1',
      getPath: () => tempDir,
      isPackaged: false,
      relaunch: vi.fn(),
      exit: vi.fn(),
      quit: vi.fn()
    } as unknown as App

    const mockServicesStore = {
      load: vi.fn(() => ({
        data: { groups: [] },
        recovered: false
      })),
      save: vi.fn((config) => config),
      reset: vi.fn(() => ({ groups: [] })),
      getFilePath: () => path.join(tempDir, 'config', 'services.yaml')
    }

    const mockTlsTrustStore = {
      list: vi.fn(() => []),
      trust: vi.fn(() => []),
      revoke: vi.fn(() => []),
      replaceAll: vi.fn(() => [])
    }

    const mockSystemAdapter = {
      getStats: vi.fn(async () => ({
        cpu: { usagePercent: 10, temperatureC: 45, loadAvg1m: 0.2 },
        memory: { totalBytes: 1000, usedBytes: 400, freeBytes: 600, usagePercent: 40 },
        storage: { mount: '/', totalBytes: 1000, usedBytes: 500, freeBytes: 500, usagePercent: 50 },
        network: null,
        uptimeSeconds: 100
      })),
      powerAction: vi.fn(async (action: string) => ({
        action,
        dryRun: true,
        message: `dry-run ${action}`
      })),
      getHardwareState: vi.fn(async () => ({
        brightness: { supported: true, percent: 80 },
        ambientLight: { supported: false, lux: null },
        volume: { supported: true, percent: 50, muted: false },
        blankSupported: true
      })),
      setBrightness: vi.fn(async () => ({
        brightness: { supported: true, percent: 80 },
        ambientLight: { supported: false, lux: null },
        volume: { supported: true, percent: 50, muted: false },
        blankSupported: true
      })),
      blankScreen: vi.fn(async () => ({ dryRun: true, message: 'ok' })),
      wakeScreen: vi.fn(async () => ({ dryRun: true, message: 'ok' })),
      setVolume: vi.fn(async () => ({
        brightness: { supported: true, percent: 80 },
        ambientLight: { supported: false, lux: null },
        volume: { supported: true, percent: 50, muted: false },
        blankSupported: true
      })),
      setMuted: vi.fn(async () => ({
        brightness: { supported: true, percent: 80 },
        ambientLight: { supported: false, lux: null },
        volume: { supported: true, percent: 50, muted: false },
        blankSupported: true
      })),
      listInterfaces: vi.fn(async () => []),
      scanWifi: vi.fn(async () => []),
      connectWifi: vi.fn(async () => undefined),
      disconnectWifi: vi.fn(async () => undefined),
      applyIpConfig: vi.fn(async () => undefined)
    }

    const mockUpdater = {
      setAllowPrerelease: vi.fn(),
      startPeriodicChecks: vi.fn(),
      stopPeriodicChecks: vi.fn(),
      getState: vi.fn(() => ({ status: 'idle', currentVersion: '0.4.1', canAutoInstall: false })),
      checkForUpdates: vi.fn(async () => ({
        status: 'idle',
        currentVersion: '0.4.1',
        canAutoInstall: false
      })),
      downloadUpdate: vi.fn(async () => ({
        status: 'idle',
        currentVersion: '0.4.1',
        canAutoInstall: false
      })),
      installUpdate: vi.fn()
    }

    const mockViewManager = {
      setMaxWarmViews: vi.fn(),
      applyEffects: vi.fn(async () => undefined),
      showView: vi.fn(),
      hideAll: vi.fn(() => ({
        maxWarmViews: 4,
        activeServiceId: null,
        overlayHidden: true,
        warmServiceIds: []
      })),
      setBounds: vi.fn(),
      setOverlayHidden: vi.fn(() => ({
        maxWarmViews: 4,
        activeServiceId: null,
        overlayHidden: true,
        warmServiceIds: []
      })),
      navigate: vi.fn(() => null),
      setZoom: vi.fn(() => null),
      clearSession: vi.fn(() => null),
      destroyView: vi.fn(() => ({
        maxWarmViews: 4,
        activeServiceId: null,
        overlayHidden: false,
        warmServiceIds: []
      })),
      getState: vi.fn(() => null),
      getPoolStatus: vi.fn(() => ({
        maxWarmViews: 4,
        activeServiceId: null,
        overlayHidden: false,
        warmServiceIds: []
      })),
      sendKeyboardKey: vi.fn(() => true)
    }

    const mockWallpaper = {
      getPublicState: vi.fn(() => ({})),
      updateSlot: vi.fn(() => ({})),
      importLocalImage: vi.fn(),
      deleteLocalImage: vi.fn(() => ({})),
      refreshOnline: vi.fn(() => ({})),
      getConfig: vi.fn(() => ({})),
      replaceConfig: vi.fn(),
      exportLocalAssets: vi.fn(() => []),
      importBundledConfig: vi.fn(() => ({ state: {}, importedWallpapers: 0 }))
    }

    const mockWeather = {
      getPublicState: vi.fn(() => ({})),
      updateConfig: vi.fn(() => ({})),
      refresh: vi.fn(async () => ({})),
      searchLocations: vi.fn(async () => []),
      detectLocation: vi.fn(async () => ({})),
      getConfig: vi.fn(() => ({})),
      replaceConfig: vi.fn()
    }

    const mockRemoteAccess = {
      getPublicState: vi.fn(() => ({})),
      updateConfig: vi.fn(async () => ({})),
      startPairing: vi.fn(async () => ({})),
      cancelPairing: vi.fn(() => ({})),
      revokeSession: vi.fn(() => ({})),
      revokeAllSessions: vi.fn(() => ({})),
      createApiToken: vi.fn(() => ({})),
      revokeApiToken: vi.fn(() => ({}))
    }

    const mockMqttBridge = {
      getPublicState: vi.fn(() => ({})),
      updateConfig: vi.fn(async () => ({})),
      publishStateNow: vi.fn(async () => ({})),
      refreshIfConnected: vi.fn()
    }

    const mockDisplayPower = {
      getConfig: vi.fn(() => ({})),
      replaceConfig: vi.fn(() => ({})),
      getPublicState: vi.fn(() => ({ stage: 'active' })),
      updateConfig: vi.fn(async () => ({ stage: 'active' })),
      wake: vi.fn(async () => ({ stage: 'active' })),
      startScreensaver: vi.fn(async () => ({ stage: 'screensaver' })),
      notifyManualBrightnessSet: vi.fn(),
      markExternalBlank: vi.fn()
    }

    registerIpcHandlers({
      app: mockApp,
      ipcMain: fakeIpc.ipcMain,
      settingsStore,
      servicesStore: mockServicesStore as never,
      tlsTrustStore: mockTlsTrustStore as never,
      lockScreenController: controller,
      systemAdapter: mockSystemAdapter as never,
      displayPowerController: mockDisplayPower as never,
      updaterController: mockUpdater as never,
      wallpaperManager: mockWallpaper as never,
      weatherManager: mockWeather as never,
      remoteAccessManager: mockRemoteAccess as never,
      mqttBridgeManager: mockMqttBridge as never,
      viewManager: mockViewManager as never,
      effects: { applyAll: vi.fn(async () => undefined) } as never,
      logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
        getLogFilePath: () => path.join(tempDir, 'homeos.log'),
        readRecentLines: () => [],
        readAllLogs: () => []
      } as never,
      isTestMode: true,
      getMainWindow: () => null as unknown as BrowserWindow,
      getBootSettings: () => DEFAULT_APP_SETTINGS,
      getInitialLoadRecovery: () => ({ recovered: false }),
      getCurrentSettings: () => currentSettings,
      setCurrentSettings: (s) => {
        currentSettings = s
      }
    })
  })

  afterEach(() => {
    controller.dispose()
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })

  it('rejects privileged IPC when admin protection is armed and allows after verification until lockAdmin', async () => {
    controller.updateSettings({
      newPassword: '2468',
      protectAdminActions: true,
      adminSessionTimeoutMs: 60_000
    })
    controller.lockAdmin()

    // Privileged IPCs reject with AUTH_ERROR
    for (const [channel, payload] of [
      [IPC_CHANNELS.SETTINGS_UPDATE, { kioskMode: true }],
      [IPC_CHANNELS.SETTINGS_RESET, undefined],
      [IPC_CHANNELS.SERVICES_SAVE, { config: { groups: [] } }],
      [IPC_CHANNELS.SYSTEM_POWER_ACTION, { action: 'reboot' }],
      [IPC_CHANNELS.TLS_TRUST_HOST, { host: '10.0.0.1', fingerprint: 'sha256/abc' }],
      [IPC_CHANNELS.VIEWS_CLEAR_SESSION, { serviceId: 'plex' }],
      [IPC_CHANNELS.UPDATER_INSTALL, undefined],
      [IPC_CHANNELS.NETWORK_LIST_INTERFACES, undefined],
      [IPC_CHANNELS.DIAGNOSTICS_EXPORT, { filePath: path.join(tempDir, 'diag.txt') }],
      [IPC_CHANNELS.REMOTE_GET_STATE, undefined],
      [IPC_CHANNELS.REMOTE_UPDATE_CONFIG, { enabled: true }],
      [IPC_CHANNELS.REMOTE_START_PAIRING, undefined],
      [IPC_CHANNELS.REMOTE_CREATE_TOKEN, { label: 'HA', scope: 'kiosk' }],
      [IPC_CHANNELS.REMOTE_REVOKE_SESSION, { id: 'sess-1' }],
      [IPC_CHANNELS.REMOTE_REVOKE_TOKEN, { id: 'tok-1' }],
      [IPC_CHANNELS.MQTT_GET_STATE, undefined],
      [IPC_CHANNELS.MQTT_UPDATE_CONFIG, { enabled: true, brokerUrl: 'mqtt://10.0.0.1:1883' }],
      [IPC_CHANNELS.MQTT_PUBLISH_NOW, undefined],
      [IPC_CHANNELS.DISPLAY_POWER_UPDATE_CONFIG, { enabled: true }],
      [IPC_CHANNELS.APP_QUIT, undefined]
    ] as const) {
      const res = await fakeIpc.invoke(channel, payload)
      expect(res.ok, `${channel} should reject when armed`).toBe(false)
      if (!res.ok) expect(res.error.code).toBe('AUTH_ERROR')
    }

    // Operator-safe settings patch still works when unlocked
    const themeRes = await fakeIpc.invoke(IPC_CHANNELS.SETTINGS_UPDATE, { theme: 'light' })
    expect(themeRes.ok).toBe(true)
    const sidebarRes = await fakeIpc.invoke(IPC_CHANNELS.SETTINGS_UPDATE, {
      sidebarCollapsed: true
    })
    expect(sidebarRes.ok).toBe(true)
    const autoBrightnessRes = await fakeIpc.invoke(IPC_CHANNELS.SETTINGS_UPDATE, {
      autoBrightness: true
    })
    expect(autoBrightnessRes.ok).toBe(true)

    // Verify password -> privileged IPC succeeds
    const verifyRes = await fakeIpc.invoke(IPC_CHANNELS.LOCK_VERIFY_PASSWORD, { password: '2468' })
    expect(verifyRes.ok).toBe(true)

    expect((await fakeIpc.invoke(IPC_CHANNELS.SETTINGS_UPDATE, { kioskMode: true })).ok).toBe(true)
    expect((await fakeIpc.invoke(IPC_CHANNELS.SERVICES_SAVE, { config: { groups: [] } })).ok).toBe(
      true
    )
    expect(
      (await fakeIpc.invoke(IPC_CHANNELS.SYSTEM_POWER_ACTION, { action: 'reboot' })).ok
    ).toBe(true)

    // Lock admin -> privileged IPC fails again
    await fakeIpc.invoke(IPC_CHANNELS.LOCK_LOCK_ADMIN)
    const afterLockRes = await fakeIpc.invoke(IPC_CHANNELS.SETTINGS_UPDATE, { kioskMode: false })
    expect(afterLockRes.ok).toBe(false)
    if (!afterLockRes.ok) expect(afterLockRes.error.code).toBe('AUTH_ERROR')
  })

  it('rejects operator mutations and reads when screen is locked', async () => {
    controller.updateSettings({ newPassword: '9999', isEnabled: true })
    controller.lockNow()

    for (const [channel, payload] of [
      [IPC_CHANNELS.SETTINGS_UPDATE, { theme: 'light' }],
      [IPC_CHANNELS.SETTINGS_UPDATE, { autoBrightness: false }],
      [IPC_CHANNELS.SYSTEM_GET_STATS, undefined],
      [IPC_CHANNELS.HARDWARE_SET_BRIGHTNESS, { percent: 50 }],
      [IPC_CHANNELS.DISPLAY_POWER_START_SCREENSAVER, undefined],
      [IPC_CHANNELS.VIEWS_NAVIGATE_ACTION, { serviceId: 'plex', action: 'reload' }]
    ] as const) {
      const res = await fakeIpc.invoke(channel, payload)
      expect(res.ok, `${channel} should reject when locked`).toBe(false)
      if (!res.ok) expect(res.error.code).toBe('AUTH_ERROR')
    }

    // Bootstrap / lock state / display wake remains accessible when locked
    expect((await fakeIpc.invoke(IPC_CHANNELS.LOCK_GET_STATE)).ok).toBe(true)
    expect((await fakeIpc.invoke(IPC_CHANNELS.DISPLAY_POWER_GET_STATE)).ok).toBe(true)
    expect((await fakeIpc.invoke(IPC_CHANNELS.DISPLAY_POWER_WAKE)).ok).toBe(true)
    expect((await fakeIpc.invoke(IPC_CHANNELS.APP_GET_INFO)).ok).toBe(true)
  })
})
