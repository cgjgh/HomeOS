import { describe, expect, it, vi } from 'vitest'
import {
  buildCursorCss,
  buildReducedMotionCss,
  WindowEffectsController,
  type CssWebContents
} from '@main/window/windowEffects'

function createMockWebContents() {
  let nextId = 1
  const insertCSS = vi.fn<CssWebContents['insertCSS']>(async () => `css-key-${nextId++}`)
  const removeInsertedCSS = vi.fn<CssWebContents['removeInsertedCSS']>(async () => undefined)
  return { insertCSS, removeInsertedCSS }
}

describe('windowEffects', () => {
  it('builds cursor CSS only when cursor is hidden', () => {
    expect(buildCursorCss(true)).toBe('')
    expect(buildCursorCss(false)).toContain('cursor: none !important')
  })

  it('builds reduced-motion CSS only when enabled', () => {
    expect(buildReducedMotionCss(false)).toBe('')
    expect(buildReducedMotionCss(true)).toContain('animation-duration')
  })

  it('removes previous CSS key before inserting a new one (no stacking leak)', async () => {
    const wc = createMockWebContents()
    const controller = new WindowEffectsController()

    await controller.applyCursor(wc, false)
    expect(wc.insertCSS).toHaveBeenCalledTimes(1)
    expect(wc.removeInsertedCSS).toHaveBeenCalledTimes(0)

    await controller.applyCursor(wc, false)
    expect(wc.removeInsertedCSS).toHaveBeenCalledWith('css-key-1')
    expect(wc.insertCSS).toHaveBeenCalledTimes(2)

    await controller.applyCursor(wc, true)
    expect(wc.removeInsertedCSS).toHaveBeenCalledWith('css-key-2')
    expect(wc.insertCSS).toHaveBeenCalledTimes(2)
  })

  it('tracks cursor and motion keys independently', async () => {
    const wc = createMockWebContents()
    const controller = new WindowEffectsController()

    await controller.applyAll(wc, { showCursor: false, reducedMotion: true })
    expect(wc.insertCSS).toHaveBeenCalledTimes(2)

    await controller.applyReducedMotion(wc, false)
    expect(wc.removeInsertedCSS).toHaveBeenCalledTimes(1)
    expect(wc.removeInsertedCSS).toHaveBeenCalledWith('css-key-2')
  })
})
