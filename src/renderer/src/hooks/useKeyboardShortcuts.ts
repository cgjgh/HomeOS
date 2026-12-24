import { useEffect } from 'react'
import { useAppStore } from '@/stores/useAppStore'
import { useLockStore } from '@/stores/useLockStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useViewStore } from '@/stores/useViewStore'

export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (useLockStore.getState().isLocked) return

      const app = useAppStore.getState()
      const services = useServicesStore.getState()
      const hasModifier = event.ctrlKey || event.metaKey

      if (hasModifier && !event.altKey) {
        const key = event.key.toLowerCase()
        if (key === 'h') {
          event.preventDefault()
          services.selectService(null)
          app.setZenMode(false)
          return
        }
        if (key === 'b') {
          event.preventDefault()
          void app.toggleSidebar()
          return
        }
        if (key === 'f') {
          event.preventDefault()
          void app.toggleFullscreen()
          return
        }
        if (key === 'r') {
          event.preventDefault()
          if (services.activeServiceId) {
            void useViewStore.getState().navigateView(services.activeServiceId, 'reload')
          } else {
            void window.homeos?.reload()
          }
          return
        }
      }

      if (event.key === 'Escape') {
        if (app.zenMode) {
          event.preventDefault()
          app.setZenMode(false)
          return
        }
        if (
          app.activeDialog === null &&
          app.pendingProtectedDialog === null &&
          app.pendingProtectedAction === null &&
          app.searchQuery
        ) {
          event.preventDefault()
          app.setSearchQuery('')
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [])
}
