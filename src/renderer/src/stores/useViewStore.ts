import { create } from 'zustand'
import type {
  TlsTrustHostInput,
  TrustedHostEntry,
  ViewBounds,
  ViewNavAction,
  ViewPoolStatus,
  ViewShowInput,
  ViewState
} from '@shared/viewsSchemas'
import { getHomeOsApi } from '@/lib/homeosClient'

const DEFAULT_POOL_STATUS: ViewPoolStatus = {
  maxWarmViews: 4,
  activeServiceId: null,
  overlayHidden: false,
  warmServiceIds: []
}

export interface ViewStoreState {
  viewStates: Record<string, ViewState>
  poolStatus: ViewPoolStatus
  trustedHosts: TrustedHostEntry[]
  error: string | null

  showView: (input: ViewShowInput) => Promise<ViewState | null>
  hideViews: () => Promise<void>
  setViewBounds: (bounds: ViewBounds) => Promise<void>
  setOverlayHidden: (hidden: boolean) => Promise<void>
  navigateView: (serviceId: string, action: ViewNavAction) => Promise<void>
  setViewZoom: (serviceId: string, zoomFactor: number) => Promise<void>
  clearViewSession: (serviceId: string) => Promise<void>
  destroyView: (serviceId: string) => Promise<void>
  refreshPoolStatus: () => Promise<void>
  applyViewStateEvent: (state: ViewState) => void
  loadTrustedHosts: () => Promise<void>
  trustHost: (input: TlsTrustHostInput) => Promise<boolean>
  revokeHost: (host: string) => Promise<boolean>
  clearError: () => void
}

export const useViewStore = create<ViewStoreState>((set, get) => ({
  viewStates: {},
  poolStatus: DEFAULT_POOL_STATUS,
  trustedHosts: [],
  error: null,

  showView: async (input) => {
    try {
      const result = await getHomeOsApi().showView(input)
      if (!result.ok) {
        set({ error: result.error.message })
        return null
      }

      set((state) => ({
        viewStates: {
          ...state.viewStates,
          [result.data.serviceId]: result.data
        },
        error: null
      }))
      void get().refreshPoolStatus()
      return result.data
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Failed to open service view' })
      return null
    }
  },

  hideViews: async () => {
    try {
      const result = await getHomeOsApi().hideViews()
      if (result.ok) {
        set({ poolStatus: result.data })
      }
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Failed to hide views' })
    }
  },

  setViewBounds: async (bounds) => {
    try {
      await getHomeOsApi().setViewBounds(bounds)
    } catch {
      // Non-fatal during rapid resize/unmount
    }
  },

  setOverlayHidden: async (hidden) => {
    try {
      const result = await getHomeOsApi().setViewOverlayHidden(hidden)
      if (result.ok) {
        set({ poolStatus: result.data })
      }
    } catch {
      // Non-fatal during teardown
    }
  },

  navigateView: async (serviceId, action) => {
    try {
      const result = await getHomeOsApi().navigateView(serviceId, action)
      if (!result.ok) {
        set({ error: result.error.message })
        return
      }
      if (result.data) {
        const nextState = result.data
        set((state) => ({
          viewStates: {
            ...state.viewStates,
            [nextState.serviceId]: nextState
          },
          error: null
        }))
      }
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Failed to navigate view' })
    }
  },

  setViewZoom: async (serviceId, zoomFactor) => {
    try {
      const result = await getHomeOsApi().setViewZoom(serviceId, zoomFactor)
      if (!result.ok) {
        set({ error: result.error.message })
        return
      }
      if (result.data) {
        const nextState = result.data
        set((state) => ({
          viewStates: {
            ...state.viewStates,
            [nextState.serviceId]: nextState
          },
          error: null
        }))
      }
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Failed to set view zoom' })
    }
  },

  clearViewSession: async (serviceId) => {
    try {
      const result = await getHomeOsApi().clearViewSession(serviceId)
      if (!result.ok) {
        set({ error: result.error.message })
        return
      }
      if (result.data) {
        const nextState = result.data
        set((state) => ({
          viewStates: {
            ...state.viewStates,
            [nextState.serviceId]: nextState
          },
          error: null
        }))
      }
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Failed to clear view session' })
    }
  },

  destroyView: async (serviceId) => {
    try {
      const result = await getHomeOsApi().destroyView(serviceId)
      if (result.ok) {
        set((state) => {
          const next = { ...state.viewStates }
          delete next[serviceId]
          return { viewStates: next, poolStatus: result.data }
        })
      }
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Failed to destroy view' })
    }
  },

  refreshPoolStatus: async () => {
    try {
      const result = await getHomeOsApi().getViewPoolStatus()
      if (result.ok) {
        set({ poolStatus: result.data })
      }
    } catch {
      // Ignore transient polling failures
    }
  },

  applyViewStateEvent: (nextState) => {
    set((state) => ({
      viewStates: {
        ...state.viewStates,
        [nextState.serviceId]: nextState
      }
    }))
  },

  loadTrustedHosts: async () => {
    try {
      const result = await getHomeOsApi().listTrustedHosts()
      if (result.ok) {
        set({ trustedHosts: result.data })
      }
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Failed to load trusted TLS hosts' })
    }
  },

  trustHost: async (input) => {
    try {
      const result = await getHomeOsApi().trustTlsHost(input)
      if (!result.ok) {
        set({ error: result.error.message })
        return false
      }
      set({ trustedHosts: result.data, error: null })
      return true
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Failed to trust TLS host' })
      return false
    }
  },

  revokeHost: async (host) => {
    try {
      const result = await getHomeOsApi().revokeTlsHost(host)
      if (!result.ok) {
        set({ error: result.error.message })
        return false
      }
      set({ trustedHosts: result.data, error: null })
      return true
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Failed to revoke TLS host' })
      return false
    }
  },

  clearError: () => set({ error: null })
}))
