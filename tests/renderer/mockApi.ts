import { vi } from 'vitest'
import yaml from 'js-yaml'
import type { HomeOsApi } from '@shared/api'
import { DEFAULT_APP_SETTINGS, type AppInfo, type AppSettings } from '@shared/schemas'
import {
  computeServicesStats,
  DEFAULT_SERVICES_CONFIG,
  ServicesConfigSchema,
  type ServicesConfig,
  type ServicesValidationResult
} from '@shared/servicesSchemas'
import type {
  LockScreenPublicState,
  UpdateLockSettingsInput
} from '@shared/lockSchemas'
import type {
  HardwareControlsState,
  NetworkInterfaceInfo,
  SystemStats,
  WifiNetworkInfo
} from '@shared/systemSchemas'
import type { UpdaterState } from '@shared/updaterSchemas'
import {
  buildWallpaperMediaUrl,
  DEFAULT_WALLPAPER_CONFIG,
  type LocalWallpaperView,
  type WallpaperPublicState,
  type WallpaperTarget
} from '@shared/wallpaperSchemas'
import {
  DEFAULT_WEATHER_CONFIG,
  type WeatherLocation,
  type WeatherPublicState,
  type WeatherSnapshot
} from '@shared/weatherSchemas'
import type { RemoteAccessPublicState } from '@shared/remoteSchemas'
import type { MqttPublicState } from '@shared/mqttSchemas'
import {
  DEFAULT_DISPLAY_POWER_CONFIG,
  type DisplayPowerPublicState
} from '@shared/displayPowerSchemas'
import {
  normalizeHostKey,
  type TrustedHostEntry,
  type ViewPoolStatus,
  type ViewState
} from '@shared/viewsSchemas'

export const MOCK_APP_INFO: AppInfo = {
  name: 'homeos',
  version: '0.1.0',
  platform: 'win32',
  arch: 'x64',
  isElectron: true,
  userDataPath: 'C:\\mock\\homeos',
  isKiosk: false
}

function dumpYaml(config: ServicesConfig): string {
  return yaml.dump(config, { indent: 2, lineWidth: -1, noRefs: true, sortKeys: false })
}

function validateYamlMock(rawYaml: string): ServicesValidationResult {
  if (!rawYaml.trim()) {
    return { valid: false, error: 'YAML content cannot be empty.', issues: [{ path: '', message: 'YAML content cannot be empty.' }] }
  }
  try {
    const parsed = yaml.load(rawYaml)
    const res = ServicesConfigSchema.safeParse(parsed)
    if (!res.success) {
      const issues = res.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
      return { valid: false, error: issues[0]?.message ?? 'Invalid', issues }
    }
    return { valid: true, data: res.data, stats: computeServicesStats(res.data) }
  } catch (err) {
    if (err instanceof yaml.YAMLException) {
      return {
        valid: false,
        error: `YAML syntax error: ${err.reason || err.message}`,
        line: err.mark ? err.mark.line + 1 : undefined,
        column: err.mark ? err.mark.column + 1 : undefined
      }
    }
    return { valid: false, error: String(err) }
  }
}

export const MOCK_SYSTEM_STATS: SystemStats = {
  cpu: { usagePercent: 24, loadAvg1m: 0.42, temperatureC: 51.5 },
  memory: {
    totalBytes: 8 * 1024 ** 3,
    usedBytes: 3 * 1024 ** 3,
    freeBytes: 5 * 1024 ** 3,
    usagePercent: 38
  },
  storage: {
    mount: '/',
    sizeBytes: 64 * 1024 ** 3,
    usedBytes: 20 * 1024 ** 3,
    freeBytes: 44 * 1024 ** 3,
    usagePercent: 31
  },
  network: {
    iface: 'wlan0',
    ip4: '10.0.10.50',
    ssid: 'ShopWiFi',
    signalPercent: 82,
    rxBytesPerSec: 12000,
    txBytesPerSec: 4000
  },
  uptimeSeconds: 90060,
  timestamp: Date.now()
}

export const MOCK_INTERFACES: NetworkInterfaceInfo[] = [
  {
    name: 'wlan0',
    type: 'wifi',
    mac: 'aa:bb:cc:dd:ee:01',
    status: 'connected',
    isDefault: true,
    connectedSsid: 'ShopWiFi',
    signalPercent: 82,
    ipConfig: {
      mode: 'dhcp',
      ipAddress: '10.0.10.50',
      subnetMask: '255.255.255.0',
      gateway: '10.0.10.1',
      dns: '1.1.1.1'
    }
  }
]

export const MOCK_WIFI_NETWORKS: WifiNetworkInfo[] = [
  { ssid: 'ShopWiFi', bssid: '11:22:33:44:55:66', security: 'WPA2', channel: 6, signalPercent: 82 },
  { ssid: 'LabNet', bssid: '77:88:99:aa:bb:cc', security: 'WPA2', channel: 36, signalPercent: 64 }
]

export function createMockHomeOsApi(
  initialSettings: Partial<AppSettings> = {},
  initialServices: ServicesConfig = DEFAULT_SERVICES_CONFIG,
  initialTrustedHosts: TrustedHostEntry[] = [],
  initialHardwareState: Partial<HardwareControlsState> = {}
) {
  const bootSettings: AppSettings = { ...DEFAULT_APP_SETTINGS, ...initialSettings }
  let current: AppSettings = { ...bootSettings }
  let currentServices: ServicesConfig = structuredClone(initialServices)
  let trustedHosts: TrustedHostEntry[] = structuredClone(initialTrustedHosts)
  let fullscreen = false
  let maximized = false
  let mockPassword: string | null = null
  const updaterState: UpdaterState = {
    status: 'unsupported',
    currentVersion: '0.1.0',
    canAutoInstall: false,
    releaseUrl: 'https://github.com/cgjgh/HomeOS/releases/latest'
  }
  let hardwareState: HardwareControlsState = {
    brightness: { supported: true, percent: 75 },
    ambientLight: { supported: false, lux: null },
    volume: { supported: true, percent: 60, muted: false },
    blankSupported: true,
    ...initialHardwareState
  }
  let lockState: LockScreenPublicState = {
    isEnabled: false,
    hasPassword: false,
    isLocked: false,
    timeoutMs: 300_000,
    lockOnSuspend: true,
    protectAdminActions: false,
    adminSessionTimeoutMs: 300_000,
    adminUnlockedUntil: null,
    pinPadMode: false,
    failedAttempts: 0,
    lockoutUntil: null
  }
  let wallpaperState: WallpaperPublicState = {
    homescreen: {
      ...DEFAULT_WALLPAPER_CONFIG.homescreen,
      resolvedUrl: null,
      refreshing: false
    },
    lockscreen: {
      ...DEFAULT_WALLPAPER_CONFIG.lockscreen,
      resolvedUrl: null,
      refreshing: false
    },
    library: []
  }
  let weatherState: WeatherPublicState = {
    ...structuredClone(DEFAULT_WEATHER_CONFIG),
    refreshing: false
  }
  let remoteState: RemoteAccessPublicState = {
    enabled: false,
    running: false,
    port: 8443,
    boundPort: null,
    bindMode: 'lan',
    urls: [],
    certFingerprint: null,
    lastError: null,
    activePairing: null,
    sessions: [],
    apiTokens: []
  }
  let mqttState: MqttPublicState = {
    enabled: false,
    brokerUrl: '',
    username: '',
    hasPassword: false,
    clientId: '',
    baseTopic: 'homeos',
    discoveryEnabled: true,
    discoveryPrefix: 'homeassistant',
    publishIntervalSec: 30,
    allowPowerCommands: false,
    rejectUnauthorized: true,
    status: 'disabled',
    lastError: null,
    lastConnectedAt: null,
    lastPublishedAt: null,
    deviceId: 'mock-host'
  }
  let displayPowerState: DisplayPowerPublicState = {
    ...DEFAULT_DISPLAY_POWER_CONFIG,
    stage: 'active',
    inNightSchedule: false,
    nightWakeOverride: false,
    softwareDimOpacity: 0,
    restoreBrightnessPercent: null
  }
  const mockWeatherSearchResults: WeatherLocation[] = [
    {
      name: 'Denver',
      region: 'Colorado',
      country: 'United States',
      countryCode: 'US',
      latitude: 39.7392,
      longitude: -104.9903,
      timezone: 'America/Denver'
    },
    {
      name: 'Boulder',
      region: 'Colorado',
      country: 'United States',
      countryCode: 'US',
      latitude: 40.015,
      longitude: -105.2705,
      timezone: 'America/Denver'
    }
  ]
  const createMockSnapshot = (locationName: string, timezone = 'America/Denver'): WeatherSnapshot => ({
    fetchedAt: '2026-12-24T16:00:00.000Z',
    timezone,
    locationName,
    current: {
      temperatureC: 10,
      apparentTemperatureC: 8,
      humidityPercent: 45,
      windSpeedKmh: 16,
      windDirectionDeg: 225,
      pressureHpa: 1015,
      precipitationMm: 0,
      weatherCode: 1,
      isDay: true,
      uvIndex: 3
    },
    hourly: Array.from({ length: 12 }, (_, idx) => ({
      time: `2026-12-24T${String((10 + idx) % 24).padStart(2, '0')}:00`,
      temperatureC: 10 + (idx < 5 ? idx : 8 - idx),
      precipitationProbability: idx * 5,
      weatherCode: idx % 3 === 0 ? 1 : 2,
      isDay: idx < 7
    })),
    daily: Array.from({ length: 6 }, (_, idx) => ({
      date: `2026-12-${String(24 + idx).padStart(2, '0')}`,
      weatherCode: idx === 2 ? 61 : idx === 0 ? 1 : 2,
      tempMaxC: 12 + idx,
      tempMinC: 2 + idx,
      precipitationProbabilityMax: idx === 2 ? 70 : 10,
      sunrise: `2026-12-${String(24 + idx).padStart(2, '0')}T07:18`,
      sunset: `2026-12-${String(24 + idx).padStart(2, '0')}T16:40`,
      uvIndexMax: 4
    }))
  })

  const syncWallpaperResolvedUrls = (): void => {
    const byId = new Map(wallpaperState.library.map((entry) => [entry.id, entry]))
    for (const target of ['homescreen', 'lockscreen'] as const) {
      const slot = wallpaperState[target]
      if (slot.mode === 'local' && slot.localId) {
        slot.resolvedUrl = byId.get(slot.localId)?.url ?? null
      } else if (slot.mode === 'online' && slot.cachedFileName) {
        slot.resolvedUrl = buildWallpaperMediaUrl(slot.cachedFileName, slot.lastUpdatedAt)
      } else {
        slot.resolvedUrl = null
      }
    }
  }

  const viewStates = new Map<string, ViewState>()
  let poolStatus: ViewPoolStatus = {
    maxWarmViews: current.maxWarmViews,
    activeServiceId: null,
    overlayHidden: false,
    warmServiceIds: []
  }

  const api: HomeOsApi = {
    getAppInfo: vi.fn(async () => ({ ok: true as const, data: MOCK_APP_INFO })),
    loadSettings: vi.fn(async () => ({
      ok: true as const,
      data: { settings: { ...current }, recovered: false }
    })),
    updateSettings: vi.fn(async (patch) => {
      current = { ...current, ...patch }
      poolStatus = { ...poolStatus, maxWarmViews: current.maxWarmViews }
      const restartReasons: ('kioskMode' | 'enableGpuAcceleration')[] = []
      if (current.kioskMode !== bootSettings.kioskMode) restartReasons.push('kioskMode')
      if (current.enableGpuAcceleration !== bootSettings.enableGpuAcceleration) {
        restartReasons.push('enableGpuAcceleration')
      }
      return {
        ok: true as const,
        data: {
          settings: { ...current },
          requiresRestart: restartReasons.length > 0,
          restartReasons
        }
      }
    }),
    resetSettings: vi.fn(async () => {
      current = { ...DEFAULT_APP_SETTINGS }
      poolStatus = { ...poolStatus, maxWarmViews: current.maxWarmViews }
      return { ok: true as const, data: { ...current } }
    }),
    loadServices: vi.fn(async () => ({
      ok: true as const,
      data: {
        config: structuredClone(currentServices),
        rawYaml: dumpYaml(currentServices),
        filePath: 'C:\\mock\\homeos\\config\\services.yaml',
        recovered: false,
        stats: computeServicesStats(currentServices)
      }
    })),
    saveServices: vi.fn(async (input) => {
      if ('rawYaml' in input) {
        const validated = validateYamlMock(input.rawYaml)
        if (!validated.valid || !validated.data) {
          return {
            ok: false as const,
            error: { code: 'VALIDATION_ERROR', message: validated.error ?? 'Invalid YAML' }
          }
        }
        currentServices = structuredClone(validated.data)
      } else {
        const parsed = ServicesConfigSchema.safeParse(input.config)
        if (!parsed.success) {
          return {
            ok: false as const,
            error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid config' }
          }
        }
        currentServices = structuredClone(parsed.data)
      }
      return {
        ok: true as const,
        data: {
          config: structuredClone(currentServices),
          rawYaml: dumpYaml(currentServices),
          filePath: 'C:\\mock\\homeos\\config\\services.yaml',
          stats: computeServicesStats(currentServices)
        }
      }
    }),
    validateServicesYaml: vi.fn(async (rawYaml) => ({
      ok: true as const,
      data: validateYamlMock(rawYaml)
    })),
    resetServices: vi.fn(async () => {
      currentServices = structuredClone(DEFAULT_SERVICES_CONFIG)
      return {
        ok: true as const,
        data: {
          config: structuredClone(currentServices),
          rawYaml: dumpYaml(currentServices),
          filePath: 'C:\\mock\\homeos\\config\\services.yaml',
          stats: computeServicesStats(currentServices)
        }
      }
    }),
    importServicesFile: vi.fn(async (filePath) => ({
      ok: true as const,
      data: {
        canceled: false,
        filePath: filePath ?? 'C:\\mock\\import.yaml',
        rawYaml: dumpYaml(DEFAULT_SERVICES_CONFIG),
        validation: {
          valid: true,
          data: structuredClone(DEFAULT_SERVICES_CONFIG),
          stats: computeServicesStats(DEFAULT_SERVICES_CONFIG)
        }
      }
    })),
    checkServicesHealth: vi.fn(async () => ({
      ok: true as const,
      data: Object.fromEntries(
        currentServices.groups.flatMap((g) =>
          g.services.map((s) => [s.id, { status: 'online' as const, latencyMs: 12, statusCode: 200, checkedAt: Date.now() }])
        )
      )
    })),
    showView: vi.fn(async (input) => {
      const existing = viewStates.get(input.serviceId)
      const state: ViewState = existing ?? {
        serviceId: input.serviceId,
        url: input.url,
        title: '',
        loading: false,
        canGoBack: false,
        canGoForward: false,
        error: null,
        certError: null,
        zoomFactor: input.zoomFactor ?? 1,
        crashed: false,
        crashReason: null,
        unresponsive: false,
        blockedNavigationUrl: null
      }
      if (input.zoomFactor !== undefined) {
        state.zoomFactor = input.zoomFactor
      }
      viewStates.set(input.serviceId, state)
      poolStatus = {
        ...poolStatus,
        activeServiceId: input.serviceId,
        warmServiceIds: [
          input.serviceId,
          ...poolStatus.warmServiceIds.filter((id) => id !== input.serviceId)
        ].slice(0, current.maxWarmViews)
      }
      return { ok: true as const, data: { ...state } }
    }),
    hideViews: vi.fn(async () => {
      poolStatus = { ...poolStatus, activeServiceId: null }
      return { ok: true as const, data: { ...poolStatus } }
    }),
    setViewBounds: vi.fn(async () => ({ ok: true as const, data: undefined })),
    setViewOverlayHidden: vi.fn(async (hidden) => {
      poolStatus = { ...poolStatus, overlayHidden: hidden }
      return { ok: true as const, data: { ...poolStatus } }
    }),
    navigateView: vi.fn(async (serviceId, _action) => {
      const existing = viewStates.get(serviceId) ?? null
      if (existing?.crashed) {
        const recovered: ViewState = { ...existing, crashed: false, crashReason: null, unresponsive: false }
        viewStates.set(serviceId, recovered)
        return { ok: true as const, data: { ...recovered } }
      }
      return { ok: true as const, data: existing ? { ...existing } : null }
    }),
    setViewZoom: vi.fn(async (serviceId, zoomFactor) => {
      const existing = viewStates.get(serviceId)
      if (!existing) return { ok: true as const, data: null }
      const next: ViewState = { ...existing, zoomFactor: Number(Math.max(0.5, Math.min(2.0, zoomFactor)).toFixed(2)) }
      viewStates.set(serviceId, next)
      return { ok: true as const, data: { ...next } }
    }),
    clearViewSession: vi.fn(async (serviceId) => {
      const existing = viewStates.get(serviceId) ?? null
      return { ok: true as const, data: existing ? { ...existing, error: null, certError: null } : null }
    }),
    destroyView: vi.fn(async (serviceId) => {
      viewStates.delete(serviceId)
      poolStatus = {
        ...poolStatus,
        warmServiceIds: poolStatus.warmServiceIds.filter((id) => id !== serviceId),
        activeServiceId: poolStatus.activeServiceId === serviceId ? null : poolStatus.activeServiceId
      }
      return { ok: true as const, data: { ...poolStatus } }
    }),
    getViewState: vi.fn(async (serviceId) => {
      const existing = viewStates.get(serviceId) ?? null
      return { ok: true as const, data: existing ? { ...existing } : null }
    }),
    getViewPoolStatus: vi.fn(async () => ({ ok: true as const, data: { ...poolStatus } })),
    onViewStateChanged: vi.fn(() => () => undefined),
    listTrustedHosts: vi.fn(async () => ({ ok: true as const, data: structuredClone(trustedHosts) })),
    trustTlsHost: vi.fn(async (input) => {
      const host = normalizeHostKey(input.host)
      trustedHosts = [
        ...trustedHosts.filter((h) => h.host !== host),
        {
          host,
          fingerprint: input.fingerprint.toLowerCase(),
          addedAt: new Date().toISOString(),
          label: input.label
        }
      ]
      return { ok: true as const, data: structuredClone(trustedHosts) }
    }),
    revokeTlsHost: vi.fn(async (host) => {
      const key = normalizeHostKey(host)
      trustedHosts = trustedHosts.filter((h) => h.host !== key)
      return { ok: true as const, data: structuredClone(trustedHosts) }
    }),
    sendKeyToView: vi.fn(async () => ({ ok: true as const, data: true })),
    onViewInputFocus: vi.fn(() => () => undefined),
    onViewInputBlur: vi.fn(() => () => undefined),
    getLockState: vi.fn(async () => ({ ok: true as const, data: { ...lockState } })),
    updateLockSettings: vi.fn(async (input: UpdateLockSettingsInput) => {
      const needsAuth =
        Boolean(input.newPassword) ||
        input.clearPassword === true ||
        (lockState.isEnabled && input.isEnabled === false) ||
        (lockState.protectAdminActions && input.protectAdminActions === false)
      if (mockPassword && needsAuth) {
        if (input.currentPassword !== mockPassword) {
          return {
            ok: false as const,
            error: { code: 'AUTH_ERROR', message: 'Current password is incorrect.' }
          }
        }
      }
      if (input.clearPassword) {
        mockPassword = null
      } else if (input.newPassword) {
        mockPassword = input.newPassword
      }
      const nextEnabled = input.clearPassword ? false : (input.isEnabled ?? lockState.isEnabled)
      const nextProtectAdmin = input.clearPassword
        ? false
        : (input.protectAdminActions ?? lockState.protectAdminActions)
      if (nextEnabled && !mockPassword) {
        return {
          ok: false as const,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'A password is required to enable the lock screen.'
          }
        }
      }
      if (nextProtectAdmin && !mockPassword) {
        return {
          ok: false as const,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'A password is required to protect admin actions.'
          }
        }
      }
      const nextAdminSessionTimeoutMs =
        input.adminSessionTimeoutMs ?? lockState.adminSessionTimeoutMs
      const nextAdminUnlockedUntil = input.clearPassword || input.newPassword || !nextProtectAdmin
        ? null
        : !lockState.protectAdminActions && nextProtectAdmin
          ? null
          : nextAdminSessionTimeoutMs === 0
            ? null
            : lockState.adminUnlockedUntil !== null && input.adminSessionTimeoutMs !== undefined
              ? Date.now() + nextAdminSessionTimeoutMs
              : lockState.adminUnlockedUntil
      lockState = {
        ...lockState,
        isEnabled: nextEnabled,
        timeoutMs: input.timeoutMs ?? lockState.timeoutMs,
        lockOnSuspend: input.lockOnSuspend ?? lockState.lockOnSuspend,
        protectAdminActions: nextProtectAdmin,
        adminSessionTimeoutMs: nextAdminSessionTimeoutMs,
        adminUnlockedUntil: nextAdminUnlockedUntil,
        pinPadMode: input.pinPadMode ?? lockState.pinPadMode,
        hasPassword: Boolean(mockPassword),
        isLocked: input.clearPassword ? false : lockState.isLocked
      }
      return { ok: true as const, data: { ...lockState } }
    }),
    lockNow: vi.fn(async () => {
      if (!mockPassword) {
        return {
          ok: false as const,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Set a lock screen password before locking.'
          }
        }
      }
      lockState = { ...lockState, isLocked: true, adminUnlockedUntil: null }
      return { ok: true as const, data: { ...lockState } }
    }),
    unlock: vi.fn(async (password: string) => {
      if (password === mockPassword) {
        lockState = { ...lockState, isLocked: false, failedAttempts: 0, lockoutUntil: null }
        return { ok: true as const, data: { unlocked: true, state: { ...lockState } } }
      }
      lockState = { ...lockState, failedAttempts: lockState.failedAttempts + 1 }
      return {
        ok: true as const,
        data: {
          unlocked: false,
          state: { ...lockState },
          error: 'Incorrect password. Please try again.'
        }
      }
    }),
    verifyLockPassword: vi.fn(async (password: string) => {
      if (password === mockPassword) {
        const adminUnlockedUntil =
          lockState.adminSessionTimeoutMs > 0
            ? Date.now() + lockState.adminSessionTimeoutMs
            : null
        lockState = {
          ...lockState,
          failedAttempts: 0,
          lockoutUntil: null,
          adminUnlockedUntil
        }
        return { ok: true as const, data: { unlocked: true, state: { ...lockState } } }
      }
      lockState = { ...lockState, failedAttempts: lockState.failedAttempts + 1 }
      return {
        ok: true as const,
        data: {
          unlocked: false,
          state: { ...lockState },
          error: 'Incorrect password. Please try again.'
        }
      }
    }),
    lockAdmin: vi.fn(async () => {
      lockState = { ...lockState, adminUnlockedUntil: null }
      return { ok: true as const, data: { ...lockState } }
    }),
    reportUserActivity: vi.fn(),
    onLockStateChanged: vi.fn(() => () => undefined),
    getSystemStats: vi.fn(async () => ({ ok: true as const, data: MOCK_SYSTEM_STATS })),
    listNetworkInterfaces: vi.fn(async () => ({ ok: true as const, data: structuredClone(MOCK_INTERFACES) })),
    scanWifi: vi.fn(async () => ({ ok: true as const, data: structuredClone(MOCK_WIFI_NETWORKS) })),
    connectWifi: vi.fn(async () => ({ ok: true as const, data: undefined })),
    disconnectWifi: vi.fn(async () => ({ ok: true as const, data: undefined })),
    applyIpConfig: vi.fn(async () => ({ ok: true as const, data: undefined })),
    powerAction: vi.fn(async (action) => ({
      ok: true as const,
      data: { action, dryRun: true, message: `Simulated ${action} (dry-run test mode).` }
    })),
    getHardwareState: vi.fn(async () => ({ ok: true as const, data: structuredClone(hardwareState) })),
    setBrightness: vi.fn(async (percent: number) => {
      hardwareState = { ...hardwareState, brightness: { ...hardwareState.brightness, percent } }
      return { ok: true as const, data: structuredClone(hardwareState) }
    }),
    blankScreen: vi.fn(async () => ({
      ok: true as const,
      data: { dryRun: true, message: 'Simulated screen blank (dry-run test mode).' }
    })),
    setVolume: vi.fn(async (percent: number) => {
      hardwareState = { ...hardwareState, volume: { ...hardwareState.volume, percent } }
      return { ok: true as const, data: structuredClone(hardwareState) }
    }),
    setMuted: vi.fn(async (muted: boolean) => {
      hardwareState = { ...hardwareState, volume: { ...hardwareState.volume, muted } }
      return { ok: true as const, data: structuredClone(hardwareState) }
    }),
    getDisplayPowerState: vi.fn(async () => ({
      ok: true as const,
      data: structuredClone(displayPowerState)
    })),
    updateDisplayPowerConfig: vi.fn(async (input) => {
      displayPowerState = { ...displayPowerState, ...input }
      return { ok: true as const, data: structuredClone(displayPowerState) }
    }),
    wakeDisplay: vi.fn(async () => {
      displayPowerState = {
        ...displayPowerState,
        stage: 'active',
        softwareDimOpacity: 0,
        nightWakeOverride: displayPowerState.inNightSchedule
      }
      return { ok: true as const, data: structuredClone(displayPowerState) }
    }),
    startScreensaver: vi.fn(async () => {
      displayPowerState = { ...displayPowerState, stage: 'screensaver', softwareDimOpacity: 0 }
      return { ok: true as const, data: structuredClone(displayPowerState) }
    }),
    onDisplayPowerStateChanged: vi.fn(() => () => undefined),
    exportConfigBundle: vi.fn(async (filePath) => ({
      ok: true as const,
      data: { canceled: false, filePath: filePath ?? 'C:\\mock\\homeos-backup.json' }
    })),
    importConfigBundle: vi.fn(async (filePath) => ({
      ok: true as const,
      data: {
        canceled: false,
        filePath: filePath ?? 'C:\\mock\\homeos-backup.json',
        importedServices: 6,
        importedTrustedHosts: 1,
        importedWallpapers: 0
      }
    })),
    getDiagnosticsReport: vi.fn(async () => ({
      ok: true as const,
      data: {
        appInfo: MOCK_APP_INFO,
        electronVersion: '35.1.0',
        chromeVersion: '134.0.0.0',
        nodeVersion: '22.14.0',
        memoryUsageMb: { rss: 120.5, heapUsed: 42.1, heapTotal: 64.0 },
        warmViewCount: poolStatus.warmServiceIds.length,
        logFilePath: 'C:\\mock\\homeos\\logs\\homeos.log',
        recentLogs: ['[2026-12-24T00:00:00.000Z] [INFO] HomeOS v0.1.0 starting (win32/x64)']
      }
    })),
    exportDiagnostics: vi.fn(async (filePath) => ({
      ok: true as const,
      data: { canceled: false, filePath: filePath ?? 'C:\\mock\\homeos-diagnostics.txt' }
    })),
    getUpdaterState: vi.fn(async () => ({ ok: true as const, data: { ...updaterState } })),
    checkForUpdates: vi.fn(async () => ({ ok: true as const, data: { ...updaterState } })),
    downloadUpdate: vi.fn(async () => ({ ok: true as const, data: { ...updaterState } })),
    installUpdate: vi.fn(async () => ({ ok: true as const, data: undefined })),
    onUpdaterStateChanged: vi.fn(() => () => undefined),
    getWallpaperState: vi.fn(async () => ({ ok: true as const, data: structuredClone(wallpaperState) })),
    updateWallpaperSlot: vi.fn(async (input) => {
      const target: WallpaperTarget = input.target
      wallpaperState = {
        ...wallpaperState,
        [target]: {
          ...wallpaperState[target],
          ...(input.mode !== undefined ? { mode: input.mode } : {}),
          ...(input.presetId !== undefined ? { presetId: input.presetId } : {}),
          ...(input.gradient !== undefined
            ? {
                gradient: {
                  ...input.gradient,
                  colors: [...input.gradient.colors]
                }
              }
            : {}),
          ...(input.localId !== undefined ? { localId: input.localId } : {}),
          ...(input.onlineProvider !== undefined ? { onlineProvider: input.onlineProvider } : {}),
          ...(input.customUrl !== undefined ? { customUrl: input.customUrl.trim() } : {}),
          ...(input.refreshInterval !== undefined ? { refreshInterval: input.refreshInterval } : {}),
          ...(input.fit !== undefined ? { fit: input.fit } : {}),
          ...(input.overlayOpacity !== undefined ? { overlayOpacity: input.overlayOpacity } : {}),
          ...(input.blurPx !== undefined ? { blurPx: input.blurPx } : {}),
          ...(input.vignette !== undefined ? { vignette: input.vignette } : {}),
          ...(target === 'lockscreen' && input.sameAsHomescreen !== undefined
            ? { sameAsHomescreen: input.sameAsHomescreen }
            : {})
        }
      }
      syncWallpaperResolvedUrls()
      return { ok: true as const, data: structuredClone(wallpaperState) }
    }),
    importWallpaperImage: vi.fn(async (target?: WallpaperTarget, filePath?: string) => {
      const id = `local-mock-${wallpaperState.library.length + 1}`
      const fileName = `${id}.png`
      const addedAt = new Date().toISOString()
      const entry: LocalWallpaperView = {
        id,
        name: filePath ? filePath.split(/[\\/]/).pop() ?? 'Mock Wallpaper' : `Uploaded ${wallpaperState.library.length + 1}`,
        fileName,
        mimeType: 'image/png',
        sizeBytes: 1024,
        addedAt,
        url: buildWallpaperMediaUrl(fileName, addedAt)
      }
      wallpaperState.library = [entry, ...wallpaperState.library]
      if (target) {
        wallpaperState[target].mode = 'local'
        wallpaperState[target].localId = id
        if (target === 'lockscreen') {
          wallpaperState.lockscreen.sameAsHomescreen = false
        }
      }
      syncWallpaperResolvedUrls()
      return {
        ok: true as const,
        data: {
          canceled: false,
          entry,
          state: structuredClone(wallpaperState)
        }
      }
    }),
    deleteWallpaperImage: vi.fn(async (id: string) => {
      wallpaperState.library = wallpaperState.library.filter((entry) => entry.id !== id)
      for (const target of ['homescreen', 'lockscreen'] as const) {
        if (wallpaperState[target].localId === id) {
          wallpaperState[target].localId = null
          if (wallpaperState[target].mode === 'local') {
            wallpaperState[target].mode = 'none'
          }
        }
      }
      syncWallpaperResolvedUrls()
      return { ok: true as const, data: structuredClone(wallpaperState) }
    }),
    refreshOnlineWallpaper: vi.fn(async (target: WallpaperTarget) => {
      const cachedFileName = `online-${target}-mock.jpg`
      const nowIso = new Date().toISOString()
      wallpaperState[target].mode = 'online'
      wallpaperState[target].cachedFileName = cachedFileName
      wallpaperState[target].lastUpdatedAt = nowIso
      wallpaperState[target].attribution = `Mock ${wallpaperState[target].onlineProvider} photo`
      wallpaperState[target].sourceUrl = 'https://example.com/mock-wallpaper.jpg'
      wallpaperState[target].lastError = null
      if (target === 'lockscreen') {
        wallpaperState.lockscreen.sameAsHomescreen = false
      }
      syncWallpaperResolvedUrls()
      return { ok: true as const, data: structuredClone(wallpaperState) }
    }),
    onWallpaperStateChanged: vi.fn(() => () => undefined),
    getWeatherState: vi.fn(async () => ({ ok: true as const, data: structuredClone(weatherState) })),
    updateWeatherConfig: vi.fn(async (input) => {
      const prevLoc = weatherState.location
      const nextLoc = input.location !== undefined ? input.location : prevLoc
      const locationChanged =
        (prevLoc === null) !== (nextLoc === null) ||
        (prevLoc !== null &&
          nextLoc !== null &&
          (prevLoc.latitude !== nextLoc.latitude || prevLoc.longitude !== nextLoc.longitude))
      weatherState = {
        ...weatherState,
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
        ...(input.unitSystem !== undefined ? { unitSystem: input.unitSystem } : {}),
        ...(input.refreshInterval !== undefined ? { refreshInterval: input.refreshInterval } : {}),
        ...(input.showOnDashboard !== undefined ? { showOnDashboard: input.showOnDashboard } : {}),
        ...(input.showInTopBar !== undefined ? { showInTopBar: input.showInTopBar } : {}),
        ...(input.showOnLockScreen !== undefined ? { showOnLockScreen: input.showOnLockScreen } : {}),
        ...(locationChanged || nextLoc === null ? { lastSnapshot: null, lastError: null } : {})
      }
      return { ok: true as const, data: structuredClone(weatherState) }
    }),
    refreshWeather: vi.fn(async () => {
      if (weatherState.enabled && weatherState.location) {
        weatherState = {
          ...weatherState,
          lastSnapshot: createMockSnapshot(weatherState.location.name, weatherState.location.timezone),
          lastError: null,
          refreshing: false
        }
      }
      return { ok: true as const, data: structuredClone(weatherState) }
    }),
    searchWeatherLocations: vi.fn(async (query: string) => {
      const q = query.trim().toLowerCase()
      return {
        ok: true as const,
        data: mockWeatherSearchResults.filter(
          (loc) =>
            loc.name.toLowerCase().includes(q) || (loc.region?.toLowerCase().includes(q) ?? false)
        )
      }
    }),
    detectWeatherLocation: vi.fn(async () => ({
      ok: true as const,
      data: structuredClone(mockWeatherSearchResults[0])
    })),
    onWeatherStateChanged: vi.fn(() => () => undefined),
    getRemoteAccessState: vi.fn(async () => ({ ok: true as const, data: structuredClone(remoteState) })),
    updateRemoteAccessConfig: vi.fn(async (input) => {
      remoteState = {
        ...remoteState,
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.port !== undefined ? { port: input.port } : {}),
        ...(input.bindMode !== undefined ? { bindMode: input.bindMode } : {}),
        running: input.enabled ?? remoteState.enabled,
        boundPort: (input.enabled ?? remoteState.enabled) ? (input.port ?? remoteState.port) : null,
        urls: (input.enabled ?? remoteState.enabled)
          ? [`https://127.0.0.1:${input.port ?? remoteState.port}`]
          : [],
        certFingerprint: (input.enabled ?? remoteState.enabled) ? 'AA:BB:CC:DD' : null
      }
      return { ok: true as const, data: structuredClone(remoteState) }
    }),
    startRemotePairing: vi.fn(async () => {
      remoteState = {
        ...remoteState,
        activePairing: {
          code: 'ABC234',
          pairUrl: `https://127.0.0.1:${remoteState.boundPort ?? 8443}/#pair=ABC234`,
          qrDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
          expiresAt: new Date(Date.now() + 300_000).toISOString()
        }
      }
      return { ok: true as const, data: structuredClone(remoteState) }
    }),
    cancelRemotePairing: vi.fn(async () => {
      remoteState = { ...remoteState, activePairing: null }
      return { ok: true as const, data: structuredClone(remoteState) }
    }),
    revokeRemoteSession: vi.fn(async (id: string) => {
      remoteState = {
        ...remoteState,
        sessions: remoteState.sessions.filter((s) => s.id !== id)
      }
      return { ok: true as const, data: structuredClone(remoteState) }
    }),
    revokeAllRemoteSessions: vi.fn(async () => {
      remoteState = { ...remoteState, sessions: [] }
      return { ok: true as const, data: structuredClone(remoteState) }
    }),
    createRemoteApiToken: vi.fn(async (input) => {
      const entry = {
        id: `tok-${remoteState.apiTokens.length + 1}`,
        label: input.label,
        scope: input.scope,
        prefix: 'hos_mock1234…',
        createdAt: new Date().toISOString(),
        lastUsedAt: null
      }
      remoteState = { ...remoteState, apiTokens: [entry, ...remoteState.apiTokens] }
      return {
        ok: true as const,
        data: {
          token: 'hos_mock1234567890abcdef',
          entry,
          state: structuredClone(remoteState)
        }
      }
    }),
    revokeRemoteApiToken: vi.fn(async (id: string) => {
      remoteState = {
        ...remoteState,
        apiTokens: remoteState.apiTokens.filter((t) => t.id !== id)
      }
      return { ok: true as const, data: structuredClone(remoteState) }
    }),
    onRemoteAccessStateChanged: vi.fn(() => () => undefined),
    onRemoteNavigate: vi.fn(() => () => undefined),
    onRemoteToast: vi.fn(() => () => undefined),
    onRemoteDataChanged: vi.fn(() => () => undefined),
    getMqttState: vi.fn(async () => ({ ok: true as const, data: structuredClone(mqttState) })),
    updateMqttConfig: vi.fn(async (input) => {
      mqttState = {
        ...mqttState,
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.brokerUrl !== undefined ? { brokerUrl: input.brokerUrl } : {}),
        ...(input.username !== undefined ? { username: input.username } : {}),
        ...(input.clearPassword
          ? { hasPassword: false }
          : input.password
            ? { hasPassword: true }
            : {}),
        ...(input.clientId !== undefined ? { clientId: input.clientId } : {}),
        ...(input.baseTopic !== undefined ? { baseTopic: input.baseTopic } : {}),
        ...(input.discoveryEnabled !== undefined
          ? { discoveryEnabled: input.discoveryEnabled }
          : {}),
        ...(input.discoveryPrefix !== undefined ? { discoveryPrefix: input.discoveryPrefix } : {}),
        ...(input.publishIntervalSec !== undefined
          ? { publishIntervalSec: input.publishIntervalSec }
          : {}),
        ...(input.allowPowerCommands !== undefined
          ? { allowPowerCommands: input.allowPowerCommands }
          : {}),
        ...(input.rejectUnauthorized !== undefined
          ? { rejectUnauthorized: input.rejectUnauthorized }
          : {}),
        status: (input.enabled ?? mqttState.enabled) ? 'connected' : 'disabled'
      }
      return { ok: true as const, data: structuredClone(mqttState) }
    }),
    publishMqttNow: vi.fn(async () => {
      mqttState = { ...mqttState, lastPublishedAt: new Date().toISOString() }
      return { ok: true as const, data: structuredClone(mqttState) }
    }),
    onMqttStateChanged: vi.fn(() => () => undefined),
    reload: vi.fn(async () => ({ ok: true as const, data: undefined })),
    forceReload: vi.fn(async () => ({ ok: true as const, data: undefined })),
    relaunch: vi.fn(async () => ({ ok: true as const, data: undefined })),
    quit: vi.fn(async () => ({ ok: true as const, data: undefined })),
    toggleFullscreen: vi.fn(async () => {
      fullscreen = !fullscreen
      return { ok: true as const, data: fullscreen }
    }),
    getFullscreen: vi.fn(async () => ({ ok: true as const, data: fullscreen })),
    onFullscreenChanged: vi.fn(() => () => undefined),
    minimizeWindow: vi.fn(async () => ({ ok: true as const, data: undefined })),
    toggleMaximizeWindow: vi.fn(async () => {
      maximized = !maximized
      return { ok: true as const, data: maximized }
    }),
    getWindowMaximized: vi.fn(async () => ({ ok: true as const, data: maximized })),
    onWindowMaximizedChanged: vi.fn(() => () => undefined)
  }

  window.homeos = api
  return api
}
