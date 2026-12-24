import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminGateDialog } from '@/components/lock/AdminGateDialog'
import { useAppStore } from '@/stores/useAppStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { useLockStore } from '@/stores/useLockStore'
import { createMockHomeOsApi } from './mockApi'

describe('AdminGateDialog', () => {
  beforeEach(() => {
    useAppStore.setState({
      activeDialog: null,
      dialogParent: null,
      pendingProtectedDialog: null,
      pendingProtectedAction: null
    })
    useKeyboardStore.setState({
      visible: false,
      targetMode: null,
      targetServiceId: null,
      inputType: 'text',
      layout: 'default',
      capsLock: false
    })
    useLockStore.setState({
      isEnabled: false,
      hasPassword: true,
      isLocked: false,
      protectAdminActions: true,
      adminSessionTimeoutMs: 300_000,
      adminUnlockedUntil: null,
      pinPadMode: true,
      failedAttempts: 0,
      lockoutUntil: null
    })
  })

  it('blocks protected dialog until PIN is entered via touch PinPad', async () => {
    const api = createMockHomeOsApi()
    await api.updateLockSettings({
      newPassword: '1234',
      protectAdminActions: true,
      pinPadMode: true
    })
    const user = userEvent.setup()

    useAppStore.getState().requestProtectedDialog('app-settings')
    expect(useAppStore.getState().activeDialog).toBeNull()
    expect(useAppStore.getState().pendingProtectedDialog).toBe('app-settings')

    render(<AdminGateDialog />)
    expect(await screen.findByTestId('admin-gate-dialog')).toBeInTheDocument()
    expect(screen.getByTestId('pin-pad')).toBeInTheDocument()

    // Enter wrong PIN first
    await user.click(screen.getByRole('button', { name: '9' }))
    await user.click(screen.getByRole('button', { name: '9' }))
    await user.click(screen.getByRole('button', { name: '9' }))
    await user.click(screen.getByRole('button', { name: '9' }))
    await user.click(screen.getByRole('button', { name: 'Verify' }))

    expect(await screen.findByTestId('admin-gate-error')).toHaveTextContent(/incorrect/i)
    expect(useAppStore.getState().activeDialog).toBeNull()

    // Enter correct PIN
    for (const digit of ['1', '2', '3', '4']) {
      await user.click(screen.getByRole('button', { name: digit }))
    }
    await user.click(screen.getByRole('button', { name: 'Verify' }))

    await waitFor(() => {
      expect(useAppStore.getState().activeDialog).toBe('app-settings')
    })
    expect(useAppStore.getState().pendingProtectedDialog).toBeNull()
    expect(useLockStore.getState().adminUnlockedUntil).toBeGreaterThan(Date.now())
  })

  it('centers vertically in the space above --vk-height when virtual keyboard is visible', async () => {
    useLockStore.setState({ pinPadMode: false })
    useKeyboardStore.setState({ visible: true, targetMode: 'shell' })
    useAppStore.getState().requestProtectedDialog('app-settings')

    render(<AdminGateDialog />)
    const dialog = await screen.findByTestId('admin-gate-dialog')
    expect(dialog.className).toContain('-translate-y-1/2')
    expect(dialog.style.top).toBe('calc((100vh - var(--vk-height, 280px)) / 2)')
    expect(dialog.style.maxHeight).toBe('calc(100vh - var(--vk-height, 280px) - 24px)')
  })

  it('skips prompt during active admin session and re-prompts after lockAdmin', async () => {
    const api = createMockHomeOsApi()
    await api.updateLockSettings({
      newPassword: '1234',
      protectAdminActions: true,
      adminSessionTimeoutMs: 300_000
    })

    useLockStore.setState({
      adminUnlockedUntil: Date.now() + 60_000
    })

    useAppStore.getState().requestProtectedDialog('service-manager')
    expect(useAppStore.getState().activeDialog).toBe('service-manager')
    expect(useAppStore.getState().pendingProtectedDialog).toBeNull()

    useAppStore.getState().closeDialog()
    await useLockStore.getState().lockAdmin()
    expect(useLockStore.getState().adminUnlockedUntil).toBeNull()

    useAppStore.getState().requestProtectedDialog('power-controls')
    expect(useAppStore.getState().activeDialog).toBeNull()
    expect(useAppStore.getState().pendingProtectedDialog).toBe('power-controls')
  })

  it('gates arbitrary protected actions and runs them after PIN verification', async () => {
    const api = createMockHomeOsApi()
    await api.updateLockSettings({
      newPassword: '1234',
      protectAdminActions: true,
      pinPadMode: true
    })
    const user = userEvent.setup()
    const action = vi.fn()

    useAppStore.getState().requestProtectedAction('clear session for Plex', action)
    expect(action).not.toHaveBeenCalled()

    render(<AdminGateDialog />)
    expect(await screen.findByText(/clear session for Plex/i)).toBeInTheDocument()

    for (const digit of ['1', '2', '3', '4']) {
      await user.click(screen.getByRole('button', { name: digit }))
    }
    await user.click(screen.getByRole('button', { name: 'Verify' }))

    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(1)
    })
    expect(useAppStore.getState().pendingProtectedAction).toBeNull()
  })
})
