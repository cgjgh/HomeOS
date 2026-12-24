import { describe, expect, it } from 'vitest'
import type { IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { computeRestartRequirements, registerIpcHandler } from '@main/ipc/ipcRouter'

function createFakeIpcMain() {
  const handlers = new Map<string, (event: IpcMainInvokeEvent, payload: unknown) => Promise<unknown>>()
  return {
    handle(channel: string, listener: (event: IpcMainInvokeEvent, payload: unknown) => Promise<unknown>) {
      handlers.set(channel, listener)
    },
    invoke(channel: string, payload?: unknown) {
      const fn = handlers.get(channel)
      if (!fn) throw new Error(`No handler for ${channel}`)
      return fn({} as IpcMainInvokeEvent, payload)
    }
  }
}

describe('ipcRouter', () => {
  it('wraps successful handler return value in IpcSuccess', async () => {
    const ipc = createFakeIpcMain()
    registerIpcHandler(ipc, 'math:double', z.object({ value: z.number() }), (input) => ({
      doubled: input.value * 2
    }))

    const res = await ipc.invoke('math:double', { value: 21 })
    expect(res).toEqual({ ok: true, data: { doubled: 42 } })
  })

  it('returns VALIDATION_ERROR when payload fails Zod validation', async () => {
    const ipc = createFakeIpcMain()
    registerIpcHandler(ipc, 'math:double', z.object({ value: z.number() }), (input) => input.value * 2)

    const res = (await ipc.invoke('math:double', { value: 'oops' })) as {
      ok: boolean
      error: { code: string; message: string }
    }
    expect(res.ok).toBe(false)
    expect(res.error.code).toBe('VALIDATION_ERROR')
    expect(res.error.message).toContain('value')
  })

  it('returns INTERNAL_ERROR when handler throws', async () => {
    const ipc = createFakeIpcMain()
    registerIpcHandler(ipc, 'boom', null, () => {
      throw new Error('Disk exploded')
    })

    const res = await ipc.invoke('boom')
    expect(res).toEqual({
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Disk exploded'
      }
    })
  })

  it('computes restart requirements accurately', () => {
    const base = { ...DEFAULT_APP_SETTINGS }

    expect(computeRestartRequirements(base, { ...base, theme: 'light', reducedMotion: true })).toEqual({
      requiresRestart: false,
      restartReasons: []
    })

    expect(computeRestartRequirements(base, { ...base, kioskMode: true })).toEqual({
      requiresRestart: true,
      restartReasons: ['kioskMode']
    })

    expect(computeRestartRequirements(base, { ...base, enableGpuAcceleration: false })).toEqual({
      requiresRestart: true,
      restartReasons: ['enableGpuAcceleration']
    })

    expect(
      computeRestartRequirements(base, { ...base, kioskMode: true, enableGpuAcceleration: false })
    ).toEqual({
      requiresRestart: true,
      restartReasons: ['kioskMode', 'enableGpuAcceleration']
    })
  })
})
