import { create } from 'zustand'
import type {
  LockScreenPublicState,
  UnlockResult,
  UpdateLockSettingsInput
} from '@shared/lockSchemas'
import { getHomeOsApi } from '@/lib/homeosClient'

const DEFAULT_PUBLIC_STATE: LockScreenPublicState = {
  isEnabled: false,
  hasPassword: false,
  isLocked: false,
  timeoutMs: 300_000,
  lockOnSuspend: true,
  protectAdminActions: false,
  adminSessionTimeoutMs: 300_000,
  adminUnlockedUntil: null,
  pinPadMode: false,
  failedAttempts: 0,
  lockoutUntil: null
}

export interface LockStoreState extends LockScreenPublicState {
  initialized: boolean
  loading: boolean
  error: string | null

  loadState: () => Promise<void>
  updateSettings: (
    input: UpdateLockSettingsInput
  ) => Promise<{ ok: boolean; error?: string }>
  lockNow: () => Promise<{ ok: boolean; error?: string }>
  unlock: (password: string) => Promise<UnlockResult>
  verifyPassword: (password: string) => Promise<UnlockResult>
  lockAdmin: () => Promise<{ ok: boolean; error?: string }>
  applyStateEvent: (state: LockScreenPublicState) => void
  clearError: () => void
}

function getPublicStateSnapshot(state: LockStoreState): LockScreenPublicState {
  return {
    isEnabled: state.isEnabled,
    hasPassword: state.hasPassword,
    isLocked: state.isLocked,
    timeoutMs: state.timeoutMs,
    lockOnSuspend: state.lockOnSuspend,
    protectAdminActions: state.protectAdminActions,
    adminSessionTimeoutMs: state.adminSessionTimeoutMs,
    adminUnlockedUntil: state.adminUnlockedUntil,
    pinPadMode: state.pinPadMode,
    failedAttempts: state.failedAttempts,
    lockoutUntil: state.lockoutUntil
  }
}

export const useLockStore = create<LockStoreState>((set, get) => ({
  ...DEFAULT_PUBLIC_STATE,
  initialized: false,
  loading: false,
  error: null,

  loadState: async () => {
    set({ loading: true, error: null })
    try {
      const result = await getHomeOsApi().getLockState()
      if (!result.ok) {
        set({ loading: false, initialized: true, error: result.error.message })
        return
      }
      set({
        ...result.data,
        initialized: true,
        loading: false
      })
    } catch (error) {
      set({
        loading: false,
        initialized: true,
        error: error instanceof Error ? error.message : 'Failed to load lock state'
      })
    }
  },

  updateSettings: async (input) => {
    try {
      const result = await getHomeOsApi().updateLockSettings(input)
      if (!result.ok) {
        set({ error: result.error.message })
        return { ok: false, error: result.error.message }
      }
      set({
        ...result.data,
        error: null
      })
      return { ok: true }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to update lock settings'
      set({ error: message })
      return { ok: false, error: message }
    }
  },

  lockNow: async () => {
    try {
      const result = await getHomeOsApi().lockNow()
      if (!result.ok) {
        set({ error: result.error.message })
        return { ok: false, error: result.error.message }
      }
      set({
        ...result.data,
        error: null
      })
      return { ok: true }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to lock screen'
      set({ error: message })
      return { ok: false, error: message }
    }
  },

  unlock: async (password) => {
    try {
      const result = await getHomeOsApi().unlock(password)
      if (!result.ok) {
        return {
          unlocked: false,
          state: getPublicStateSnapshot(get()),
          error: result.error.message
        }
      }
      set({
        ...result.data.state,
        error: null
      })
      return result.data
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to unlock screen'
      return {
        unlocked: false,
        state: getPublicStateSnapshot(get()),
        error: message
      }
    }
  },

  verifyPassword: async (password) => {
    try {
      const result = await getHomeOsApi().verifyLockPassword(password)
      if (!result.ok) {
        return {
          unlocked: false,
          state: getPublicStateSnapshot(get()),
          error: result.error.message
        }
      }
      set({
        ...result.data.state,
        error: null
      })
      return result.data
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to verify password'
      return {
        unlocked: false,
        state: getPublicStateSnapshot(get()),
        error: message
      }
    }
  },

  lockAdmin: async () => {
    if (typeof window === 'undefined' || !window.homeos) {
      set({ adminUnlockedUntil: null })
      return { ok: true }
    }
    try {
      const result = await getHomeOsApi().lockAdmin()
      if (!result.ok) {
        set({ error: result.error.message })
        return { ok: false, error: result.error.message }
      }
      set({
        ...result.data,
        error: null
      })
      return { ok: true }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to lock admin session'
      set({ error: message })
      return { ok: false, error: message }
    }
  },

  applyStateEvent: (nextState) => {
    set({ ...nextState })
  },

  clearError: () => set({ error: null })
}))
