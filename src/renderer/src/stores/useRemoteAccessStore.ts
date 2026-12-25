import { create } from 'zustand'
import type {
  CreateRemoteTokenInput,
  RemoteAccessPublicState,
  RemoteTokenScope,
  UpdateRemoteAccessConfigInput
} from '@shared/remoteSchemas'
import { getHomeOsApi } from '@/lib/homeosClient'

const DEFAULT_STATE: RemoteAccessPublicState = {
  enabled: false,
  running: false,
  port: 8443,
  boundPort: null,
  bindMode: 'lan',
  urls: [],
  certFingerprint: null,
  lastError: null,
  activePairing: null,
  sessions: [],
  apiTokens: []
}

export interface RevealedApiToken {
  id: string
  label: string
  scope: RemoteTokenScope
  token: string
}

export interface RemoteAccessStoreState extends RemoteAccessPublicState {
  loading: boolean
  busy: boolean
  error: string | null
  lastCreatedToken: RevealedApiToken | null

  loadState: () => Promise<void>
  applyStateEvent: (state: RemoteAccessPublicState) => void
  updateConfig: (input: UpdateRemoteAccessConfigInput) => Promise<boolean>
  startPairing: () => Promise<boolean>
  cancelPairing: () => Promise<boolean>
  revokeSession: (id: string) => Promise<boolean>
  revokeAllSessions: () => Promise<boolean>
  createApiToken: (input: CreateRemoteTokenInput) => Promise<RevealedApiToken | null>
  revokeApiToken: (id: string) => Promise<boolean>
  clearCreatedToken: () => void
  clearError: () => void
}

export const useRemoteAccessStore = create<RemoteAccessStoreState>((set) => ({
  ...DEFAULT_STATE,
  loading: false,
  busy: false,
  error: null,
  lastCreatedToken: null,

  loadState: async () => {
    set({ loading: true, error: null })
    try {
      const res = await getHomeOsApi().getRemoteAccessState()
      if (!res.ok) {
        set({ loading: false, error: res.error.message })
        return
      }
      set({ ...res.data, loading: false, error: null })
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : 'Failed to load remote access state.'
      })
    }
  },

  applyStateEvent: (next) => {
    set({ ...next })
  },

  updateConfig: async (input) => {
    set({ busy: true, error: null })
    try {
      const res = await getHomeOsApi().updateRemoteAccessConfig(input)
      if (!res.ok) {
        set({ busy: false, error: res.error.message })
        return false
      }
      set({ ...res.data, busy: false, error: null })
      return true
    } catch (error) {
      set({
        busy: false,
        error: error instanceof Error ? error.message : 'Failed to update remote access settings.'
      })
      return false
    }
  },

  startPairing: async () => {
    set({ busy: true, error: null })
    try {
      const res = await getHomeOsApi().startRemotePairing()
      if (!res.ok) {
        set({ busy: false, error: res.error.message })
        return false
      }
      set({ ...res.data, busy: false, error: null })
      return true
    } catch (error) {
      set({
        busy: false,
        error: error instanceof Error ? error.message : 'Failed to generate pairing code.'
      })
      return false
    }
  },

  cancelPairing: async () => {
    set({ busy: true, error: null })
    try {
      const res = await getHomeOsApi().cancelRemotePairing()
      if (!res.ok) {
        set({ busy: false, error: res.error.message })
        return false
      }
      set({ ...res.data, busy: false, error: null })
      return true
    } catch (error) {
      set({
        busy: false,
        error: error instanceof Error ? error.message : 'Failed to cancel pairing.'
      })
      return false
    }
  },

  revokeSession: async (id) => {
    set({ busy: true, error: null })
    try {
      const res = await getHomeOsApi().revokeRemoteSession(id)
      if (!res.ok) {
        set({ busy: false, error: res.error.message })
        return false
      }
      set({ ...res.data, busy: false, error: null })
      return true
    } catch (error) {
      set({
        busy: false,
        error: error instanceof Error ? error.message : 'Failed to revoke session.'
      })
      return false
    }
  },

  revokeAllSessions: async () => {
    set({ busy: true, error: null })
    try {
      const res = await getHomeOsApi().revokeAllRemoteSessions()
      if (!res.ok) {
        set({ busy: false, error: res.error.message })
        return false
      }
      set({ ...res.data, busy: false, error: null })
      return true
    } catch (error) {
      set({
        busy: false,
        error: error instanceof Error ? error.message : 'Failed to revoke sessions.'
      })
      return false
    }
  },

  createApiToken: async (input) => {
    set({ busy: true, error: null })
    try {
      const res = await getHomeOsApi().createRemoteApiToken(input)
      if (!res.ok) {
        set({ busy: false, error: res.error.message })
        return null
      }
      const revealed: RevealedApiToken = {
        id: res.data.entry.id,
        label: res.data.entry.label,
        scope: res.data.entry.scope,
        token: res.data.token
      }
      set({ ...res.data.state, busy: false, error: null, lastCreatedToken: revealed })
      return revealed
    } catch (error) {
      set({
        busy: false,
        error: error instanceof Error ? error.message : 'Failed to create API token.'
      })
      return null
    }
  },

  revokeApiToken: async (id) => {
    set({ busy: true, error: null })
    try {
      const res = await getHomeOsApi().revokeRemoteApiToken(id)
      if (!res.ok) {
        set({ busy: false, error: res.error.message })
        return false
      }
      set({ ...res.data, busy: false, error: null })
      return true
    } catch (error) {
      set({
        busy: false,
        error: error instanceof Error ? error.message : 'Failed to revoke API token.'
      })
      return false
    }
  },

  clearCreatedToken: () => set({ lastCreatedToken: null }),
  clearError: () => set({ error: null })
}))
