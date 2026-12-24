import { describe, expect, it, vi } from 'vitest'
import { applyVirtualKey, classifyInputType, findEditableTarget } from '@shared/inputEngine'

describe('inputEngine', () => {
  it('classifies text and numeric inputs accurately', () => {
    const text = document.createElement('input')
    text.type = 'text'
    expect(classifyInputType(text)).toBe('text')

    const num = document.createElement('input')
    num.type = 'number'
    expect(classifyInputType(num)).toBe('numeric')

    const tel = document.createElement('input')
    tel.type = 'tel'
    expect(classifyInputType(tel)).toBe('numeric')

    const mode = document.createElement('input')
    mode.setAttribute('inputmode', 'decimal')
    expect(classifyInputType(mode)).toBe('numeric')
  })

  it('ignores readonly, disabled, and non-text inputs in findEditableTarget', () => {
    const readonlyInput = document.createElement('input')
    readonlyInput.readOnly = true
    expect(findEditableTarget(readonlyInput)).toBeNull()

    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    expect(findEditableTarget(checkbox)).toBeNull()

    const editable = document.createElement('input')
    editable.type = 'search'
    expect(findEditableTarget(editable)).toBe(editable)
  })

  it('inserts, replaces selection, backspaces, spaces, and clears text inputs', () => {
    const input = document.createElement('input')
    input.type = 'text'
    document.body.appendChild(input)

    const onInput = vi.fn()
    input.addEventListener('input', onInput)

    applyVirtualKey(input, 'a')
    applyVirtualKey(input, 'b')
    applyVirtualKey(input, 'c')
    expect(input.value).toBe('abc')

    input.setSelectionRange(1, 2)
    applyVirtualKey(input, 'X')
    expect(input.value).toBe('aXc')

    applyVirtualKey(input, '{bksp}')
    expect(input.value).toBe('ac')

    applyVirtualKey(input, '{space}')
    expect(input.value).toBe('a c')

    applyVirtualKey(input, '{clear}')
    expect(input.value).toBe('')
    expect(onInput).toHaveBeenCalled()

    input.remove()
  })

  it('edits <input type="number"> without throwing setSelectionRange errors', () => {
    const num = document.createElement('input')
    num.type = 'number'
    document.body.appendChild(num)

    applyVirtualKey(num, '4')
    applyVirtualKey(num, '2')
    expect(num.value).toBe('42')

    applyVirtualKey(num, '{bksp}')
    expect(num.value).toBe('4')

    num.remove()
  })

  it('inserts newlines in textarea and submits form on Enter for input', () => {
    const area = document.createElement('textarea')
    document.body.appendChild(area)
    applyVirtualKey(area, 'h')
    applyVirtualKey(area, '{enter}')
    applyVirtualKey(area, 'i')
    expect(area.value).toBe('h\ni')
    area.remove()

    const form = document.createElement('form')
    const field = document.createElement('input')
    field.type = 'text'
    form.appendChild(field)
    document.body.appendChild(form)

    const onSubmit = vi.fn((e: Event) => e.preventDefault())
    form.addEventListener('submit', onSubmit)

    applyVirtualKey(field, '{enter}')
    expect(onSubmit).toHaveBeenCalledTimes(1)
    form.remove()
  })
})
