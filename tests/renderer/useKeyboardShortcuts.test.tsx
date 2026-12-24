import { act, fireEvent, render } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { useAppStore } from '@/stores/useAppStore'
import { useLockStore } from '@/stores/useLockStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { createMockHomeOsApi } from './mockApi'

function ShortcutHost(): null {
  useKeyboardShortcuts()
  return null
}

describe('useKeyboardShortcuts', () => {
  beforeEach(() => {
    useAppStore.setState({
      settings: { ...DEFAULT_APP_SETTINGS },
      searchQuery: '',
      zenMode: false,
      activeDialog: null,
      pendingProtectedDialog: null
    })
    useServicesStore.setState({ activeServiceId: 'plex' })
    useLockStore.setState({ isLocked: false })
  })

  it('handles Ctrl+H, Ctrl+B, Ctrl+F, Ctrl+R, and Escape', async () => {
    const api = createMockHomeOsApi()
    render(<ShortcutHost />)

    fireEvent.keyDown(window, { key: 'r', ctrlKey: true })
    expect(api.navigateView).toHaveBeenCalledWith('plex', 'reload')

    fireEvent.keyDown(window, { key: 'b', ctrlKey: true })
    expect(api.updateSettings).toHaveBeenCalledWith({ sidebarCollapsed: true })

    fireEvent.keyDown(window, { key: 'f', ctrlKey: true })
    expect(api.toggleFullscreen).toHaveBeenCalledTimes(1)

    act(() => {
      useAppStore.setState({ zenMode: true })
    })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(useAppStore.getState().zenMode).toBe(false)

    act(() => {
      useAppStore.setState({ zenMode: true })
    })
    fireEvent.keyDown(window, { key: 'h', ctrlKey: true })
    expect(useServicesStore.getState().activeServiceId).toBeNull()
    expect(useAppStore.getState().zenMode).toBe(false)

    act(() => {
      useAppStore.setState({ searchQuery: 'grafana' })
    })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(useAppStore.getState().searchQuery).toBe('')
  })

  it('ignores shortcuts while lock screen is active', () => {
    const api = createMockHomeOsApi()
    useLockStore.setState({ isLocked: true })
    render(<ShortcutHost />)

    fireEvent.keyDown(window, { key: 'h', ctrlKey: true })
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true })
    fireEvent.keyDown(window, { key: 'f', ctrlKey: true })
    fireEvent.keyDown(window, { key: 'r', ctrlKey: true })

    expect(useServicesStore.getState().activeServiceId).toBe('plex')
    expect(api.updateSettings).not.toHaveBeenCalled()
    expect(api.toggleFullscreen).not.toHaveBeenCalled()
    expect(api.navigateView).not.toHaveBeenCalled()
  })
})
