import { useEffect, useRef } from 'react'
import { findServiceById } from '@/lib/servicesFilter'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useViewStore } from '@/stores/useViewStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { useLockStore } from '@/stores/useLockStore'
import { useUpdaterStore } from '@/stores/useUpdaterStore'
import { useWallpaperStore } from '@/stores/useWallpaperStore'
import { useWeatherStore } from '@/stores/useWeatherStore'
import { useRemoteAccessStore } from '@/stores/useRemoteAccessStore'
import { useMqttStore } from '@/stores/useMqttStore'
import { useDisplayPowerStore } from '@/stores/useDisplayPowerStore'
import { ShellLayout } from '@/components/layout/ShellLayout'

export function App(): React.JSX.Element {
  const initialize = useAppStore((s) => s.initialize)
  const appInitialized = useAppStore((s) => s.initialized)
  const startupServiceId = useAppStore((s) => s.settings.startupServiceId)
  const setFullscreen = useAppStore((s) => s.setFullscreen)
  const setMaximized = useAppStore((s) => s.setMaximized)
  const loadServices = useServicesStore((s) => s.loadServices)
  const servicesInitialized = useServicesStore((s) => s.initialized)
  const servicesConfig = useServicesStore((s) => s.config)
  const selectService = useServicesStore((s) => s.selectService)
  const hasAppliedStartupServiceRef = useRef(false)
  const applyViewStateEvent = useViewStore((s) => s.applyViewStateEvent)
  const loadTrustedHosts = useViewStore((s) => s.loadTrustedHosts)
  const refreshPoolStatus = useViewStore((s) => s.refreshPoolStatus)
  const loadLockState = useLockStore((s) => s.loadState)
  const applyLockStateEvent = useLockStore((s) => s.applyStateEvent)
  const loadUpdaterState = useUpdaterStore((s) => s.loadState)
  const applyUpdaterStateEvent = useUpdaterStore((s) => s.applyStateEvent)
  const loadWallpaperState = useWallpaperStore((s) => s.loadState)
  const applyWallpaperStateEvent = useWallpaperStore((s) => s.applyStateEvent)
  const loadWeatherState = useWeatherStore((s) => s.loadState)
  const applyWeatherStateEvent = useWeatherStore((s) => s.applyStateEvent)
  const applyRemoteStateEvent = useRemoteAccessStore((s) => s.applyStateEvent)
  const applyMqttStateEvent = useMqttStore((s) => s.applyStateEvent)
  const loadDisplayPowerState = useDisplayPowerStore((s) => s.loadState)
  const applyDisplayPowerStateEvent = useDisplayPowerStore((s) => s.applyStateEvent)
  const pushRemoteToast = useAppStore((s) => s.pushRemoteToast)
  const dismissRemoteToast = useAppStore((s) => s.dismissRemoteToast)
  const setZenMode = useAppStore((s) => s.setZenMode)

  useEffect(() => {
    void initialize()
    void loadServices()
    void loadTrustedHosts()
    void refreshPoolStatus()
    void loadLockState()
    void loadUpdaterState()
    void loadWallpaperState()
    void loadWeatherState()
    void loadDisplayPowerState()

    const unsubFullscreen = window.homeos?.onFullscreenChanged((isFullscreen) => {
      setFullscreen(isFullscreen)
    })
    const unsubMaximized = window.homeos?.onWindowMaximizedChanged((isMaximized) => {
      setMaximized(isMaximized)
    })
    const unsubViewState = window.homeos?.onViewStateChanged((state) => {
      applyViewStateEvent(state)
    })
    const unsubViewFocus = window.homeos?.onViewInputFocus((evt) => {
      const settings = useAppStore.getState().settings
      if (settings.keyboardShowOnFocus) {
        useKeyboardStore
          .getState()
          .openForView(evt.serviceId, evt.inputType, settings.keyboardAutoNumeric)
      }
    })
    const unsubViewBlur = window.homeos?.onViewInputBlur((evt) => {
      if (!useAppStore.getState().settings.keyboardAutoHideOnBlur) return
      const kb = useKeyboardStore.getState()
      if (kb.targetMode === 'view' && kb.targetServiceId === evt.serviceId) {
        kb.hide()
      }
    })
    const unsubLockState = window.homeos?.onLockStateChanged((state) => {
      applyLockStateEvent(state)
    })
    const unsubUpdaterState = window.homeos?.onUpdaterStateChanged((state) => {
      applyUpdaterStateEvent(state)
    })
    const unsubWallpaperState = window.homeos?.onWallpaperStateChanged((state) => {
      applyWallpaperStateEvent(state)
    })
    const unsubWeatherState = window.homeos?.onWeatherStateChanged((state) => {
      applyWeatherStateEvent(state)
    })
    const unsubRemoteState = window.homeos?.onRemoteAccessStateChanged?.((state) => {
      applyRemoteStateEvent(state)
    })
    const unsubMqttState = window.homeos?.onMqttStateChanged?.((state) => {
      applyMqttStateEvent(state)
    })
    const unsubDisplayPowerState = window.homeos?.onDisplayPowerStateChanged?.((state) => {
      applyDisplayPowerStateEvent(state)
    })
    const unsubRemoteNavigate = window.homeos?.onRemoteNavigate?.((evt) => {
      selectService(evt.serviceId)
      if (evt.serviceId === null) {
        setZenMode(false)
      }
    })
    const toastTimers = new Map<string, number>()
    const unsubRemoteToast = window.homeos?.onRemoteToast?.((toast) => {
      pushRemoteToast(toast)
      const prev = toastTimers.get(toast.id)
      if (prev !== undefined) window.clearTimeout(prev)
      const timer = window.setTimeout(() => {
        toastTimers.delete(toast.id)
        dismissRemoteToast(toast.id)
      }, toast.durationMs)
      toastTimers.set(toast.id, timer)
    })
    const unsubRemoteData = window.homeos?.onRemoteDataChanged?.((evt) => {
      if (evt.scope === 'services' || evt.scope === 'all') {
        void loadServices()
      }
      if (evt.scope === 'settings' || evt.scope === 'all') {
        void initialize()
      }
      if (evt.scope === 'tls' || evt.scope === 'all') {
        void loadTrustedHosts()
      }
      if (evt.scope === 'all') {
        void loadWallpaperState()
        void loadWeatherState()
        void loadDisplayPowerState()
      }
    })

    return () => {
      for (const timer of toastTimers.values()) {
        window.clearTimeout(timer)
      }
      toastTimers.clear()
      unsubFullscreen?.()
      unsubMaximized?.()
      unsubViewState?.()
      unsubViewFocus?.()
      unsubViewBlur?.()
      unsubLockState?.()
      unsubUpdaterState?.()
      unsubWallpaperState?.()
      unsubWeatherState?.()
      unsubRemoteState?.()
      unsubMqttState?.()
      unsubDisplayPowerState?.()
      unsubRemoteNavigate?.()
      unsubRemoteToast?.()
      unsubRemoteData?.()
    }
  }, [
    initialize,
    loadServices,
    loadTrustedHosts,
    refreshPoolStatus,
    loadLockState,
    loadUpdaterState,
    loadWallpaperState,
    loadWeatherState,
    loadDisplayPowerState,
    setFullscreen,
    setMaximized,
    applyViewStateEvent,
    applyLockStateEvent,
    applyUpdaterStateEvent,
    applyWallpaperStateEvent,
    applyWeatherStateEvent,
    applyRemoteStateEvent,
    applyMqttStateEvent,
    applyDisplayPowerStateEvent,
    pushRemoteToast,
    dismissRemoteToast,
    selectService,
    setZenMode
  ])

  useEffect(() => {
    if (!appInitialized || !servicesInitialized || hasAppliedStartupServiceRef.current) return
    hasAppliedStartupServiceRef.current = true
    if (startupServiceId && findServiceById(servicesConfig, startupServiceId)) {
      selectService(startupServiceId)
    }
  }, [appInitialized, servicesInitialized, startupServiceId, servicesConfig, selectService])

  return <ShellLayout />
}
