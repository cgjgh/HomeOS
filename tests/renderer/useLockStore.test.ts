import { beforeEach, describe, expect, it } from 'vitest'
import { useLockStore } from '@/stores/useLockStore'
import { createMockHomeOsApi } from './mockApi'

describe('useLockStore', () => {
  beforeEach(() => {
    useLockStore.setState({
      isEnabled: false,
      hasPassword: false,
      isLocked: false,
      timeoutMs: 300_000,
      lockOnSuspend: true,
      failedAttempts: 0,
      lockoutUntil: null,
      initialized: false,
      loading: false,
      error: null
    })
  })

  it('loads state, configures password, locks, and unlocks', async () => {
    createMockHomeOsApi()
    await useLockStore.getState().loadState()
    expect(useLockStore.getState().initialized).toBe(true)
    expect(useLockStore.getState().hasPassword).toBe(false)

    const saved = await useLockStore.getState().updateSettings({
      isEnabled: true,
      newPassword: 'pin-5678'
    })
    expect(saved.ok).toBe(true)
    expect(useLockStore.getState().hasPassword).toBe(true)

    const locked = await useLockStore.getState().lockNow()
    expect(locked.ok).toBe(true)
    expect(useLockStore.getState().isLocked).toBe(true)

    const badUnlock = await useLockStore.getState().unlock('wrong')
    expect(badUnlock.unlocked).toBe(false)
    expect(useLockStore.getState().isLocked).toBe(true)
    expect(useLockStore.getState().failedAttempts).toBe(1)

    const goodUnlock = await useLockStore.getState().unlock('pin-5678')
    expect(goodUnlock.unlocked).toBe(true)
    expect(useLockStore.getState().isLocked).toBe(false)
    expect(useLockStore.getState().failedAttempts).toBe(0)
  })
})
