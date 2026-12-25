import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AutoBrightnessController,
  luxToBrightnessPercent
} from '@main/system/autoBrightnessController'

describe('luxToBrightnessPercent', () => {
  it('maps ambient lux on a clamped logarithmic curve', () => {
    expect(luxToBrightnessPercent(0)).toBe(20)
    expect(luxToBrightnessPercent(1)).toBe(20)
    expect(luxToBrightnessPercent(-5)).toBe(20)
    expect(luxToBrightnessPercent(Number.NaN)).toBe(20)
    expect(luxToBrightnessPercent(5)).toBeGreaterThan(20)
    expect(luxToBrightnessPercent(100)).toBeGreaterThan(luxToBrightnessPercent(5))
    expect(luxToBrightnessPercent(1000)).toBe(100)
    expect(luxToBrightnessPercent(5000)).toBe(100)
  })

  it('respects custom minPercent and maxPercent bounds', () => {
    expect(luxToBrightnessPercent(0, { minPercent: 10, maxPercent: 90 })).toBe(10)
    expect(luxToBrightnessPercent(1000, { minPercent: 10, maxPercent: 90 })).toBe(90)
    expect(luxToBrightnessPercent(100, { minPercent: 10, maxPercent: 90 })).toBe(63)
  })
})

describe('AutoBrightnessController', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('applies brightness immediately on enable, smooths spikes, and enforces hysteresis', async () => {
    let currentLux = 10
    const applyBrightness = vi.fn<(percent: number) => Promise<void>>(async () => undefined)
    const controller = new AutoBrightnessController({
      readAmbientLight: async () => ({ supported: true, lux: currentLux }),
      applyBrightness,
      pollIntervalMs: 1000,
      smoothingAlpha: 0.35,
      hysteresisPercent: 8,
      minPercent: 20,
      maxPercent: 100
    })

    await controller.setEnabled(true)
    expect(controller.isEnabled()).toBe(true)
    expect(applyBrightness).toHaveBeenCalledTimes(1)
    expect(applyBrightness).toHaveBeenLastCalledWith(luxToBrightnessPercent(10))

    // Small fluctuation stays inside hysteresis deadband
    currentLux = 12
    await controller.tick()
    expect(applyBrightness).toHaveBeenCalledTimes(1)

    // Sustained bright shift updates brightness after smoothing crosses hysteresis
    currentLux = 1000
    await controller.tick()
    await controller.tick()
    expect(applyBrightness.mock.calls.length).toBeGreaterThan(1)
    const lastApplied = applyBrightness.mock.calls.at(-1)?.[0]
    expect(lastApplied).toBeGreaterThan(luxToBrightnessPercent(10))

    // Disabling stops interval polling
    const callsBeforeDisable = applyBrightness.mock.calls.length
    await controller.setEnabled(false)
    expect(controller.isEnabled()).toBe(false)
    currentLux = 0
    await vi.advanceTimersByTimeAsync(5000)
    expect(applyBrightness).toHaveBeenCalledTimes(callsBeforeDisable)
  })

  it('handles single-sample spikes without jumping straight to max', async () => {
    let currentLux = 10
    const applyBrightness = vi.fn<(percent: number) => Promise<void>>(async () => undefined)
    const controller = new AutoBrightnessController({
      readAmbientLight: async () => ({ supported: true, lux: currentLux }),
      applyBrightness,
      smoothingAlpha: 0.2,
      hysteresisPercent: 8
    })

    await controller.setEnabled(true)
    const initial = applyBrightness.mock.calls[0][0]

    currentLux = 1000
    await controller.tick()
    const afterSpike = applyBrightness.mock.calls.at(-1)![0]
    expect(afterSpike).toBeGreaterThan(initial)
    expect(afterSpike).toBeLessThan(90)
    controller.dispose()
  })

  it('gracefully ignores unsupported sensors and read errors', async () => {
    const applyBrightness = vi.fn<(percent: number) => Promise<void>>(async () => undefined)
    const onLog = vi.fn()
    const controller = new AutoBrightnessController({
      readAmbientLight: async () => ({ supported: false, lux: null }),
      applyBrightness,
      onLog
    })

    await controller.setEnabled(true)
    expect(applyBrightness).not.toHaveBeenCalled()
    controller.dispose()

    const failing = new AutoBrightnessController({
      readAmbientLight: async () => {
        throw new Error('sensor busy')
      },
      applyBrightness,
      onLog
    })
    await expect(failing.tick()).resolves.toBe(false)
    expect(onLog).toHaveBeenCalledWith('warn', expect.stringContaining('sensor busy'))
    failing.dispose()
  })

  it('pauses polling while paused and resumes cleanly', async () => {
    let currentLux = 100
    const applyBrightness = vi.fn<(percent: number) => Promise<void>>(async () => undefined)
    const controller = new AutoBrightnessController({
      readAmbientLight: async () => ({ supported: true, lux: currentLux }),
      applyBrightness,
      pollIntervalMs: 1000,
      hysteresisPercent: 5
    })

    await controller.setEnabled(true)
    expect(applyBrightness).toHaveBeenCalledTimes(1)

    controller.setPaused(true)
    expect(controller.isPaused()).toBe(true)
    currentLux = 1000
    expect(await controller.tick()).toBe(false)
    await vi.advanceTimersByTimeAsync(5000)
    expect(applyBrightness).toHaveBeenCalledTimes(1)

    controller.setPaused(false)
    expect(controller.isPaused()).toBe(false)
    await Promise.resolve()
    expect(applyBrightness).toHaveBeenCalledTimes(2)
    controller.dispose()
  })
})
