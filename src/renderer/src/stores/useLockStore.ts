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
  applyStateEvent: (state: LockScreenPublicState) => void
  clearError: () => void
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
        const state: LockScreenPublicState = {
          isEnabled: get().isEnabled,
          hasPassword: get().hasPassword,
          isLocked: get().isLocked,
          timeoutMs: get().timeoutMs,
          lockOnSuspend: get().lockOnSuspend,
          protectAdminActions: get().protectAdminActions,
          pinPadMode: get().pinPadMode,
          failedAttempts: get().failedAttempts,
          lockoutUntil: get().lockoutUntil
        }
        return {
          unlocked: false,
          state,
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
        state: {
          isEnabled: get().isEnabled,
          hasPassword: get().hasPassword,
          isLocked: get().isLocked,
          timeoutMs: get().timeoutMs,
          lockOnSuspend: get().lockOnSuspend,
          protectAdminActions: get().protectAdminActions,
          pinPadMode: get().pinPadMode,
          failedAttempts: get().failedAttempts,
          lockoutUntil: get().lockoutUntil
        },
        error: message
      }
    }
  },

  verifyPassword: async (password) => {
    try {
      const result = await getHomeOsApi().verifyLockPassword(password)
      if (!result.ok) {
        const state: LockScreenPublicState = {
          isEnabled: get().isEnabled,
          hasPassword: get().hasPassword,
          isLocked: get().isLocked,
          timeoutMs: get().timeoutMs,
          lockOnSuspend: get().lockOnSuspend,
          protectAdminActions: get().protectAdminActions,
          pinPadMode: get().pinPadMode,
          failedAttempts: get().failedAttempts,
          lockoutUntil: get().lockoutUntil
        }
        return {
          unlocked: false,
          state,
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
        state: {
          isEnabled: get().isEnabled,
          hasPassword: get().hasPassword,
          isLocked: get().isLocked,
          timeoutMs: get().timeoutMs,
          lockOnSuspend: get().lockOnSuspend,
          protectAdminActions: get().protectAdminActions,
          pinPadMode: get().pinPadMode,
          failedAttempts: get().failedAttempts,
          lockoutUntil: get().lockoutUntil
        },
        error: message
      }
    }
  },

  applyStateEvent: (nextState) => {
    set({ ...nextState })
  },

  clearError: () => set({ error: null })
}))
