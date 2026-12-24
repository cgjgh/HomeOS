import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { AdminGateDialog } from '@/components/lock/AdminGateDialog'
import { useAppStore } from '@/stores/useAppStore'
import { useLockStore } from '@/stores/useLockStore'
import { createMockHomeOsApi } from './mockApi'

describe('AdminGateDialog', () => {
  beforeEach(() => {
    useAppStore.setState({ activeDialog: null, pendingProtectedDialog: null })
    useLockStore.setState({
      isEnabled: false,
      hasPassword: true,
      isLocked: false,
      protectAdminActions: true,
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
  })
})
