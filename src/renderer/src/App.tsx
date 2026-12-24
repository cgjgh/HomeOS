import { useEffect } from 'react'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { ShellLayout } from '@/components/layout/ShellLayout'

export function App(): React.JSX.Element {
  const initialize = useAppStore((s) => s.initialize)
  const setFullscreen = useAppStore((s) => s.setFullscreen)
  const loadServices = useServicesStore((s) => s.loadServices)

  useEffect(() => {
    void initialize()
    void loadServices()
    const unsubscribe = window.homeos?.onFullscreenChanged((isFullscreen) => {
      setFullscreen(isFullscreen)
    })
    return () => {
      unsubscribe?.()
    }
  }, [initialize, loadServices, setFullscreen])

  return <ShellLayout />
}
