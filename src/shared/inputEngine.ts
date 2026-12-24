// Pure DOM input helpers shared between the renderer shell, the sandboxed
// WebContentsView input preload, and JSDOM unit tests. Zero Node/Electron imports.

export const TEXT_INPUT_SELECTOR =
  'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="range"]):not([type="color"]):not([type="hidden"]):not([type="image"]):not([readonly]):not([disabled]), textarea:not([readonly]):not([disabled]), [contenteditable="true"]:not([contenteditable="false"])'

const SELECTION_INPUT_TYPES = new Set(['text', 'search', 'password', 'url', 'tel'])

export function findEditableTarget(node: EventTarget | null): HTMLElement | null {
  if (!node || typeof Element === 'undefined') return null
  if (!(node instanceof Element)) return null
  return node.closest<HTMLElement>(TEXT_INPUT_SELECTOR)
}

export function getDeepActiveElement(root?: Document | ShadowRoot): Element | null {
  if (typeof document === 'undefined' && !root) return null
  let active: Element | null = (root ?? document).activeElement
  while (active && active.shadowRoot && active.shadowRoot.activeElement) {
    active = active.shadowRoot.activeElement
  }
  return active
}

export function findEditableTargetFromEvent(event: Event): HTMLElement | null {
  if (typeof event.composedPath === 'function') {
    const path = event.composedPath()
    for (const node of path) {
      if (typeof Element !== 'undefined' && node instanceof Element) {
        const match = findEditableTarget(node)
        if (match) return match
      }
    }
  }
  return findEditableTarget(event.target)
}

export function classifyInputType(el: HTMLElement): 'text' | 'numeric' {
  if (el.tagName === 'INPUT') {
    const input = el as HTMLInputElement
    const type = (input.getAttribute('type') || input.type || 'text').toLowerCase()
    const inputMode = (input.getAttribute('inputmode') || '').toLowerCase()
    if (
      type === 'number' ||
      type === 'tel' ||
      inputMode === 'numeric' ||
      inputMode === 'decimal' ||
      inputMode === 'tel'
    ) {
      return 'numeric'
    }
  }
  return 'text'
}

export function supportsSelection(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (el.tagName === 'TEXTAREA') return true
  const type = (el.getAttribute('type') || el.type || 'text').toLowerCase()
  return SELECTION_INPUT_TYPES.has(type)
}

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value')
  if (descriptor?.set) {
    descriptor.set.call(el, value)
  } else {
    el.value = value
  }
}

function getSelectionRange(el: HTMLInputElement | HTMLTextAreaElement): [number, number] {
  if (!supportsSelection(el)) {
    const len = el.value.length
    return [len, len]
  }
  try {
    const start = el.selectionStart ?? el.value.length
    const end = el.selectionEnd ?? start
    return [start, end]
  } catch {
    const len = el.value.length
    return [len, len]
  }
}

function setSelectionSafe(el: HTMLInputElement | HTMLTextAreaElement, pos: number): void {
  if (!supportsSelection(el)) return
  try {
    el.setSelectionRange(pos, pos)
  } catch {
    // Some browsers throw on unsupported input types
  }
}

function dispatchInputEvents(el: HTMLElement): void {
  el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }))
}

export function applyVirtualKey(el: HTMLElement, key: string): boolean {
  if (!el || !el.isConnected) return false

  if (el.isContentEditable) {
    el.focus()
    if (key === '{bksp}') {
      document.execCommand('delete', false, undefined)
    } else if (key === '{space}') {
      document.execCommand('insertText', false, ' ')
    } else if (key === '{enter}') {
      document.execCommand('insertLineBreak', false, undefined)
    } else if (key === '{tab}') {
      document.execCommand('insertText', false, '\t')
    } else if (key === '{clear}') {
      el.textContent = ''
    } else if (key && !(key.startsWith('{') && key.endsWith('}'))) {
      document.execCommand('insertText', false, key)
    } else {
      return false
    }
    dispatchInputEvents(el)
    return true
  }

  if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') {
    return false
  }

  const input = el as HTMLInputElement | HTMLTextAreaElement
  const current = input.value
  const [start, end] = getSelectionRange(input)

  if (key === '{bksp}') {
    if (start === end && start > 0) {
      const next = current.slice(0, start - 1) + current.slice(end)
      setNativeValue(input, next)
      setSelectionSafe(input, start - 1)
    } else if (start < end) {
      const next = current.slice(0, start) + current.slice(end)
      setNativeValue(input, next)
      setSelectionSafe(input, start)
    } else if (!supportsSelection(input) && current.length > 0) {
      setNativeValue(input, current.slice(0, -1))
    }
    dispatchInputEvents(input)
    input.focus()
    return true
  }

  if (key === '{clear}') {
    setNativeValue(input, '')
    setSelectionSafe(input, 0)
    dispatchInputEvents(input)
    input.focus()
    return true
  }

  if (key === '{space}') {
    const next = current.slice(0, start) + ' ' + current.slice(end)
    setNativeValue(input, next)
    setSelectionSafe(input, start + 1)
    dispatchInputEvents(input)
    input.focus()
    return true
  }

  if (key === '{tab}') {
    if (input.tagName === 'TEXTAREA') {
      const next = current.slice(0, start) + '\t' + current.slice(end)
      setNativeValue(input, next)
      setSelectionSafe(input, start + 1)
      dispatchInputEvents(input)
      input.focus()
      return true
    }
    return false
  }

  if (key === '{enter}') {
    if (input.tagName === 'TEXTAREA') {
      const next = current.slice(0, start) + '\n' + current.slice(end)
      setNativeValue(input, next)
      setSelectionSafe(input, start + 1)
      dispatchInputEvents(input)
      input.focus()
      return true
    }

    const downEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      bubbles: true,
      cancelable: true
    })
    const pressEvent = new KeyboardEvent('keypress', {
      key: 'Enter',
      code: 'Enter',
      bubbles: true,
      cancelable: true
    })
    input.dispatchEvent(downEvent)
    const cancelled = downEvent.defaultPrevented || !input.dispatchEvent(pressEvent)
    input.dispatchEvent(new Event('change', { bubbles: true }))
    input.dispatchEvent(
      new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true })
    )

    if (!cancelled && input instanceof HTMLInputElement && input.form) {
      if (typeof input.form.requestSubmit === 'function') {
        input.form.requestSubmit()
      } else {
        input.form.submit()
      }
    }
    return true
  }

  if (key && !(key.startsWith('{') && key.endsWith('}'))) {
    const next = current.slice(0, start) + key + current.slice(end)
    setNativeValue(input, next)
    setSelectionSafe(input, start + key.length)
    dispatchInputEvents(input)
    input.focus()
    return true
  }

  return false
}
