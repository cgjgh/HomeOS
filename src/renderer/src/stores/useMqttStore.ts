import { create } from 'zustand'
import type { MqttPublicState, UpdateMqttConfigInput } from '@shared/mqttSchemas'
import { getHomeOsApi } from '@/lib/homeosClient'

const DEFAULT_MQTT_PUBLIC_STATE: MqttPublicState = {
  enabled: false,
  brokerUrl: '',
  username: '',
  hasPassword: false,
  clientId: '',
  baseTopic: 'homeos',
  discoveryEnabled: true,
  discoveryPrefix: 'homeassistant',
  publishIntervalSec: 30,
  allowPowerCommands: false,
  rejectUnauthorized: true,
  status: 'disabled',
  lastError: null,
  lastConnectedAt: null,
  lastPublishedAt: null,
  deviceId: 'homeos'
}

export interface MqttStoreState extends MqttPublicState {
  loading: boolean
  busy: boolean
  error: string | null

  loadState: () => Promise<void>
  applyStateEvent: (state: MqttPublicState) => void
  updateConfig: (input: UpdateMqttConfigInput) => Promise<boolean>
  publishNow: () => Promise<boolean>
  clearError: () => void
}

export const useMqttStore = create<MqttStoreState>((set) => ({
  ...DEFAULT_MQTT_PUBLIC_STATE,
  loading: false,
  busy: false,
  error: null,

  loadState: async () => {
    set({ loading: true, error: null })
    try {
      const res = await getHomeOsApi().getMqttState()
      if (!res.ok) {
        set({ loading: false, error: res.error.message })
        return
      }
      set({ ...res.data, loading: false, error: null })
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : 'Failed to load MQTT state.'
      })
    }
  },

  applyStateEvent: (next) => set({ ...next }),

  updateConfig: async (input) => {
    set({ busy: true, error: null })
    try {
      const res = await getHomeOsApi().updateMqttConfig(input)
      if (!res.ok) {
        set({ busy: false, error: res.error.message })
        return false
      }
      set({ ...res.data, busy: false, error: null })
      return true
    } catch (error) {
      set({
        busy: false,
        error: error instanceof Error ? error.message : 'Failed to save MQTT settings.'
      })
      return false
    }
  },

  publishNow: async () => {
    set({ busy: true, error: null })
    try {
      const res = await getHomeOsApi().publishMqttNow()
      if (!res.ok) {
        set({ busy: false, error: res.error.message })
        return false
      }
      set({ ...res.data, busy: false, error: null })
      return true
    } catch (error) {
      set({
        busy: false,
        error: error instanceof Error ? error.message : 'Failed to publish MQTT state.'
      })
      return false
    }
  },

  clearError: () => set({ error: null })
}))
