import { useEffect } from 'react'
import { useAppStore } from '@/stores/useAppStore'
import { ShellLayout } from '@/components/layout/ShellLayout'

export function App(): React.JSX.Element {
  const initialize = useAppStore((s) => s.initialize)
  const setFullscreen = useAppStore((s) => s.setFullscreen)

  useEffect(() => {
    void initialize()
    const unsubscribe = window.homeos?.onFullscreenChanged((isFullscreen) => {
      setFullscreen(isFullscreen)
    })
    return () => {
      unsubscribe?.()
    }
  }, [initialize, setFullscreen])

  return <ShellLayout />
}
