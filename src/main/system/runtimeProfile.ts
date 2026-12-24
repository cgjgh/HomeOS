export const LOW_MEMORY_THRESHOLD_BYTES = 2.5 * 1024 * 1024 * 1024
export const LOW_MEMORY_MAX_WARM_VIEWS = 2

export interface ChromiumSwitch {
  name: string
  value?: string
}

export interface RuntimeProfile {
  lowMemoryMode: boolean
  lowMemoryReason: 'env' | 'total-memory' | 'disabled'
  totalMemoryMb: number
  effectiveMaxWarmViews: number
  chromiumSwitches: readonly ChromiumSwitch[]
}

export interface ResolveRuntimeProfileOptions {
  envValue?: string
  totalMemoryBytes: number
  configuredMaxWarmViews: number
  platform?: NodeJS.Platform
}

const TRUTHY_ENV = new Set(['1', 'true', 'on', 'yes'])
const FALSY_ENV = new Set(['0', 'false', 'off', 'no'])

export function resolveRuntimeProfile(options: ResolveRuntimeProfileOptions): RuntimeProfile {
  const normalizedEnv = options.envValue?.trim().toLowerCase() ?? ''
  const totalMemoryMb =
    options.totalMemoryBytes > 0 ? Math.round(options.totalMemoryBytes / (1024 * 1024)) : 0

  let lowMemoryMode = false
  let lowMemoryReason: RuntimeProfile['lowMemoryReason'] = 'disabled'

  if (TRUTHY_ENV.has(normalizedEnv)) {
    lowMemoryMode = true
    lowMemoryReason = 'env'
  } else if (FALSY_ENV.has(normalizedEnv)) {
    lowMemoryMode = false
    lowMemoryReason = 'disabled'
  } else if (options.totalMemoryBytes > 0 && options.totalMemoryBytes <= LOW_MEMORY_THRESHOLD_BYTES) {
    lowMemoryMode = true
    lowMemoryReason = 'total-memory'
  }

  const effectiveMaxWarmViews = lowMemoryMode
    ? Math.max(1, Math.min(options.configuredMaxWarmViews, LOW_MEMORY_MAX_WARM_VIEWS))
    : Math.max(1, options.configuredMaxWarmViews)

  const chromiumSwitches: ChromiumSwitch[] = []
  if (lowMemoryMode) {
    chromiumSwitches.push(
      { name: 'renderer-process-limit', value: '2' },
      { name: 'js-flags', value: '--max-old-space-size=256' },
      { name: 'disk-cache-size', value: String(32 * 1024 * 1024) },
      { name: 'media-cache-size', value: String(16 * 1024 * 1024) }
    )
    if ((options.platform ?? process.platform) === 'linux') {
      chromiumSwitches.push({ name: 'disable-dev-shm-usage' })
    }
  }

  return {
    lowMemoryMode,
    lowMemoryReason,
    totalMemoryMb,
    effectiveMaxWarmViews,
    chromiumSwitches
  }
}

export function applyRuntimeProfileSwitches(
  commandLine: { appendSwitch: (switchName: string, value?: string) => void },
  profile: RuntimeProfile
): void {
  for (const sw of profile.chromiumSwitches) {
    if (sw.value !== undefined) {
      commandLine.appendSwitch(sw.name, sw.value)
    } else {
      commandLine.appendSwitch(sw.name)
    }
  }
}
