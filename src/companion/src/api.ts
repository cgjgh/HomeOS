import type { DiagnosticsReport } from '@shared/diagnosticsSchemas'
import type {
  RemotePublicDeviceInfo,
  RemoteSessionInfo,
  RemoteStatusSummary,
  RemoteToastTone
} from '@shared/remoteSchemas'
import type {
  ServiceHealthMap,
  ServicesLoadResult,
  ServicesSaveInput,
  ServicesSaveResult,
  ServicesValidationResult
} from '@shared/servicesSchemas'
import type {
  ApplyIpConfigInput,
  ConnectWifiInput,
  HardwareControlsState,
  NetworkInterfaceInfo,
  WifiNetworkInfo
} from '@shared/systemSchemas'
import type { TrustedHostEntry } from '@shared/viewsSchemas'
import type { WallpaperPublicState, WallpaperTarget } from '@shared/wallpaperSchemas'

export class CompanionApiError extends Error {
  public readonly status: number
  public readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export interface CompanionApiConfig {
  getCsrfToken: () => string | null
  requestAdminPin: (message?: string) => Promise<string | null>
  onUnauthorized: () => void
}

export function createCompanionApi(cfg: CompanionApiConfig) {
  const request = async <T>(
    path: string,
    options: {
      method?: string
      body?: unknown
      rawBody?: string
      adminPin?: string
      skipAuthHandling?: boolean
    } = {}
  ): Promise<T> => {
    const method = (options.method ?? 'GET').toUpperCase()
    const headers: Record<string, string> = {}
    const csrf = cfg.getCsrfToken()
    if (csrf && method !== 'GET' && method !== 'HEAD') {
      headers['X-HomeOS-CSRF'] = csrf
    }
    if (options.adminPin) {
      headers['X-HomeOS-Admin-Pin'] = options.adminPin
    }

    let body: string | undefined
    if (options.rawBody !== undefined) {
      headers['Content-Type'] = 'application/json'
      body = options.rawBody
    } else if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json'
      body = JSON.stringify(options.body)
    }

    const res = await fetch(path, {
      method,
      headers,
      body,
      credentials: 'same-origin'
    })

    const json = (await res.json().catch(() => null)) as
      | { ok: true; data: T }
      | { ok: false; error?: { code?: string; message?: string } }
      | null

    if (res.ok && json && json.ok) {
      return json.data
    }

    const code = json && !json.ok ? (json.error?.code ?? 'ERROR') : `HTTP_${res.status}`
    const message =
      json && !json.ok
        ? (json.error?.message ?? `Request failed (${res.status})`)
        : `Request failed (${res.status})`

    if (!options.skipAuthHandling && res.status === 401) {
      cfg.onUnauthorized()
    }

    if (code === 'ADMIN_PIN_REQUIRED' && !options.adminPin) {
      const pin = await cfg.requestAdminPin(message)
      if (!pin) {
        throw new CompanionApiError(res.status, code, 'Admin PIN entry canceled.')
      }
      return request<T>(path, { ...options, adminPin: pin })
    }

    if (code === 'ADMIN_PIN_INVALID' && options.adminPin) {
      const retryPin = await cfg.requestAdminPin(message)
      if (!retryPin) {
        throw new CompanionApiError(res.status, code, 'Admin PIN entry canceled.')
      }
      return request<T>(path, { ...options, adminPin: retryPin })
    }

    throw new CompanionApiError(res.status, code, message)
  }

  return {
    getPublicInfo: () =>
      request<RemotePublicDeviceInfo>('/api/v1/public/info', { skipAuthHandling: true }),
    getSession: () =>
      request<RemoteSessionInfo>('/api/v1/auth/session', { skipAuthHandling: true }),
    pair: (code: string, deviceName: string) =>
      request<RemoteSessionInfo>('/api/v1/auth/pair', {
        method: 'POST',
        body: { code, deviceName },
        skipAuthHandling: true
      }),
    logout: () =>
      request<{ loggedOut: boolean }>('/api/v1/auth/logout', {
        method: 'POST',
        skipAuthHandling: true
      }),
    getStatus: () => request<RemoteStatusSummary>('/api/v1/status'),
    getServices: () => request<ServicesLoadResult>('/api/v1/services'),
    getServicesHealth: () => request<ServiceHealthMap>('/api/v1/services/health'),
    validateServicesYaml: (rawYaml: string) =>
      request<ServicesValidationResult>('/api/v1/services/validate', {
        method: 'POST',
        body: { rawYaml }
      }),
    saveServices: (input: ServicesSaveInput) =>
      request<ServicesSaveResult>('/api/v1/services', { method: 'PUT', body: input }),
    resetServices: () =>
      request<ServicesSaveResult>('/api/v1/services/reset', { method: 'POST' }),
    openService: (serviceId: string) =>
      request<{ serviceId: string }>('/api/v1/kiosk/open-service', {
        method: 'POST',
        body: { serviceId }
      }),
    goHome: () => request<{ serviceId: null }>('/api/v1/kiosk/home', { method: 'POST' }),
    reload: (force = false) =>
      request<{ reloaded: boolean; serviceId: string | null }>('/api/v1/kiosk/reload', {
        method: 'POST',
        body: { force }
      }),
    clearServiceSession: (serviceId: string) =>
      request<unknown>('/api/v1/kiosk/clear-session', {
        method: 'POST',
        body: { serviceId }
      }),
    notify: (input: { title: string; message: string; tone: RemoteToastTone; durationMs?: number }) =>
      request<unknown>('/api/v1/kiosk/notify', { method: 'POST', body: input }),
    getHardware: () => request<HardwareControlsState>('/api/v1/hardware'),
    setBrightness: (percent: number) =>
      request<HardwareControlsState>('/api/v1/hardware/brightness', {
        method: 'POST',
        body: { percent }
      }),
    setVolume: (percent: number) =>
      request<HardwareControlsState>('/api/v1/hardware/volume', {
        method: 'POST',
        body: { percent }
      }),
    setMuted: (muted: boolean) =>
      request<HardwareControlsState>('/api/v1/hardware/muted', {
        method: 'POST',
        body: { muted }
      }),
    blankScreen: () =>
      request<{ message: string }>('/api/v1/hardware/blank', { method: 'POST' }),
    lock: () => request<unknown>('/api/v1/lock/lock', { method: 'POST' }),
    unlock: (password: string) =>
      request<{ unlocked: boolean }>('/api/v1/lock/unlock', {
        method: 'POST',
        body: { password }
      }),
    listInterfaces: () => request<NetworkInterfaceInfo[]>('/api/v1/network/interfaces'),
    scanWifi: (iface?: string) =>
      request<WifiNetworkInfo[]>('/api/v1/network/wifi/scan', {
        method: 'POST',
        body: iface ? { iface } : {}
      }),
    connectWifi: (input: ConnectWifiInput) =>
      request<{ connected: boolean }>('/api/v1/network/wifi/connect', {
        method: 'POST',
        body: input
      }),
    disconnectWifi: (iface: string) =>
      request<{ disconnected: boolean }>('/api/v1/network/wifi/disconnect', {
        method: 'POST',
        body: { iface }
      }),
    applyIpConfig: (input: ApplyIpConfigInput) =>
      request<{ applied: boolean }>('/api/v1/network/ip', { method: 'POST', body: input }),
    getDiagnostics: () => request<DiagnosticsReport>('/api/v1/diagnostics'),
    importBackup: (rawJson: string) =>
      request<{ importedServices: number; importedTrustedHosts: number; importedWallpapers: number }>(
        '/api/v1/backup/import',
        { method: 'POST', rawBody: rawJson }
      ),
    getWallpapers: () => request<WallpaperPublicState>('/api/v1/wallpapers'),
    uploadWallpaper: (fileName: string, dataBase64: string, target?: WallpaperTarget) =>
      request<unknown>('/api/v1/wallpapers/upload', {
        method: 'POST',
        body: { fileName, dataBase64, ...(target ? { target } : {}) }
      }),
    deleteWallpaper: (id: string) =>
      request<WallpaperPublicState>(`/api/v1/wallpapers/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      }),
    listTrustedHosts: () => request<TrustedHostEntry[]>('/api/v1/tls/trusted'),
    revokeTrustedHost: (host: string) =>
      request<TrustedHostEntry[]>(`/api/v1/tls/trusted/${encodeURIComponent(host)}`, {
        method: 'DELETE'
      }),
    powerAction: (action: 'reboot' | 'shutdown' | 'relaunch' | 'quit') =>
      request<{ message: string }>('/api/v1/power', { method: 'POST', body: { action } }),
    downloadProtected: async (path: string, fileName: string): Promise<void> => {
      const attempt = async (adminPin?: string): Promise<void> => {
        const headers: Record<string, string> = {}
        if (adminPin) headers['X-HomeOS-Admin-Pin'] = adminPin
        const res = await fetch(path, { headers, credentials: 'same-origin' })
        if (!res.ok) {
          const json = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null
          const code = json?.error?.code ?? `HTTP_${res.status}`
          const msg = json?.error?.message ?? `Download failed (${res.status})`
          if ((code === 'ADMIN_PIN_REQUIRED' || code === 'ADMIN_PIN_INVALID') && !adminPin) {
            const pin = await cfg.requestAdminPin(msg)
            if (!pin) throw new Error('Admin PIN entry canceled.')
            return attempt(pin)
          }
          throw new Error(msg)
        }
        const blob = await res.blob()
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = fileName
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
      await attempt()
    }
  }
}

export type CompanionApi = ReturnType<typeof createCompanionApi>
