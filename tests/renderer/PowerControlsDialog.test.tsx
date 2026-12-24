import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { App } from '@/App'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { createMockHomeOsApi } from './mockApi'

describe('PowerControlsDialog', () => {
  beforeEach(() => {
    useAppStore.setState({
      appInfo: null,
      settings: { ...DEFAULT_APP_SETTINGS },
      activeDialog: null,
      error: null
    })
    useServicesStore.setState({ config: { groups: [] }, activeServiceId: null })
  })

  it('requires two-step confirmation before invoking reboot or shutdown', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(within(await screen.findByTestId('sidebar')).getByRole('button', { name: 'Power Controls' }))
    const dialog = await screen.findByTestId('power-controls-dialog')

    await user.click(within(dialog).getByRole('button', { name: 'Reboot Device' }))
    expect(api.powerAction).not.toHaveBeenCalled()
    expect(await within(dialog).findByTestId('power-confirm-box')).toBeInTheDocument()

    // Cancel aborts without calling IPC
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(api.powerAction).not.toHaveBeenCalled()

    // Confirm triggers powerAction
    await user.click(within(dialog).getByRole('button', { name: 'Shutdown Device' }))
    await user.click(within(dialog).getByRole('button', { name: 'Confirm Shutdown' }))

    await waitFor(() => {
      expect(api.powerAction).toHaveBeenCalledWith('shutdown')
    })
    expect(await within(dialog).findByTestId('power-status')).toHaveTextContent('dry-run')
  })
})
