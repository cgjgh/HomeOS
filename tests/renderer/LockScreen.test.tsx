import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { App } from '@/App'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { useLockStore } from '@/stores/useLockStore'
import { createMockHomeOsApi } from './mockApi'

describe('LockScreen UI Flow', () => {
  beforeEach(() => {
    useAppStore.setState({
      appInfo: null,
      settings: { ...DEFAULT_APP_SETTINGS },
      initialized: false,
      loading: false,
      error: null,
      recoveredFromCorruption: false,
      recoveryMessage: null,
      isFullscreen: false,
      requiresRestart: false,
      restartReasons: [],
      searchQuery: '',
      activeDialog: null
    })
    useServicesStore.setState({
      config: { groups: [] },
      rawYaml: '',
      filePath: '',
      stats: { totalGroups: 0, totalServices: 0, pinnedServices: 0 },
      initialized: false,
      loading: false,
      saving: false,
      error: null,
      recoveredFromCorruption: false,
      recoveryMessage: null,
      activeServiceId: null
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

  it('configures lock password in App Settings, locks, rejects wrong password, and unlocks via keyboard', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(within(await screen.findByTestId('sidebar')).getByRole('button', { name: 'Settings' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('tab', { name: 'Security' }))

    // Mismatched passwords show inline field error
    await user.type(within(dialog).getByLabelText('New Password'), 'abcd')
    await user.type(within(dialog).getByLabelText('Confirm Password'), 'wxyz')
    await user.click(within(dialog).getByRole('button', { name: 'Set Password' }))
    expect(within(dialog).getByLabelText('Confirm Password')).toHaveAttribute('aria-invalid', 'true')
    expect(await within(dialog).findByText('Passwords do not match.')).toBeInTheDocument()

    // Fix confirm password, set password, and enable inactivity lock (instant-applied)
    await user.clear(within(dialog).getByLabelText('Confirm Password'))
    await user.type(within(dialog).getByLabelText('Confirm Password'), 'abcd')
    await user.click(within(dialog).getByRole('button', { name: 'Set Password' }))
    expect(await within(dialog).findByTestId('lock-settings-status')).toHaveTextContent('Password set')

    await user.click(within(dialog).getByLabelText('Inactivity Lock'))
    await waitFor(() => {
      expect(api.updateLockSettings).toHaveBeenCalledWith(
        expect.objectContaining({ isEnabled: true })
      )
    })

    // Close dialog and click TopBar Lock button
    await user.click(within(dialog).getByRole('button', { name: 'Close settings' }))
    await user.click(await screen.findByRole('button', { name: 'Lock screen' }))

    const overlay = await screen.findByTestId('lock-screen-overlay')
    await waitFor(() => {
      expect(api.setViewOverlayHidden).toHaveBeenCalledWith(true)
    })

    // Wrong password shows error
    const pwInput = within(overlay).getByLabelText('Unlock password')
    await user.type(pwInput, 'nope')
    await user.click(within(overlay).getByRole('button', { name: 'Unlock' }))
    expect(await within(overlay).findByTestId('lock-error')).toHaveTextContent('Incorrect password')

    // Unlock using virtual keyboard keys
    const kb = await within(overlay).findByTestId('virtual-keyboard')
    await user.click(within(kb).getByRole('button', { name: 'a' }))
    await user.click(within(kb).getByRole('button', { name: 'b' }))
    await user.click(within(kb).getByRole('button', { name: 'c' }))
    await user.click(within(kb).getByRole('button', { name: 'd' }))
    await user.click(within(overlay).getByRole('button', { name: 'Unlock' }))

    await waitFor(() => {
      expect(screen.queryByTestId('lock-screen-overlay')).not.toBeInTheDocument()
    })
  })
})
