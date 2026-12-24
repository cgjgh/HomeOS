import { useEffect } from 'react'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useViewStore } from '@/stores/useViewStore'
import { ShellLayout } from '@/components/layout/ShellLayout'

export function App(): React.JSX.Element {
  const initialize = useAppStore((s) => s.initialize)
  const setFullscreen = useAppStore((s) => s.setFullscreen)
  const loadServices = useServicesStore((s) => s.loadServices)
  const applyViewStateEvent = useViewStore((s) => s.applyViewStateEvent)
  const loadTrustedHosts = useViewStore((s) => s.loadTrustedHosts)
  const refreshPoolStatus = useViewStore((s) => s.refreshPoolStatus)

  useEffect(() => {
    void initialize()
    void loadServices()
    void loadTrustedHosts()
    void refreshPoolStatus()

    const unsubFullscreen = window.homeos?.onFullscreenChanged((isFullscreen) => {
      setFullscreen(isFullscreen)
    })
    const unsubViewState = window.homeos?.onViewStateChanged((state) => {
      applyViewStateEvent(state)
    })

    return () => {
      unsubFullscreen?.()
      unsubViewState?.()
    }
  }, [initialize, loadServices, loadTrustedHosts, refreshPoolStatus, setFullscreen, applyViewStateEvent])

  return <ShellLayout />
}
