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

export function createMockHomeOsApi(
  initialSettings: Partial<AppSettings> = {},
  initialServices: ServicesConfig = DEFAULT_SERVICES_CONFIG
) {
  const bootSettings: AppSettings = { ...DEFAULT_APP_SETTINGS, ...initialSettings }
  let current: AppSettings = { ...bootSettings }
  let currentServices: ServicesConfig = structuredClone(initialServices)
  let fullscreen = false

  const api: HomeOsApi = {
    getAppInfo: vi.fn(async () => ({ ok: true as const, data: MOCK_APP_INFO })),
    loadSettings: vi.fn(async () => ({
      ok: true as const,
      data: { settings: { ...current }, recovered: false }
    })),
    updateSettings: vi.fn(async (patch) => {
      current = { ...current, ...patch }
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
    reload: vi.fn(async () => ({ ok: true as const, data: undefined })),
    forceReload: vi.fn(async () => ({ ok: true as const, data: undefined })),
    relaunch: vi.fn(async () => ({ ok: true as const, data: undefined })),
    quit: vi.fn(async () => ({ ok: true as const, data: undefined })),
    toggleFullscreen: vi.fn(async () => {
      fullscreen = !fullscreen
      return { ok: true as const, data: fullscreen }
    }),
    getFullscreen: vi.fn(async () => ({ ok: true as const, data: fullscreen })),
    onFullscreenChanged: vi.fn(() => () => undefined)
  }

  window.homeos = api
  return api
}
