import { create } from 'zustand'
import {
  DEFAULT_WALLPAPER_CONFIG,
  type UpdateWallpaperSlotInput,
  type WallpaperPublicState,
  type WallpaperTarget
} from '@shared/wallpaperSchemas'
import { getHomeOsApi } from '@/lib/homeosClient'

export const INITIAL_WALLPAPER_STATE: WallpaperPublicState = {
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

export interface WallpaperStoreState extends WallpaperPublicState {
  initialized: boolean
  loading: boolean
  error: string | null

  loadState: () => Promise<void>
  updateSlot: (input: UpdateWallpaperSlotInput) => Promise<boolean>
  importImage: (target?: WallpaperTarget, filePath?: string) => Promise<boolean>
  deleteImage: (id: string) => Promise<boolean>
  refreshOnline: (target: WallpaperTarget) => Promise<boolean>
  applyStateEvent: (state: WallpaperPublicState) => void
  clearError: () => void
}

export const useWallpaperStore = create<WallpaperStoreState>((set) => ({
  ...INITIAL_WALLPAPER_STATE,
  initialized: false,
  loading: false,
  error: null,

  loadState: async () => {
    set({ loading: true, error: null })
    try {
      const result = await getHomeOsApi().getWallpaperState()
      if (!result.ok) {
        set({ loading: false, initialized: true, error: result.error.message })
        return
      }
      set({
        homescreen: result.data.homescreen,
        lockscreen: result.data.lockscreen,
        library: result.data.library,
        initialized: true,
        loading: false
      })
    } catch (error) {
      set({
        loading: false,
        initialized: true,
        error: error instanceof Error ? error.message : 'Failed to load wallpaper state'
      })
    }
  },

  updateSlot: async (input) => {
    try {
      const result = await getHomeOsApi().updateWallpaperSlot(input)
      if (!result.ok) {
        set({ error: result.error.message })
        return false
      }
      set({
        homescreen: result.data.homescreen,
        lockscreen: result.data.lockscreen,
        library: result.data.library,
        error: null
      })
      return true
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to update wallpaper settings'
      })
      return false
    }
  },

  importImage: async (target, filePath) => {
    try {
      const result = await getHomeOsApi().importWallpaperImage(target, filePath)
      if (!result.ok) {
        set({ error: result.error.message })
        return false
      }
      set({
        homescreen: result.data.state.homescreen,
        lockscreen: result.data.state.lockscreen,
        library: result.data.state.library,
        error: null
      })
      return !result.data.canceled
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to import wallpaper image'
      })
      return false
    }
  },

  deleteImage: async (id) => {
    try {
      const result = await getHomeOsApi().deleteWallpaperImage(id)
      if (!result.ok) {
        set({ error: result.error.message })
        return false
      }
      set({
        homescreen: result.data.homescreen,
        lockscreen: result.data.lockscreen,
        library: result.data.library,
        error: null
      })
      return true
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to delete wallpaper image'
      })
      return false
    }
  },

  refreshOnline: async (target) => {
    try {
      const result = await getHomeOsApi().refreshOnlineWallpaper(target)
      if (!result.ok) {
        set({ error: result.error.message })
        return false
      }
      set({
        homescreen: result.data.homescreen,
        lockscreen: result.data.lockscreen,
        library: result.data.library,
        error: null
      })
      return !result.data[target].lastError
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to update online wallpaper'
      })
      return false
    }
  },

  applyStateEvent: (next) => {
    set({
      homescreen: next.homescreen,
      lockscreen: next.lockscreen,
      library: next.library
    })
  },

  clearError: () => set({ error: null })
}))
