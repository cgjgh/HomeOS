import { create } from 'zustand'
import type {
  ApplyIpConfigInput,
  ConnectWifiInput,
  NetworkInterfaceInfo,
  PowerAction,
  PowerActionResult,
  SystemStats,
  WifiNetworkInfo
} from '@shared/systemSchemas'
import { getHomeOsApi } from '@/lib/homeosClient'

export interface SystemStoreState {
  stats: SystemStats | null
  statsLoading: boolean
  interfaces: NetworkInterfaceInfo[]
  wifiNetworks: WifiNetworkInfo[]
  loadingInterfaces: boolean
  scanningWifi: boolean
  busy: boolean
  error: string | null

  fetchStats: () => Promise<void>
  loadInterfaces: () => Promise<void>
  scanWifi: (iface?: string) => Promise<void>
  connectWifi: (input: ConnectWifiInput) => Promise<{ ok: boolean; error?: string }>
  disconnectWifi: (iface: string) => Promise<{ ok: boolean; error?: string }>
  applyIpConfig: (input: ApplyIpConfigInput) => Promise<{ ok: boolean; error?: string }>
  powerAction: (action: PowerAction) => Promise<{ ok: boolean; data?: PowerActionResult; error?: string }>
  clearError: () => void
}

export const useSystemStore = create<SystemStoreState>((set, get) => ({
  stats: null,
  statsLoading: false,
  interfaces: [],
  wifiNetworks: [],
  loadingInterfaces: false,
  scanningWifi: false,
  busy: false,
  error: null,

  fetchStats: async () => {
    set({ statsLoading: true })
    try {
      const result = await getHomeOsApi().getSystemStats()
      if (result.ok) {
        set({ stats: result.data, statsLoading: false })
      } else {
        set({ statsLoading: false, error: result.error.message })
      }
    } catch (error) {
      set({
        statsLoading: false,
        error: error instanceof Error ? error.message : 'Failed to load system stats'
      })
    }
  },

  loadInterfaces: async () => {
    set({ loadingInterfaces: true, error: null })
    try {
      const result = await getHomeOsApi().listNetworkInterfaces()
      if (result.ok) {
        set({ interfaces: result.data, loadingInterfaces: false })
      } else {
        set({ loadingInterfaces: false, error: result.error.message })
      }
    } catch (error) {
      set({
        loadingInterfaces: false,
        error: error instanceof Error ? error.message : 'Failed to list network interfaces'
      })
    }
  },

  scanWifi: async (iface) => {
    set({ scanningWifi: true, error: null })
    try {
      const result = await getHomeOsApi().scanWifi(iface)
      if (result.ok) {
        set({ wifiNetworks: result.data, scanningWifi: false })
      } else {
        set({ scanningWifi: false, error: result.error.message })
      }
    } catch (error) {
      set({
        scanningWifi: false,
        error: error instanceof Error ? error.message : 'Failed to scan Wi-Fi'
      })
    }
  },

  connectWifi: async (input) => {
    set({ busy: true, error: null })
    try {
      const result = await getHomeOsApi().connectWifi(input)
      if (!result.ok) {
        set({ busy: false, error: result.error.message })
        return { ok: false, error: result.error.message }
      }
      set({ busy: false })
      void get().loadInterfaces()
      return { ok: true }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to connect to Wi-Fi'
      set({ busy: false, error: message })
      return { ok: false, error: message }
    }
  },

  disconnectWifi: async (iface) => {
    set({ busy: true, error: null })
    try {
      const result = await getHomeOsApi().disconnectWifi(iface)
      if (!result.ok) {
        set({ busy: false, error: result.error.message })
        return { ok: false, error: result.error.message }
      }
      set({ busy: false })
      void get().loadInterfaces()
      return { ok: true }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to disconnect Wi-Fi'
      set({ busy: false, error: message })
      return { ok: false, error: message }
    }
  },

  applyIpConfig: async (input) => {
    set({ busy: true, error: null })
    try {
      const result = await getHomeOsApi().applyIpConfig(input)
      if (!result.ok) {
        set({ busy: false, error: result.error.message })
        return { ok: false, error: result.error.message }
      }
      set({ busy: false })
      void get().loadInterfaces()
      return { ok: true }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to apply IP configuration'
      set({ busy: false, error: message })
      return { ok: false, error: message }
    }
  },

  powerAction: async (action) => {
    set({ busy: true, error: null })
    try {
      const result = await getHomeOsApi().powerAction(action)
      if (!result.ok) {
        set({ busy: false, error: result.error.message })
        return { ok: false, error: result.error.message }
      }
      set({ busy: false })
      return { ok: true, data: result.data }
    } catch (error) {
      const message = error instanceof Error ? error.message : `Failed to ${action}`
      set({ busy: false, error: message })
      return { ok: false, error: message }
    }
  },

  clearError: () => set({ error: null })
}))
