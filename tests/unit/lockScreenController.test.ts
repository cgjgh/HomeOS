import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLockScreenController } from '@main/security/lockScreenController'

describe('LockScreenController', () => {
  let tempDir: string
  let fakeNow: number
  let fakeSystemIdleSec: number

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-lock-test-'))
    fakeNow = 1_700_000_000_000
    fakeSystemIdleSec = 0
  })

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })

  it('refuses to enable lock without setting a password', () => {
    const controller = createLockScreenController(tempDir, { now: () => fakeNow })
    controller.load()

    expect(() => controller.updateSettings({ isEnabled: true })).toThrow(/password is required/i)
    expect(controller.getPublicState().isEnabled).toBe(false)
    controller.dispose()
  })

  it('stores only scrypt hash on disk and never exposes passwordHash in public state', () => {
    const controller = createLockScreenController(tempDir, { now: () => fakeNow })
    controller.load()

    const state = controller.updateSettings({
      isEnabled: true,
      timeoutMs: 60_000,
      newPassword: 'super-secret-pin'
    })

    expect(state.hasPassword).toBe(true)
    expect(state.isEnabled).toBe(true)
    expect('passwordHash' in state).toBe(false)

    const rawFile = fs.readFileSync(path.join(tempDir, 'config', 'lock-screen.json'), 'utf8')
    expect(rawFile).toContain('scrypt$')
    expect(rawFile).not.toContain('super-secret-pin')
    controller.dispose()
  })

  it('requires current password to change password or disable lock', () => {
    const controller = createLockScreenController(tempDir, { now: () => fakeNow })
    controller.load()
    controller.updateSettings({ isEnabled: true, newPassword: 'initial-pass' })

    expect(() =>
      controller.updateSettings({ isEnabled: false, currentPassword: 'wrong' })
    ).toThrow(/incorrect/i)

    expect(() =>
      controller.updateSettings({ newPassword: 'new-pass-2', currentPassword: 'wrong' })
    ).toThrow(/incorrect/i)

    const updated = controller.updateSettings({
      newPassword: 'new-pass-2',
      currentPassword: 'initial-pass'
    })
    expect(updated.hasPassword).toBe(true)

    controller.lockNow()
    expect(controller.unlock('initial-pass').unlocked).toBe(false)
    expect(controller.unlock('new-pass-2').unlocked).toBe(true)
    controller.dispose()
  })

  it('enforces progressive lockout after 3 failed attempts and resets on success', () => {
    const controller = createLockScreenController(tempDir, {
      now: () => fakeNow,
      backoffScheduleMs: [5_000, 15_000]
    })
    controller.load()
    controller.updateSettings({ isEnabled: true, newPassword: 'good-password' })
    controller.lockNow()

    expect(controller.unlock('bad1').unlocked).toBe(false)
    expect(controller.getPublicState().failedAttempts).toBe(1)
    expect(controller.getPublicState().lockoutUntil).toBeNull()

    expect(controller.unlock('bad2').unlocked).toBe(false)
    expect(controller.getPublicState().failedAttempts).toBe(2)

    const third = controller.unlock('bad3')
    expect(third.unlocked).toBe(false)
    expect(third.retryAfterMs).toBe(5_000)
    expect(third.state.lockoutUntil).toBe(fakeNow + 5_000)

    // Even the correct password is blocked during active lockout
    fakeNow += 2_000
    const blocked = controller.unlock('good-password')
    expect(blocked.unlocked).toBe(false)
    expect(blocked.error).toMatch(/too many failed attempts/i)

    // After lockout expires, correct password unlocks and resets counter
    fakeNow += 3_500
    const success = controller.unlock('good-password')
    expect(success.unlocked).toBe(true)
    expect(success.state.isLocked).toBe(false)
    expect(success.state.failedAttempts).toBe(0)
    expect(success.state.lockoutUntil).toBeNull()
    controller.dispose()
  })

  it('auto-locks after idle timeout, resets on activity, and locks on suspend', () => {
    const onStateChanged = vi.fn()
    const controller = createLockScreenController(tempDir, {
      now: () => fakeNow,
      getSystemIdleTimeSeconds: () => fakeSystemIdleSec,
      useSystemIdleTime: true,
      onStateChanged
    })
    controller.load()
    controller.updateSettings({
      isEnabled: true,
      timeoutMs: 10_000,
      lockOnSuspend: true,
      newPassword: 'pass-1234'
    })

    // App idle + system idle below threshold
    fakeNow += 8_000
    fakeSystemIdleSec = 8
    expect(controller.checkIdle()).toBe(false)

    // Activity resets countdown
    controller.reportActivity()
    fakeNow += 5_000
    fakeSystemIdleSec = 13
    expect(controller.checkIdle()).toBe(false)

    // Both exceed timeout -> lock!
    fakeNow += 6_000
    fakeSystemIdleSec = 20
    expect(controller.checkIdle()).toBe(true)
    expect(controller.getPublicState().isLocked).toBe(true)

    // Unlock and test suspend lock
    controller.unlock('pass-1234')
    expect(controller.getPublicState().isLocked).toBe(false)

    controller.handleSystemSuspend()
    expect(controller.getPublicState().isLocked).toBe(true)
    controller.dispose()
  })

  it('recovers cleanly from corrupt lock-screen.json', () => {
    const configDir = path.join(tempDir, 'config')
    fs.mkdirSync(configDir, { recursive: true })
    fs.writeFileSync(path.join(configDir, 'lock-screen.json'), '{broken', 'utf8')

    const controller = createLockScreenController(tempDir, { now: () => fakeNow })
    const state = controller.load()
    expect(state.isEnabled).toBe(false)
    expect(state.hasPassword).toBe(false)
    expect(fs.readdirSync(configDir).some((f) => f.includes('.corrupt.'))).toBe(true)
    controller.dispose()
  })

  it('supports protectAdminActions, pinPadMode, and verifyPassword without changing isLocked', () => {
    const controller = createLockScreenController(tempDir, {
      now: () => fakeNow,
      backoffScheduleMs: [5_000]
    })
    controller.load()

    expect(() =>
      controller.updateSettings({ protectAdminActions: true })
    ).toThrow(/password is required/i)

    const updated = controller.updateSettings({
      newPassword: '2468',
      protectAdminActions: true,
      pinPadMode: true
    })
    expect(updated.protectAdminActions).toBe(true)
    expect(updated.pinPadMode).toBe(true)
    expect(updated.isLocked).toBe(false)

    // Wrong password increments attempts and locks out on 3rd strike without locking full screen
    expect(controller.verifyPassword('0000').unlocked).toBe(false)
    expect(controller.verifyPassword('1111').unlocked).toBe(false)
    const strike3 = controller.verifyPassword('2222')
    expect(strike3.unlocked).toBe(false)
    expect(strike3.retryAfterMs).toBe(5_000)
    expect(controller.getPublicState().isLocked).toBe(false)

    // After backoff, verify succeeds without changing isLocked
    fakeNow += 6_000
    const ok = controller.verifyPassword('2468')
    expect(ok.unlocked).toBe(true)
    expect(ok.state.isLocked).toBe(false)
    expect(ok.state.failedAttempts).toBe(0)

    // Disabling protectAdminActions requires current password
    expect(() =>
      controller.updateSettings({ protectAdminActions: false, currentPassword: 'wrong' })
    ).toThrow(/incorrect/i)

    const cleared = controller.updateSettings({
      clearPassword: true,
      currentPassword: '2468'
    })
    expect(cleared.hasPassword).toBe(false)
    expect(cleared.protectAdminActions).toBe(false)
    controller.dispose()
  })
})
