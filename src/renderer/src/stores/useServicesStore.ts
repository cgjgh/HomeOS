import { create } from 'zustand'
import type {
  ServiceHealthMap,
  ServicesConfig,
  ServicesStats,
  ServicesValidationResult
} from '@shared/servicesSchemas'
import { getHomeOsApi } from '@/lib/homeosClient'
import { findServiceById } from '@/lib/servicesFilter'

const EMPTY_CONFIG: ServicesConfig = { groups: [] }
const EMPTY_STATS: ServicesStats = {
  totalGroups: 0,
  totalServices: 0,
  pinnedServices: 0
}

export interface ServicesState {
  config: ServicesConfig
  rawYaml: string
  filePath: string
  stats: ServicesStats
  initialized: boolean
  loading: boolean
  saving: boolean
  error: string | null
  recoveredFromCorruption: boolean
  recoveryMessage: string | null
  activeServiceId: string | null
  healthMap: ServiceHealthMap
  checkingHealth: boolean

  loadServices: () => Promise<boolean>
  saveConfig: (config: ServicesConfig) => Promise<boolean>
  saveRawYaml: (rawYaml: string) => Promise<boolean>
  validateYaml: (rawYaml: string) => Promise<ServicesValidationResult | null>
  resetServices: () => Promise<boolean>
  checkHealth: () => Promise<void>
  togglePin: (groupId: string, serviceId: string) => Promise<boolean>
  setServiceZoom: (groupId: string, serviceId: string, zoomFactor: number) => Promise<boolean>
  selectService: (serviceId: string | null) => void
  clearError: () => void
}

export const useServicesStore = create<ServicesState>((set, get) => ({
  config: EMPTY_CONFIG,
  rawYaml: '',
  filePath: '',
  stats: EMPTY_STATS,
  initialized: false,
  loading: false,
  saving: false,
  error: null,
  recoveredFromCorruption: false,
  recoveryMessage: null,
  activeServiceId: null,
  healthMap: {},
  checkingHealth: false,

  loadServices: async () => {
    set({ loading: true, error: null })
    try {
      const result = await getHomeOsApi().loadServices()
      if (!result.ok) {
        set({ loading: false, initialized: true, error: result.error.message })
        return false
      }

      const activeId = get().activeServiceId
      const stillExists = activeId ? Boolean(findServiceById(result.data.config, activeId)) : false

      set({
        config: result.data.config,
        rawYaml: result.data.rawYaml,
        filePath: result.data.filePath,
        stats: result.data.stats,
        recoveredFromCorruption: result.data.recovered,
        recoveryMessage: result.data.recoveryMessage ?? null,
        activeServiceId: stillExists ? activeId : null,
        initialized: true,
        loading: false
      })
      return true
    } catch (error) {
      set({
        loading: false,
        initialized: true,
        error: error instanceof Error ? error.message : 'Failed to load services'
      })
      return false
    }
  },

  saveConfig: async (config) => {
    set({ saving: true, error: null })
    try {
      const result = await getHomeOsApi().saveServices({ config })
      if (!result.ok) {
        set({ saving: false, error: result.error.message })
        return false
      }

      const activeId = get().activeServiceId
      const stillExists = activeId ? Boolean(findServiceById(result.data.config, activeId)) : false

      set({
        config: result.data.config,
        rawYaml: result.data.rawYaml,
        filePath: result.data.filePath,
        stats: result.data.stats,
        activeServiceId: stillExists ? activeId : null,
        saving: false,
        error: null
      })
      return true
    } catch (error) {
      set({
        saving: false,
        error: error instanceof Error ? error.message : 'Failed to save services'
      })
      return false
    }
  },

  saveRawYaml: async (rawYaml) => {
    set({ saving: true, error: null })
    try {
      const result = await getHomeOsApi().saveServices({ rawYaml })
      if (!result.ok) {
        set({ saving: false, error: result.error.message })
        return false
      }

      const activeId = get().activeServiceId
      const stillExists = activeId ? Boolean(findServiceById(result.data.config, activeId)) : false

      set({
        config: result.data.config,
        rawYaml: result.data.rawYaml,
        filePath: result.data.filePath,
        stats: result.data.stats,
        activeServiceId: stillExists ? activeId : null,
        saving: false,
        error: null
      })
      return true
    } catch (error) {
      set({
        saving: false,
        error: error instanceof Error ? error.message : 'Failed to save services YAML'
      })
      return false
    }
  },

  validateYaml: async (rawYaml) => {
    try {
      const result = await getHomeOsApi().validateServicesYaml(rawYaml)
      if (!result.ok) {
        return { valid: false, error: result.error.message }
      }
      return result.data
    } catch (error) {
      return {
        valid: false,
        error: error instanceof Error ? error.message : 'Validation failed'
      }
    }
  },

  resetServices: async () => {
    set({ saving: true, error: null })
    try {
      const result = await getHomeOsApi().resetServices()
      if (!result.ok) {
        set({ saving: false, error: result.error.message })
        return false
      }

      set({
        config: result.data.config,
        rawYaml: result.data.rawYaml,
        filePath: result.data.filePath,
        stats: result.data.stats,
        recoveredFromCorruption: false,
        recoveryMessage: null,
        activeServiceId: null,
  healthMap: {},
  checkingHealth: false,
        saving: false,
        error: null
      })
      return true
    } catch (error) {
      set({
        saving: false,
        error: error instanceof Error ? error.message : 'Failed to reset services'
      })
      return false
    }
  },

  checkHealth: async () => {
    if (get().checkingHealth) return
    set({ checkingHealth: true })
    try {
      const result = await getHomeOsApi().checkServicesHealth()
      if (result.ok) {
        set({ healthMap: result.data, checkingHealth: false })
      } else {
        set({ checkingHealth: false })
      }
    } catch {
      set({ checkingHealth: false })
    }
  },

  togglePin: async (groupId, serviceId) => {
    const current = get().config
    const nextGroups = current.groups.map((group) => {
      if (group.id !== groupId) return group
      return {
        ...group,
        services: group.services.map((service) =>
          service.id === serviceId ? { ...service, pinned: !service.pinned } : service
        )
      }
    })
    return get().saveConfig({ groups: nextGroups })
  },

  setServiceZoom: async (groupId, serviceId, zoomFactor) => {
    const clamped = Number(Math.max(0.5, Math.min(2.0, zoomFactor)).toFixed(2))
    const current = get().config
    const nextGroups = current.groups.map((group) => {
      if (group.id !== groupId) return group
      return {
        ...group,
        services: group.services.map((service) =>
          service.id === serviceId ? { ...service, zoomFactor: clamped } : service
        )
      }
    })
    return get().saveConfig({ groups: nextGroups })
  },

  selectService: (serviceId) => set({ activeServiceId: serviceId }),
  clearError: () => set({ error: null })
}))
