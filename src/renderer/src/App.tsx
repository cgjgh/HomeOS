import { useEffect, useRef } from 'react'
import { findServiceById } from '@/lib/servicesFilter'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useViewStore } from '@/stores/useViewStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { useLockStore } from '@/stores/useLockStore'
import { useUpdaterStore } from '@/stores/useUpdaterStore'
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

  useEffect(() => {
    void initialize()
    void loadServices()
    void loadTrustedHosts()
    void refreshPoolStatus()
    void loadLockState()
    void loadUpdaterState()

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

    return () => {
      unsubFullscreen?.()
      unsubMaximized?.()
      unsubViewState?.()
      unsubViewFocus?.()
      unsubViewBlur?.()
      unsubLockState?.()
      unsubUpdaterState?.()
    }
  }, [
    initialize,
    loadServices,
    loadTrustedHosts,
    refreshPoolStatus,
    loadLockState,
    loadUpdaterState,
    setFullscreen,
    setMaximized,
    applyViewStateEvent,
    applyLockStateEvent,
    applyUpdaterStateEvent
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
