import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isWithinNightSchedule } from '@shared/displayPowerSchemas'
import { DisplayPowerController } from '@main/system/displayPowerController'

function makeLocalDate(hour: number, minute: number): Date {
  return new Date(2026, 11, 24, hour, minute, 0, 0)
}

describe('isWithinNightSchedule', () => {
  it('handles overnight windows wrapping past midnight', () => {
    expect(isWithinNightSchedule(makeLocalDate(22, 59), '23:00', '07:00')).toBe(false)
    expect(isWithinNightSchedule(makeLocalDate(23, 0), '23:00', '07:00')).toBe(true)
    expect(isWithinNightSchedule(makeLocalDate(2, 30), '23:00', '07:00')).toBe(true)
    expect(isWithinNightSchedule(makeLocalDate(6, 59), '23:00', '07:00')).toBe(true)
    expect(isWithinNightSchedule(makeLocalDate(7, 0), '23:00', '07:00')).toBe(false)
  })

  it('handles same-day windows and ignores equal or invalid times', () => {
    expect(isWithinNightSchedule(makeLocalDate(12, 59), '13:00', '15:00')).toBe(false)
    expect(isWithinNightSchedule(makeLocalDate(13, 0), '13:00', '15:00')).toBe(true)
    expect(isWithinNightSchedule(makeLocalDate(14, 59), '13:00', '15:00')).toBe(true)
    expect(isWithinNightSchedule(makeLocalDate(15, 0), '13:00', '15:00')).toBe(false)
    expect(isWithinNightSchedule(makeLocalDate(12, 0), '12:00', '12:00')).toBe(false)
    expect(isWithinNightSchedule(makeLocalDate(12, 0), 'bad', '07:00')).toBe(false)
  })
})

describe('DisplayPowerController', () => {
  let tempDir: string
  let nowMs: number
  let hwBrightness: number
  let hwSupported: boolean
  let autoEnabled: boolean
  let autoPaused: boolean
  let systemAdapter: {
    getHardwareState: ReturnType<typeof vi.fn>
    setBrightness: ReturnType<typeof vi.fn>
    blankScreen: ReturnType<typeof vi.fn>
    wakeScreen: ReturnType<typeof vi.fn>
  }
  let autoBrightnessController: {
    isEnabled: ReturnType<typeof vi.fn>
    setPaused: ReturnType<typeof vi.fn>
  }
  let controller: DisplayPowerController

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-dp-'))
    nowMs = makeLocalDate(12, 0).getTime()
    hwBrightness = 80
    hwSupported = true
    autoEnabled = false
    autoPaused = false

    systemAdapter = {
      getHardwareState: vi.fn(async () => ({
        brightness: { supported: hwSupported, percent: hwSupported ? hwBrightness : null },
        ambientLight: { supported: false, lux: null },
        volume: { supported: false, percent: null, muted: false },
        blankSupported: true
      })),
      setBrightness: vi.fn(async (percent: number) => {
        hwBrightness = percent
        return {
          brightness: { supported: hwSupported, percent: hwSupported ? hwBrightness : null },
          ambientLight: { supported: false, lux: null },
          volume: { supported: false, percent: null, muted: false },
          blankSupported: true
        }
      }),
      blankScreen: vi.fn(async () => ({ dryRun: true, message: 'blanked' })),
      wakeScreen: vi.fn(async () => ({ dryRun: true, message: 'woken' }))
    }

    autoBrightnessController = {
      isEnabled: vi.fn(() => autoEnabled),
      setPaused: vi.fn((paused: boolean) => {
        autoPaused = paused
      })
    }

    controller = new DisplayPowerController({
      userDataDir: tempDir,
      systemAdapter: systemAdapter as never,
      autoBrightnessController: autoBrightnessController as never,
      useSystemIdleTime: false,
      now: () => nowMs,
      pollIntervalMs: 60_000
    })
    controller.load()
  })

  afterEach(() => {
    controller.dispose()
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })

  it('progresses through dim -> screensaver -> blanked and restores brightness on wake', async () => {
    await controller.updateConfig({
      enabled: true,
      dimAfterMs: 60_000,
      dimBrightnessPercent: 25,
      screensaverAfterMs: 120_000,
      blankAfterMs: 240_000
    })
    expect(controller.getPublicState().stage).toBe('active')

    nowMs += 60_000
    await controller.evaluate()
    expect(controller.getPublicState().stage).toBe('dimmed')
    expect(controller.getPublicState().restoreBrightnessPercent).toBe(80)
    expect(systemAdapter.setBrightness).toHaveBeenCalledWith(25)
    expect(autoBrightnessController.setPaused).toHaveBeenCalledWith(true)

    nowMs += 60_000
    await controller.evaluate()
    expect(controller.getPublicState().stage).toBe('screensaver')

    nowMs += 120_000
    await controller.evaluate()
    expect(controller.getPublicState().stage).toBe('blanked')
    expect(systemAdapter.blankScreen).toHaveBeenCalledTimes(1)

    await controller.wake()
    expect(controller.getPublicState().stage).toBe('active')
    expect(systemAdapter.wakeScreen).toHaveBeenCalledTimes(1)
    expect(hwBrightness).toBe(80)
  })

  it('resumes auto-brightness instead of overriding brightness on wake', async () => {
    autoEnabled = true
    await controller.updateConfig({
      enabled: true,
      dimAfterMs: 10_000,
      screensaverAfterMs: 0,
      blankAfterMs: 0
    })

    nowMs += 10_000
    await controller.evaluate()
    expect(controller.getPublicState().stage).toBe('dimmed')
    expect(autoPaused).toBe(true)

    await controller.wake()
    expect(controller.getPublicState().stage).toBe('active')
    expect(autoPaused).toBe(false)
    expect(autoBrightnessController.setPaused).toHaveBeenLastCalledWith(false)
  })

  it('uses software dim opacity when hardware backlight is unsupported', async () => {
    hwSupported = false
    await controller.updateConfig({
      enabled: true,
      dimAfterMs: 10_000,
      dimBrightnessPercent: 20,
      screensaverAfterMs: 0,
      blankAfterMs: 0
    })

    nowMs += 10_000
    await controller.evaluate()
    expect(controller.getPublicState().stage).toBe('dimmed')
    expect(controller.getPublicState().softwareDimOpacity).toBeGreaterThan(0)
    expect(systemAdapter.setBrightness).not.toHaveBeenCalled()

    await controller.wake()
    expect(controller.getPublicState().softwareDimOpacity).toBe(0)
  })

  it('enters night schedule, allows wake override until idle, and wakes automatically in morning', async () => {
    nowMs = makeLocalDate(22, 59).getTime()
    await controller.updateConfig({
      enabled: false,
      nightScheduleEnabled: true,
      nightStartTime: '23:00',
      nightEndTime: '07:00',
      nightAction: 'blank'
    })
    expect(controller.getPublicState().inNightSchedule).toBe(false)
    expect(controller.getPublicState().stage).toBe('active')

    // Enter quiet hours
    nowMs = makeLocalDate(23, 0).getTime()
    await controller.evaluate()
    expect(controller.getPublicState().inNightSchedule).toBe(true)
    expect(controller.getPublicState().stage).toBe('blanked')

    // Manual wake during night keeps screen awake until idle
    await controller.wake()
    expect(controller.getPublicState().stage).toBe('active')
    expect(controller.getPublicState().nightWakeOverride).toBe(true)

    nowMs += 60_000
    await controller.evaluate()
    expect(controller.getPublicState().stage).toBe('blanked')
    expect(controller.getPublicState().nightWakeOverride).toBe(false)

    // Morning exits night schedule and automatically wakes screen
    nowMs = makeLocalDate(7, 0).getTime()
    await controller.evaluate()
    expect(controller.getPublicState().inNightSchedule).toBe(false)
    expect(controller.getPublicState().stage).toBe('active')
    expect(systemAdapter.wakeScreen).toHaveBeenCalled()
  })

  it('honors manual screensaver grace period against trailing activity until explicit wake', async () => {
    await controller.startScreensaver()
    expect(controller.getPublicState().stage).toBe('screensaver')

    // Trailing pointermove right after starting screensaver must not dismiss it
    nowMs += 500
    controller.reportActivity()
    expect(controller.getPublicState().stage).toBe('screensaver')

    await controller.wake()
    expect(controller.getPublicState().stage).toBe('active')
  })
})
