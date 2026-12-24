import { create } from 'zustand'
import type { UpdaterState } from '@shared/updaterSchemas'
import { getHomeOsApi } from '@/lib/homeosClient'

const INITIAL_STATE: UpdaterState = {
  status: 'idle',
  currentVersion: '0.1.0',
  canAutoInstall: false
}

export interface UpdaterStoreState extends UpdaterState {
  dismissed: boolean

  loadState: () => Promise<void>
  checkForUpdates: () => Promise<void>
  downloadUpdate: () => Promise<void>
  installUpdate: () => Promise<void>
  applyStateEvent: (state: UpdaterState) => void
  dismiss: () => void
}

export const useUpdaterStore = create<UpdaterStoreState>((set) => ({
  ...INITIAL_STATE,
  dismissed: false,

  loadState: async () => {
    try {
      const result = await getHomeOsApi().getUpdaterState()
      if (result.ok) {
        set({ ...result.data })
      }
    } catch {
      // Non-fatal in tests or unpackaged runs
    }
  },

  checkForUpdates: async () => {
    try {
      const result = await getHomeOsApi().checkForUpdates()
      if (result.ok) {
        set({ ...result.data, dismissed: false })
      }
    } catch (error) {
      set({
        status: 'error',
        error: error instanceof Error ? error.message : 'Failed to check for updates.'
      })
    }
  },

  downloadUpdate: async () => {
    try {
      const result = await getHomeOsApi().downloadUpdate()
      if (result.ok) {
        set({ ...result.data, dismissed: false })
      }
    } catch (error) {
      set({
        status: 'error',
        error: error instanceof Error ? error.message : 'Failed to download update.'
      })
    }
  },

  installUpdate: async () => {
    try {
      await getHomeOsApi().installUpdate()
    } catch {
      // quitAndInstall exits app on success
    }
  },

  applyStateEvent: (next) => {
    set({
      ...next,
      ...(next.status === 'available' || next.status === 'downloaded' ? { dismissed: false } : {})
    })
  },

  dismiss: () => set({ dismissed: true })
}))
