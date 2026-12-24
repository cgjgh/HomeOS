import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { HardwareControlsDialog } from '@/components/settings/HardwareControlsDialog'
import { useAppStore } from '@/stores/useAppStore'
import { createMockHomeOsApi } from './mockApi'

describe('HardwareControlsDialog', () => {
  beforeEach(() => {
    useAppStore.setState({ activeDialog: 'hardware-controls' })
  })

  it('loads hardware state and adjusts brightness, volume, mute, and blank screen', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<HardwareControlsDialog />)

    const dialog = await screen.findByTestId('hardware-controls-dialog')
    await waitFor(() => expect(api.getHardwareState).toHaveBeenCalledTimes(1))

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
})
