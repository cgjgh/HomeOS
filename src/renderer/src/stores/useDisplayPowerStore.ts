import { create } from 'zustand'
import {
  DEFAULT_DISPLAY_POWER_CONFIG,
  type DisplayPowerPublicState,
  type UpdateDisplayPowerConfigInput
} from '@shared/displayPowerSchemas'

const INITIAL_STATE: DisplayPowerPublicState = {
  ...DEFAULT_DISPLAY_POWER_CONFIG,
  stage: 'active',
  inNightSchedule: false,
  nightWakeOverride: false,
  softwareDimOpacity: 0,
  restoreBrightnessPercent: null
}

interface DisplayPowerStoreState extends DisplayPowerPublicState {
  loading: boolean
  error: string | null
  loadState: () => Promise<void>
  applyStateEvent: (state: DisplayPowerPublicState) => void
  updateConfig: (input: UpdateDisplayPowerConfigInput) => Promise<boolean>
  wake: () => Promise<boolean>
  startScreensaver: () => Promise<boolean>
  clearError: () => void
}

export const useDisplayPowerStore = create<DisplayPowerStoreState>((set) => ({
  ...INITIAL_STATE,
  loading: false,
  error: null,

  loadState: async () => {
    if (!window.homeos?.getDisplayPowerState) return
    set({ loading: true, error: null })
    try {
      const res = await window.homeos.getDisplayPowerState()
      if (res.ok) {
        set({ ...res.data, loading: false, error: null })
      } else {
        set({ loading: false, error: res.error.message })
      }
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to load display power state.'
      })
    }
  },

  applyStateEvent: (state) => {
    set({ ...state, error: null })
  },

  updateConfig: async (input) => {
    if (!window.homeos?.updateDisplayPowerConfig) return false
    set({ error: null })
    try {
      const res = await window.homeos.updateDisplayPowerConfig(input)
      if (!res.ok) {
        set({ error: res.error.message })
        return false
      }
      set({ ...res.data, error: null })
      return true
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to save display power settings.'
      })
      return false
    }
  },

  wake: async () => {
    if (!window.homeos?.wakeDisplay) return false
    try {
      const res = await window.homeos.wakeDisplay()
      if (!res.ok) {
        set({ error: res.error.message })
        return false
      }
      set({ ...res.data, error: null })
      return true
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to wake display.' })
      return false
    }
  },

  startScreensaver: async () => {
    if (!window.homeos?.startScreensaver) return false
    try {
      const res = await window.homeos.startScreensaver()
      if (!res.ok) {
        set({ error: res.error.message })
        return false
      }
      set({ ...res.data, error: null })
      return true
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to start screensaver.' })
      return false
    }
  },

  clearError: () => set({ error: null })
}))
