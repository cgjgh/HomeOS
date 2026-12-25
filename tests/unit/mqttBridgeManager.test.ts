import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SERVICES_CONFIG } from '@shared/servicesSchemas'
import { isAllowedMqttBrokerUrl, isValidMqttTopicPrefix } from '@shared/mqttSchemas'
import type { KioskControlFacade } from '@main/remote/kioskControlFacade'
import {
  MqttBridgeManager,
  type MqttClientLike,
  type MqttConnectOptions
} from '@main/remote/mqttBridgeManager'

interface FakeMqttClient extends MqttClientLike {
  published: Array<{ topic: string; payload: string; retain?: boolean }>
  subscribed: string[]
  ended: boolean
  emit: (event: string, ...args: unknown[]) => void
}

function createFakeMqttClient(): FakeMqttClient {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>()
  const client: FakeMqttClient = {
    published: [],
    subscribed: [],
    ended: false,
    publish: (topic, payload, options) => {
      client.published.push({ topic, payload, retain: options?.retain })
    },
    subscribe: (topics) => {
      client.subscribed.push(...topics)
    },
    end: () => {
      client.ended = true
    },
    on: (event, listener) => {
      const list = listeners.get(event) ?? []
      list.push(listener as (...args: unknown[]) => void)
      listeners.set(event, list)
    },
    emit: (event, ...args) => {
      for (const fn of listeners.get(event) ?? []) {
        fn(...args)
      }
    }
  }
  return client
}

describe('MqttBridgeManager', () => {
  let tempDir: string
  let fakeClient: FakeMqttClient
  let capturedOptions: MqttConnectOptions | null
  let facade: KioskControlFacade
  let manager: MqttBridgeManager
  let logs: string[]

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-mqtt-'))
    fakeClient = createFakeMqttClient()
    capturedOptions = null
    logs = []

    facade = {
      getDeviceInfo: () => ({ name: 'HomeOS', hostname: 'wall-pi', version: '0.6.0', platform: 'linux', arch: 'arm64' }),
      getSummary: vi.fn(async () => ({
        appInfo: { name: 'HomeOS', version: '0.6.0', platform: 'linux', arch: 'arm64', isElectron: true as const, userDataPath: tempDir, isKiosk: true },
        hostname: 'wall-pi',
        lockState: { isEnabled: false, hasPassword: true, isLocked: false, timeoutMs: 300000, lockOnSuspend: true, protectAdminActions: false, adminSessionTimeoutMs: 300000, adminUnlockedUntil: null, pinPadMode: false, failedAttempts: 0, lockoutUntil: null },
        poolStatus: { maxWarmViews: 4, activeServiceId: 'plex', overlayHidden: false, warmServiceIds: ['plex'] },
        activeViewState: null,
        stats: {
          cpu: { usagePercent: 25, loadAvg1m: 0.4, temperatureC: 52 },
          memory: { totalBytes: 4000, usedBytes: 2000, freeBytes: 2000, usagePercent: 50 },
          storage: null,
          network: { iface: 'wlan0', ip4: '10.0.10.50', ssid: 'Lab', signalPercent: 80, rxBytesPerSec: 0, txBytesPerSec: 0 },
          uptimeSeconds: 1200,
          timestamp: Date.now()
        },
        updaterState: { status: 'idle' as const, currentVersion: '0.6.0', canAutoInstall: false },
        servicesStats: { totalGroups: 3, totalServices: 6, pinnedServices: 3 }
      })),
      openService: vi.fn((serviceId: string) => ({ serviceId })),
      goHome: vi.fn(() => ({ serviceId: null })),
      reloadActiveView: vi.fn(() => ({ reloaded: true, serviceId: 'plex' })),
      clearServiceSession: vi.fn(async () => null),
      sendToast: vi.fn((input) => ({ id: 't1', ...input })),
      getServices: vi.fn(() => ({
        config: DEFAULT_SERVICES_CONFIG,
        rawYaml: 'groups: []',
        filePath: path.join(tempDir, 'services.yaml'),
        recovered: false,
        stats: { totalGroups: 3, totalServices: 6, pinnedServices: 3 }
      })),
      validateServicesYaml: vi.fn(() => ({ valid: true })),
      saveServices: vi.fn(),
      resetServices: vi.fn(),
      checkServicesHealth: vi.fn(async () => ({
        plex: { status: 'online' as const, checkedAt: Date.now() }
      })),
      getHardwareState: vi.fn(async () => ({
        brightness: { supported: true, percent: 75 },
        ambientLight: { supported: true, lux: 120 },
        volume: { supported: true, percent: 40, muted: false },
        blankSupported: true
      })),
      setBrightness: vi.fn(async () => ({
        brightness: { supported: true, percent: 50 },
        ambientLight: { supported: true, lux: 120 },
        volume: { supported: true, percent: 40, muted: false },
        blankSupported: true
      })),
      setVolume: vi.fn(async () => ({
        brightness: { supported: true, percent: 75 },
        ambientLight: { supported: true, lux: 120 },
        volume: { supported: true, percent: 60, muted: false },
        blankSupported: true
      })),
      setMuted: vi.fn(async () => ({
        brightness: { supported: true, percent: 75 },
        ambientLight: { supported: true, lux: 120 },
        volume: { supported: true, percent: 40, muted: true },
        blankSupported: true
      })),
      blankScreen: vi.fn(async () => ({ dryRun: true, message: 'ok' })),
      wakeDisplay: vi.fn(async () => ({ dryRun: true, message: 'woken' })),
      startScreensaver: vi.fn(async () => null),
      getDisplayPowerState: vi.fn(() => null),
      lockNow: vi.fn(() => ({ isEnabled: true, hasPassword: true, isLocked: true, timeoutMs: 300000, lockOnSuspend: true, protectAdminActions: false, adminSessionTimeoutMs: 300000, adminUnlockedUntil: null, pinPadMode: false, failedAttempts: 0, lockoutUntil: null })),
      unlock: vi.fn(),
      listInterfaces: vi.fn(async () => []),
      scanWifi: vi.fn(async () => []),
      connectWifi: vi.fn(async () => undefined),
      disconnectWifi: vi.fn(async () => undefined),
      applyIpConfig: vi.fn(async () => undefined),
      getDiagnosticsReport: vi.fn(),
      getFullLogs: vi.fn(() => ''),
      exportBackupBundle: vi.fn(() => '{}'),
      importBackupBundle: vi.fn(),
      getWallpaperState: vi.fn(),
      uploadWallpaper: vi.fn(),
      deleteWallpaper: vi.fn(),
      updateWallpaperSlot: vi.fn(),
      listTrustedHosts: vi.fn(() => []),
      revokeTrustedHost: vi.fn(() => []),
      powerAction: vi.fn(async (action: string) => ({ action, dryRun: true, message: 'ok' }))
    }

    manager = new MqttBridgeManager({
      userDataDir: tempDir,
      facade,
      hostname: 'wall-pi',
      isTestMode: false,
      clientFactory: (_url, opts) => {
        capturedOptions = opts
        return fakeClient
      },
      onLog: (_level, msg) => logs.push(msg)
    })
    manager.load()
  })

  afterEach(() => {
    manager.dispose()
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })

  it('validates broker URLs, topic prefixes, and never exposes plaintext password', async () => {
    expect(isAllowedMqttBrokerUrl('mqtt://10.0.10.10:1883')).toBe(true)
    expect(isAllowedMqttBrokerUrl('mqtts://broker.local:8883')).toBe(true)
    expect(isAllowedMqttBrokerUrl('http://not-mqtt')).toBe(false)
    expect(isValidMqttTopicPrefix('homeos/wall')).toBe(true)
    expect(isValidMqttTopicPrefix('homeos/#')).toBe(false)
    expect(isValidMqttTopicPrefix('/leading')).toBe(false)

    await expect(manager.updateConfig({ enabled: true, brokerUrl: '' })).rejects.toThrow()

    const state = await manager.updateConfig({
      enabled: true,
      brokerUrl: 'mqtt://10.0.10.10:1883',
      username: 'kiosk',
      password: 'super-secret-password'
    })
    expect(state.hasPassword).toBe(true)
    expect(JSON.stringify(state)).not.toContain('super-secret-password')

    const cleared = await manager.updateConfig({ clearPassword: true })
    expect(cleared.hasPassword).toBe(false)
  })

  it('configures LWT, publishes HA auto-discovery & state, and handles commands with power gated', async () => {
    await manager.updateConfig({
      enabled: true,
      brokerUrl: 'mqtt://10.0.10.10:1883',
      discoveryEnabled: true,
      allowPowerCommands: false
    })

    expect(capturedOptions?.will).toEqual({
      topic: 'homeos/availability',
      payload: 'offline',
      qos: 1,
      retain: true
    })

    fakeClient.emit('connect')
    await new Promise((r) => setTimeout(r, 20))

    expect(fakeClient.subscribed).toContain('homeos/cmd/#')
    expect(fakeClient.subscribed).toContain('homeassistant/status')
    expect(
      fakeClient.published.some((p) => p.topic === 'homeos/availability' && p.payload === 'online' && p.retain)
    ).toBe(true)
    expect(
      fakeClient.published.some((p) => p.topic === 'homeassistant/select/wall-pi/service/config' && p.payload.includes('Plex'))
    ).toBe(true)
    expect(
      fakeClient.published.some((p) => p.topic === 'homeassistant/sensor/wall-pi/ambient_lux/config')
    ).toBe(true)
    expect(
      fakeClient.published.some((p) => p.topic === 'homeassistant/sensor/wall-pi/display_stage/config')
    ).toBe(true)
    expect(
      fakeClient.published.some((p) => p.topic === 'homeassistant/button/wall-pi/wake_screen/config')
    ).toBe(true)
    expect(
      fakeClient.published.some((p) => p.topic === 'homeassistant/button/wall-pi/screensaver/config')
    ).toBe(true)
    expect(
      fakeClient.published.some((p) => p.topic === 'homeassistant/button/wall-pi/reboot/config' && p.payload === '')
    ).toBe(true)

    const stateMsg = fakeClient.published.find((p) => p.topic === 'homeos/state')
    expect(stateMsg).toBeDefined()
    const parsedState = JSON.parse(stateMsg!.payload)
    expect(parsedState.active_service_name).toBe('Plex')
    expect(parsedState.ambient_lux).toBe(120)
    expect(parsedState.display_stage).toBe('active')

    // Test commands
    fakeClient.emit('message', 'homeos/cmd/open_service', Buffer.from('Home Assistant'))
    fakeClient.emit('message', 'homeos/cmd/open_service', Buffer.from('Dashboard'))
    fakeClient.emit('message', 'homeos/cmd/reload', Buffer.from('force'))
    fakeClient.emit('message', 'homeos/cmd/brightness', Buffer.from('50'))
    fakeClient.emit('message', 'homeos/cmd/volume', Buffer.from('{"percent":60}'))
    fakeClient.emit('message', 'homeos/cmd/muted', Buffer.from('ON'))
    fakeClient.emit('message', 'homeos/cmd/blank', Buffer.from(''))
    fakeClient.emit('message', 'homeos/cmd/wake', Buffer.from(''))
    fakeClient.emit('message', 'homeos/cmd/screensaver', Buffer.from(''))
    fakeClient.emit('message', 'homeos/cmd/lock', Buffer.from(''))
    fakeClient.emit('message', 'homeos/cmd/notify', Buffer.from('Doorbell ringing'))
    fakeClient.emit('message', 'homeos/cmd/power', Buffer.from('reboot'))
    await new Promise((r) => setTimeout(r, 20))

    expect(facade.openService).toHaveBeenCalledWith('home-assistant')
    expect(facade.goHome).toHaveBeenCalledTimes(1)
    expect(facade.reloadActiveView).toHaveBeenCalledWith(true)
    expect(facade.setBrightness).toHaveBeenCalledWith(50)
    expect(facade.setVolume).toHaveBeenCalledWith(60)
    expect(facade.setMuted).toHaveBeenCalledWith(true)
    expect(facade.blankScreen).toHaveBeenCalledTimes(1)
    expect(facade.wakeDisplay).toHaveBeenCalledTimes(1)
    expect(facade.startScreensaver).toHaveBeenCalledTimes(1)
    expect(facade.lockNow).toHaveBeenCalledTimes(1)
    expect(facade.sendToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Home Assistant', message: 'Doorbell ringing' })
    )
    expect(facade.powerAction).not.toHaveBeenCalled()
    expect(logs.some((l) => l.includes('Blocked cmd/power'))).toBe(true)

    // Enabling allowPowerCommands publishes button discovery and allows reboot
    await manager.updateConfig({ allowPowerCommands: true })
    await new Promise((r) => setTimeout(r, 20))
    expect(
      fakeClient.published.some(
        (p) => p.topic === 'homeassistant/button/wall-pi/reboot/config' && p.payload.includes('reboot')
      )
    ).toBe(true)
    fakeClient.emit('message', 'homeos/cmd/power', Buffer.from('reboot'))
    await new Promise((r) => setTimeout(r, 20))
    expect(facade.powerAction).toHaveBeenCalledWith('reboot')

    // HA birth message re-publishes discovery
    const beforeCount = fakeClient.published.length
    fakeClient.emit('message', 'homeassistant/status', Buffer.from('online'))
    await new Promise((r) => setTimeout(r, 20))
    expect(fakeClient.published.length).toBeGreaterThan(beforeCount)

    // Disconnect publishes offline availability
    manager.dispose()
    expect(
      fakeClient.published.some((p) => p.topic === 'homeos/availability' && p.payload === 'offline')
    ).toBe(true)
    expect(fakeClient.ended).toBe(true)
  })
})
