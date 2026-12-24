import { describe, expect, it, vi } from 'vitest'
import {
  applyRuntimeProfileSwitches,
  LOW_MEMORY_MAX_WARM_VIEWS,
  resolveRuntimeProfile
} from '@main/system/runtimeProfile'

const GIB = 1024 * 1024 * 1024

describe('runtimeProfile', () => {
  it('auto-enables low-memory mode on 1 GB and 2 GB RAM devices', () => {
    for (const bytes of [1 * GIB, 2 * GIB]) {
      const profile = resolveRuntimeProfile({
        envValue: 'auto',
        totalMemoryBytes: bytes,
        configuredMaxWarmViews: 4,
        platform: 'linux'
      })
      expect(profile.lowMemoryMode).toBe(true)
      expect(profile.lowMemoryReason).toBe('total-memory')
      expect(profile.effectiveMaxWarmViews).toBe(LOW_MEMORY_MAX_WARM_VIEWS)
      expect(profile.chromiumSwitches.map((s) => s.name)).toEqual([
        'renderer-process-limit',
        'js-flags',
        'disk-cache-size',
        'media-cache-size',
        'disable-dev-shm-usage'
      ])
    }
  })

  it('keeps low-memory mode disabled in auto mode on 4 GB and 8 GB RAM devices', () => {
    for (const bytes of [4 * GIB, 8 * GIB]) {
      const profile = resolveRuntimeProfile({
        envValue: undefined,
        totalMemoryBytes: bytes,
        configuredMaxWarmViews: 4,
        platform: 'linux'
      })
      expect(profile.lowMemoryMode).toBe(false)
      expect(profile.lowMemoryReason).toBe('disabled')
      expect(profile.effectiveMaxWarmViews).toBe(4)
      expect(profile.chromiumSwitches).toEqual([])
    }
  })

  it('respects explicit HOMEOS_LOW_MEMORY overrides', () => {
    const forcedOn = resolveRuntimeProfile({
      envValue: '1',
      totalMemoryBytes: 8 * GIB,
      configuredMaxWarmViews: 6,
      platform: 'win32'
    })
    expect(forcedOn.lowMemoryMode).toBe(true)
    expect(forcedOn.lowMemoryReason).toBe('env')
    expect(forcedOn.effectiveMaxWarmViews).toBe(LOW_MEMORY_MAX_WARM_VIEWS)
    // Non-Linux omits disable-dev-shm-usage
    expect(forcedOn.chromiumSwitches.map((s) => s.name)).not.toContain('disable-dev-shm-usage')

    const forcedOff = resolveRuntimeProfile({
      envValue: '0',
      totalMemoryBytes: 1 * GIB,
      configuredMaxWarmViews: 5,
      platform: 'linux'
    })
    expect(forcedOff.lowMemoryMode).toBe(false)
    expect(forcedOff.lowMemoryReason).toBe('disabled')
    expect(forcedOff.effectiveMaxWarmViews).toBe(5)
    expect(forcedOff.chromiumSwitches).toEqual([])
  })

  it('preserves configured maxWarmViews of 1 when low-memory mode is enabled', () => {
    const profile = resolveRuntimeProfile({
      envValue: 'true',
      totalMemoryBytes: 2 * GIB,
      configuredMaxWarmViews: 1,
      platform: 'linux'
    })
    expect(profile.effectiveMaxWarmViews).toBe(1)
  })

  it('appends switches with and without values to commandLine', () => {
    const appendSwitch = vi.fn()
    const profile = resolveRuntimeProfile({
      envValue: '1',
      totalMemoryBytes: 2 * GIB,
      configuredMaxWarmViews: 4,
      platform: 'linux'
    })

    applyRuntimeProfileSwitches({ appendSwitch }, profile)
    expect(appendSwitch).toHaveBeenCalledWith('renderer-process-limit', '2')
    expect(appendSwitch).toHaveBeenCalledWith('js-flags', '--max-old-space-size=256')
    expect(appendSwitch).toHaveBeenCalledWith('disk-cache-size', String(32 * 1024 * 1024))
    expect(appendSwitch).toHaveBeenCalledWith('media-cache-size', String(16 * 1024 * 1024))
    expect(appendSwitch).toHaveBeenCalledWith('disable-dev-shm-usage')
  })
})
