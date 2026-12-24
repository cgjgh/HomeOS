import { ipcRenderer } from 'electron'
import { VIEW_INPUT_CHANNELS } from '@shared/viewInputChannels'
import {
  applyVirtualKey,
  classifyInputType,
  findEditableTarget,
  findEditableTargetFromEvent,
  getDeepActiveElement
} from '@shared/inputEngine'

let lastFocusedElement: HTMLElement | null = null
let blurTimer: ReturnType<typeof setTimeout> | null = null

function installInputBridge(): void {
  document.addEventListener(
    'focusin',
    (event: FocusEvent) => {
      const target = findEditableTargetFromEvent(event)
      if (!target) return

      if (blurTimer) {
        clearTimeout(blurTimer)
        blurTimer = null
      }

      lastFocusedElement = target
      ipcRenderer.send(VIEW_INPUT_CHANNELS.FOCUS, {
        inputType: classifyInputType(target)
      })
    },
    true
  )

  document.addEventListener(
    'focusout',
    (event: FocusEvent) => {
      const target = findEditableTargetFromEvent(event)
      if (!target) return

      if (blurTimer) {
        clearTimeout(blurTimer)
      }

      blurTimer = setTimeout(() => {
        blurTimer = null
        // When the user taps the shell's virtual keyboard or toolbar, the embedded
        // document loses window focus — keep lastFocusedElement so keystrokes still apply.
        if (!document.hasFocus()) {
          return
        }
        const active = findEditableTarget(getDeepActiveElement(document))
        if (!active) {
          lastFocusedElement = null
          ipcRenderer.send(VIEW_INPUT_CHANNELS.BLUR)
        }
      }, 50)
    },
    true
  )

  window.addEventListener('resize', () => {
    if (lastFocusedElement?.isConnected && getDeepActiveElement(document) === lastFocusedElement) {
      lastFocusedElement.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    }
  })

  ipcRenderer.on(VIEW_INPUT_CHANNELS.KEY, (_event, key: unknown) => {
    if (typeof key !== 'string' || !key) return

    const active = findEditableTarget(getDeepActiveElement(document))
    const target = active ?? (lastFocusedElement?.isConnected ? lastFocusedElement : null)
    if (!target) return

    applyVirtualKey(target, key)
  })
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', installInputBridge, { once: true })
} else {
  installInputBridge()
}
