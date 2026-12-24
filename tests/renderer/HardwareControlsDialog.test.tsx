import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { HardwareControlsDialog } from '@/components/settings/HardwareControlsDialog'
import { useAppStore } from '@/stores/useAppStore'
import { createMockHomeOsApi } from './mockApi'

describe('HardwareControlsDialog', () => {
  beforeEach(() => {
    useAppStore.setState({
      activeDialog: 'hardware-controls',
      settings: { ...DEFAULT_APP_SETTINGS },
      error: null
    })
  })

  it('loads hardware state and adjusts brightness, volume, mute, and blank screen', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<HardwareControlsDialog />)

    const dialog = await screen.findByTestId('hardware-controls-dialog')
    await waitFor(() => expect(api.getHardwareState).toHaveBeenCalledTimes(1))
    expect(screen.queryByLabelText('Auto-Brightness')).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Brightness'), { target: { value: '45' } })
    await waitFor(() => expect(api.setBrightness).toHaveBeenCalledWith(45))

    fireEvent.change(screen.getByLabelText('Audio Volume'), { target: { value: '30' } })
    await waitFor(() => expect(api.setVolume).toHaveBeenCalledWith(30))

    await user.click(screen.getByRole('button', { name: 'Mute audio' }))
    await waitFor(() => expect(api.setMuted).toHaveBeenCalledWith(true))

    await user.click(screen.getByRole('button', { name: 'Blank Screen Now' }))
    expect(await screen.findByTestId('hardware-status')).toHaveTextContent(/blank/i)
    expect(dialog).toBeInTheDocument()
  })

  it('shows auto-brightness when ambient light sensor is supported and disables it on manual adjust', async () => {
    const api = createMockHomeOsApi({}, undefined, [], {
      ambientLight: { supported: true, lux: 120 }
    })
    const user = userEvent.setup()
    render(<HardwareControlsDialog />)

    await screen.findByTestId('hardware-controls-dialog')
    const toggle = await screen.findByLabelText('Auto-Brightness')
    expect(screen.getByText(/120 lux/)).toBeInTheDocument()

    await user.click(toggle)
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledWith({ autoBrightness: true }))
    await waitFor(() => expect(api.getHardwareState).toHaveBeenCalledTimes(2))

    fireEvent.change(screen.getByLabelText('Brightness'), { target: { value: '60' } })
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledWith({ autoBrightness: false }))
    await waitFor(() => expect(api.setBrightness).toHaveBeenCalledWith(60))
  })
})
