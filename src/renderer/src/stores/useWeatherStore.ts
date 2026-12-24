import { create } from 'zustand'
import {
  DEFAULT_WEATHER_CONFIG,
  type UpdateWeatherConfigInput,
  type WeatherLocation,
  type WeatherPublicState
} from '@shared/weatherSchemas'
import { getHomeOsApi } from '@/lib/homeosClient'

export const INITIAL_WEATHER_STATE: WeatherPublicState = {
  ...DEFAULT_WEATHER_CONFIG,
  refreshing: false
}

export interface WeatherStoreState extends WeatherPublicState {
  initialized: boolean
  loading: boolean
  searching: boolean
  detecting: boolean
  searchResults: WeatherLocation[]
  error: string | null

  loadState: () => Promise<void>
  updateConfig: (input: UpdateWeatherConfigInput) => Promise<boolean>
  refresh: () => Promise<boolean>
  searchLocations: (query: string) => Promise<WeatherLocation[]>
  clearSearchResults: () => void
  detectLocation: () => Promise<WeatherLocation | null>
  selectLocation: (location: WeatherLocation) => Promise<boolean>
  applyStateEvent: (state: WeatherPublicState) => void
  clearError: () => void
}

let latestSearchRequestId = 0

function pickPublicState(state: WeatherPublicState): WeatherPublicState {
  return {
    enabled: state.enabled,
    location: state.location,
    unitSystem: state.unitSystem,
    refreshInterval: state.refreshInterval,
    showOnDashboard: state.showOnDashboard,
    showInTopBar: state.showInTopBar,
    showOnLockScreen: state.showOnLockScreen,
    lastSnapshot: state.lastSnapshot,
    lastError: state.lastError,
    refreshing: state.refreshing
  }
}

export const useWeatherStore = create<WeatherStoreState>((set, get) => ({
  ...INITIAL_WEATHER_STATE,
  initialized: false,
  loading: false,
  searching: false,
  detecting: false,
  searchResults: [],
  error: null,

  loadState: async () => {
    set({ loading: true, error: null })
    try {
      const result = await getHomeOsApi().getWeatherState()
      if (!result.ok) {
        set({ loading: false, initialized: true, error: result.error.message })
        return
      }
      set({
        ...pickPublicState(result.data),
        initialized: true,
        loading: false
      })
    } catch (error) {
      set({
        loading: false,
        initialized: true,
        error: error instanceof Error ? error.message : 'Failed to load weather state'
      })
    }
  },

  updateConfig: async (input) => {
    try {
      const result = await getHomeOsApi().updateWeatherConfig(input)
      if (!result.ok) {
        set({ error: result.error.message })
        return false
      }
      set({
        ...pickPublicState(result.data),
        error: null
      })
      return true
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to update weather settings'
      })
      return false
    }
  },

  refresh: async () => {
    try {
      const result = await getHomeOsApi().refreshWeather()
      if (!result.ok) {
        set({ error: result.error.message })
        return false
      }
      set({
        ...pickPublicState(result.data),
        error: null
      })
      return !result.data.lastError
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to refresh weather'
      })
      return false
    }
  },

  searchLocations: async (query) => {
    const requestId = ++latestSearchRequestId
    set({ searching: true, error: null })
    try {
      const result = await getHomeOsApi().searchWeatherLocations(query)
      if (requestId !== latestSearchRequestId) {
        return []
      }
      if (!result.ok) {
        set({ searching: false, searchResults: [], error: result.error.message })
        return []
      }
      set({ searching: false, searchResults: result.data, error: null })
      return result.data
    } catch (error) {
      if (requestId !== latestSearchRequestId) {
        return []
      }
      set({
        searching: false,
        searchResults: [],
        error: error instanceof Error ? error.message : 'Failed to search locations'
      })
      return []
    }
  },

  clearSearchResults: () => {
    latestSearchRequestId += 1
    set({ searchResults: [], searching: false })
  },

  detectLocation: async () => {
    set({ detecting: true, error: null })
    try {
      const result = await getHomeOsApi().detectWeatherLocation()
      if (!result.ok) {
        set({ detecting: false, error: result.error.message })
        return null
      }
      set({ detecting: false, error: null })
      return result.data
    } catch (error) {
      set({
        detecting: false,
        error: error instanceof Error ? error.message : 'Failed to detect location'
      })
      return null
    }
  },

  selectLocation: async (location) => {
    get().clearSearchResults()
    const saved = await get().updateConfig({ enabled: true, location })
    if (!saved) return false
    get().clearSearchResults()
    return get().refresh()
  },

  applyStateEvent: (next) => {
    set(pickPublicState(next))
  },

  clearError: () => set({ error: null })
}))
