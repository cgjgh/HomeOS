import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SERVICES_CONFIG } from '@shared/servicesSchemas'
import { useServicesStore } from '@/stores/useServicesStore'
import { createMockHomeOsApi } from './mockApi'

describe('useServicesStore', () => {
  beforeEach(() => {
    useServicesStore.setState({
      config: { groups: [] },
      rawYaml: '',
      filePath: '',
      stats: { totalGroups: 0, totalServices: 0, pinnedServices: 0 },
      initialized: false,
      loading: false,
      saving: false,
      error: null,
      recoveredFromCorruption: false,
      recoveryMessage: null,
      activeServiceId: null
    })
  })

  it('loads starter services catalog and stats', async () => {
    createMockHomeOsApi()
    const ok = await useServicesStore.getState().loadServices()

    expect(ok).toBe(true)
    const state = useServicesStore.getState()
    expect(state.initialized).toBe(true)
    expect(state.config.groups).toHaveLength(3)
    expect(state.stats).toEqual({ totalGroups: 3, totalServices: 6, pinnedServices: 3 })
    expect(state.rawYaml).toContain('Home Assistant')
  })

  it('toggles pin state and persists updated stats', async () => {
    const api = createMockHomeOsApi()
    await useServicesStore.getState().loadServices()

    const ok = await useServicesStore.getState().togglePin('infrastructure', 'grafana')
    expect(ok).toBe(true)
    expect(api.saveServices).toHaveBeenCalledTimes(1)
    expect(useServicesStore.getState().stats.pinnedServices).toBe(4)
  })

  it('saves valid raw YAML and rejects invalid YAML', async () => {
    createMockHomeOsApi()
    await useServicesStore.getState().loadServices()

    const bad = await useServicesStore.getState().saveRawYaml('groups: [broken')
    expect(bad).toBe(false)
    expect(useServicesStore.getState().error).toBeTruthy()

    const validYaml = `
groups:
  - name: Lab
    services:
      - name: PLC
        url: https://10.0.60.120/
        pinned: true
`
    const ok = await useServicesStore.getState().saveRawYaml(validYaml)
    expect(ok).toBe(true)
    expect(useServicesStore.getState().stats).toEqual({
      totalGroups: 1,
      totalServices: 1,
      pinnedServices: 1
    })
  })

  it('clears activeServiceId if selected service is deleted on save', async () => {
    createMockHomeOsApi()
    await useServicesStore.getState().loadServices()
    useServicesStore.getState().selectService('plex')
    expect(useServicesStore.getState().activeServiceId).toBe('plex')

    await useServicesStore.getState().saveConfig({ groups: [] })
    expect(useServicesStore.getState().activeServiceId).toBeNull()
  })

  it('resets services back to starter defaults', async () => {
    createMockHomeOsApi({}, { groups: [] })
    await useServicesStore.getState().loadServices()

    const ok = await useServicesStore.getState().resetServices()
    expect(ok).toBe(true)
    expect(useServicesStore.getState().config).toEqual(DEFAULT_SERVICES_CONFIG)
  })

  it('handles load failure gracefully without throwing', async () => {
    const api = createMockHomeOsApi()
    vi.mocked(api.loadServices).mockResolvedValueOnce({
      ok: false,
      error: { code: 'INTERNAL_ERROR', message: 'Disk read failed' }
    })

    const ok = await useServicesStore.getState().loadServices()
    expect(ok).toBe(false)
    expect(useServicesStore.getState().error).toBe('Disk read failed')
  })
})
