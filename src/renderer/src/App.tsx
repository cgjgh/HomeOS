import { useEffect } from 'react'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useViewStore } from '@/stores/useViewStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { useLockStore } from '@/stores/useLockStore'
import { ShellLayout } from '@/components/layout/ShellLayout'

export function App(): React.JSX.Element {
  const initialize = useAppStore((s) => s.initialize)
  const setFullscreen = useAppStore((s) => s.setFullscreen)
  const loadServices = useServicesStore((s) => s.loadServices)
  const applyViewStateEvent = useViewStore((s) => s.applyViewStateEvent)
  const loadTrustedHosts = useViewStore((s) => s.loadTrustedHosts)
  const refreshPoolStatus = useViewStore((s) => s.refreshPoolStatus)
  const loadLockState = useLockStore((s) => s.loadState)
  const applyLockStateEvent = useLockStore((s) => s.applyStateEvent)

  useEffect(() => {
    void initialize()
    void loadServices()
    void loadTrustedHosts()
    void refreshPoolStatus()
    void loadLockState()

    const unsubFullscreen = window.homeos?.onFullscreenChanged((isFullscreen) => {
      setFullscreen(isFullscreen)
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

    return () => {
      unsubFullscreen?.()
      unsubViewState?.()
      unsubViewFocus?.()
      unsubViewBlur?.()
      unsubLockState?.()
    }
  }, [
    initialize,
    loadServices,
    loadTrustedHosts,
    refreshPoolStatus,
    loadLockState,
    setFullscreen,
    applyViewStateEvent,
    applyLockStateEvent
  ])

  return <ShellLayout />
}
