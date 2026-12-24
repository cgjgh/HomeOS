import { beforeEach, describe, expect, it } from 'vitest'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { createMockHomeOsApi } from './mockApi'

describe('useKeyboardStore', () => {
  beforeEach(() => {
    useKeyboardStore.setState({
      visible: false,
      targetMode: null,
      targetServiceId: null,
      inputType: 'text',
      layout: 'default',
      capsLock: false
    })
  })

  it('opens in numeric layout only when autoNumeric is enabled', () => {
    useKeyboardStore.getState().openForShell('numeric', true)
    expect(useKeyboardStore.getState().visible).toBe(true)
    expect(useKeyboardStore.getState().layout).toBe('numeric')

    useKeyboardStore.getState().openForShell('numeric', false)
    expect(useKeyboardStore.getState().layout).toBe('default')
  })

  it('cycles Shift -> CapsLock -> Default and auto-releases single Shift after char', async () => {
    createMockHomeOsApi()
    useKeyboardStore.getState().openForView('plc', 'text', true)

    useKeyboardStore.getState().toggleShift()
    expect(useKeyboardStore.getState().layout).toBe('shift')
    expect(useKeyboardStore.getState().capsLock).toBe(false)

    // Typing one character releases single Shift back to default
    await useKeyboardStore.getState().pressKey('A', null)
    expect(useKeyboardStore.getState().layout).toBe('default')

    // Double Shift engages Caps Lock until pressed again
    useKeyboardStore.getState().toggleShift()
    useKeyboardStore.getState().toggleShift()
    expect(useKeyboardStore.getState().capsLock).toBe(true)

    await useKeyboardStore.getState().pressKey('B', null)
    expect(useKeyboardStore.getState().layout).toBe('shift')
    expect(useKeyboardStore.getState().capsLock).toBe(true)

    useKeyboardStore.getState().toggleShift()
    expect(useKeyboardStore.getState().layout).toBe('default')
    expect(useKeyboardStore.getState().capsLock).toBe(false)
  })

  it('routes keys to sendKeyToView when targeting an embedded WebContentsView', async () => {
    const api = createMockHomeOsApi()
    useKeyboardStore.getState().openForView('node-red', 'text', true)

    await useKeyboardStore.getState().pressKey('z', null)
    expect(api.sendKeyToView).toHaveBeenCalledWith('node-red', 'z')
  })

  it('switches layouts and hides cleanly', async () => {
    useKeyboardStore.getState().openForShell('text', true)

    await useKeyboardStore.getState().pressKey('{symbols}', null)
    expect(useKeyboardStore.getState().layout).toBe('symbols')

    await useKeyboardStore.getState().pressKey('{num}', null)
    expect(useKeyboardStore.getState().layout).toBe('numeric')

    await useKeyboardStore.getState().pressKey('{abc}', null)
    expect(useKeyboardStore.getState().layout).toBe('default')

    await useKeyboardStore.getState().pressKey('{hide}', null)
    expect(useKeyboardStore.getState().visible).toBe(false)
  })
})
