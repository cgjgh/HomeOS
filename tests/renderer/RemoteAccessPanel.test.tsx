import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { App } from '@/App'
import { useAppStore } from '@/stores/useAppStore'
import { useRemoteAccessStore } from '@/stores/useRemoteAccessStore'
import { createMockHomeOsApi } from './mockApi'

describe('RemoteAccessPanel', () => {
  beforeEach(() => {
    useAppStore.setState({
      activeDialog: null,
      dialogParent: null,
      settings: { ...DEFAULT_APP_SETTINGS },
      remoteToasts: []
    })
    useRemoteAccessStore.setState({
      enabled: false,
      running: false,
      port: 8443,
      boundPort: null,
      bindMode: 'lan',
      urls: [],
      certFingerprint: null,
      lastError: null,
      activePairing: null,
      sessions: [],
      apiTokens: [],
      lastCreatedToken: null,
      error: null
    })
  })

  it('enables remote access, generates pairing QR, creates scoped token, and revokes it', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    const dialog = await screen.findByTestId('app-settings-dialog')
    await user.click(within(dialog).getByRole('tab', { name: 'Remote Access' }))

    await user.click(within(dialog).getByLabelText('Enable Remote Access'))
    await waitFor(() => expect(api.updateRemoteAccessConfig).toHaveBeenCalledWith({ enabled: true }))
    expect(await within(dialog).findByTestId('remote-connection-card')).toHaveTextContent('Port 8443')

    await user.click(within(dialog).getByRole('button', { name: 'Generate Pairing QR' }))
    expect(await within(dialog).findByTestId('remote-pairing-qr')).toBeInTheDocument()
    expect(within(dialog).getByTestId('remote-pairing-code')).toHaveTextContent('ABC234')

    await user.type(within(dialog).getByLabelText('Token Label'), 'Home Assistant')
    await user.click(within(dialog).getByRole('button', { name: 'Create Token' }))
    expect(await within(dialog).findByTestId('remote-created-token')).toHaveTextContent('hos_mock1234567890abcdef')

    await user.click(within(dialog).getByRole('button', { name: 'Revoke token Home Assistant' }))
    const confirmDialog = await screen.findByRole('alertdialog')
    await user.click(within(confirmDialog).getByRole('button', { name: 'Revoke Token' }))
    await waitFor(() => expect(api.revokeRemoteApiToken).toHaveBeenCalledWith('tok-1'))

    // Configure MQTT bridge in the same Remote Access tab
    await user.type(within(dialog).getByLabelText('Broker URL'), 'mqtt://10.0.10.10:1883')
    await user.type(within(dialog).getByLabelText('Username'), 'kiosk')
    await user.type(within(dialog).getByLabelText('Password'), 'secret')
    await user.click(within(dialog).getByLabelText('Allow Power Commands'))
    await user.click(within(dialog).getByRole('button', { name: 'Save MQTT Settings' }))
    await waitFor(() =>
      expect(api.updateMqttConfig).toHaveBeenCalledWith(
        expect.objectContaining({
          brokerUrl: 'mqtt://10.0.10.10:1883',
          username: 'kiosk',
          password: 'secret',
          allowPowerCommands: true
        })
      )
    )
    await user.click(within(dialog).getByLabelText('Enable MQTT Bridge'))
    await waitFor(() =>
      expect(api.updateMqttConfig).toHaveBeenCalledWith(
        expect.objectContaining({ enabled: true, brokerUrl: 'mqtt://10.0.10.10:1883' })
      )
    )
    await user.click(await within(dialog).findByRole('button', { name: 'Publish State Now' }))
    await waitFor(() => expect(api.publishMqttNow).toHaveBeenCalledTimes(1))
  })
})
