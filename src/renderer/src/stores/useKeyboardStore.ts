import { create } from 'zustand'
import type { KeyboardInputType, KeyboardLayout } from '@shared/keyboardSchemas'
import { applyVirtualKey, findEditableTarget } from '@shared/inputEngine'
import { getHomeOsApi } from '@/lib/homeosClient'

export type KeyboardTargetMode = 'shell' | 'view' | null

export interface KeyboardState {
  visible: boolean
  targetMode: KeyboardTargetMode
  targetServiceId: string | null
  inputType: KeyboardInputType
  layout: KeyboardLayout
  capsLock: boolean

  openForShell: (inputType: KeyboardInputType, autoNumeric: boolean) => void
  openForView: (serviceId: string, inputType: KeyboardInputType, autoNumeric: boolean) => void
  toggleManual: () => void
  hide: () => void
  setLayout: (layout: KeyboardLayout) => void
  toggleShift: () => void
  pressKey: (key: string, shellTarget: HTMLElement | null) => Promise<void>
}

const NON_CHAR_KEYS = new Set(['{bksp}', '{space}', '{enter}', '{tab}', '{clear}'])

// Non-reactive module reference so floating VirtualKeyboard instances inside
// Radix Dialog portals share the last focused shell input with ShellLayout.
let lastShellTarget: HTMLElement | null = null

export function setLastShellTarget(el: HTMLElement | null): void {
  lastShellTarget = el
}

export function getLastShellTarget(): HTMLElement | null {
  return lastShellTarget
}

export const useKeyboardStore = create<KeyboardState>((set, get) => ({
  visible: false,
  targetMode: null,
  targetServiceId: null,
  inputType: 'text',
  layout: 'default',
  capsLock: false,

  openForShell: (inputType, autoNumeric) => {
    const nextLayout: KeyboardLayout =
      autoNumeric && inputType === 'numeric' ? 'numeric' : 'default'
    set({
      visible: true,
      targetMode: 'shell',
      targetServiceId: null,
      inputType,
      layout: nextLayout,
      capsLock: false
    })
  },

  openForView: (serviceId, inputType, autoNumeric) => {
    const nextLayout: KeyboardLayout =
      autoNumeric && inputType === 'numeric' ? 'numeric' : 'default'
    set({
      visible: true,
      targetMode: 'view',
      targetServiceId: serviceId,
      inputType,
      layout: nextLayout,
      capsLock: false
    })
  },

  toggleManual: () => {
    const { visible } = get()
    if (visible) {
      get().hide()
    } else {
      set({
        visible: true,
        targetMode: get().targetMode ?? 'shell',
        inputType: 'text',
        layout: 'default',
        capsLock: false
      })
    }
  },

  hide: () => {
    set({
      visible: false,
      capsLock: false
    })
  },

  setLayout: (layout) => {
    set({
      layout,
      capsLock: layout === 'shift' ? get().capsLock : false
    })
  },

  toggleShift: () => {
    const { layout, capsLock } = get()
    if (layout === 'shift' && !capsLock) {
      set({ layout: 'shift', capsLock: true })
    } else if (layout === 'shift' && capsLock) {
      set({ layout: 'default', capsLock: false })
    } else {
      set({ layout: 'shift', capsLock: false })
    }
  },

  pressKey: async (key, shellTarget) => {
    if (key === '{shift}') {
      get().toggleShift()
      return
    }
    if (key === '{symbols}') {
      set({ layout: 'symbols', capsLock: false })
      return
    }
    if (key === '{abc}') {
      set({ layout: 'default', capsLock: false })
      return
    }
    if (key === '{num}') {
      set({ layout: 'numeric', capsLock: false })
      return
    }
    if (key === '{hide}') {
      get().hide()
      return
    }

    const { targetMode, targetServiceId, layout, capsLock } = get()

    if (targetMode === 'view' && targetServiceId) {
      try {
        await getHomeOsApi().sendKeyToView(targetServiceId, key)
      } catch {
        // Ignore transient send failures if view was closed mid-keystroke
      }
    } else {
      const active = findEditableTarget(document.activeElement)
      const target = active ?? (shellTarget?.isConnected ? shellTarget : null)
      if (target) {
        applyVirtualKey(target, key)
      }
    }

    if (layout === 'shift' && !capsLock && !NON_CHAR_KEYS.has(key)) {
      set({ layout: 'default' })
    }
  }
}))
