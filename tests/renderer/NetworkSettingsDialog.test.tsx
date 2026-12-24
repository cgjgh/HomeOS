import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { App } from '@/App'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useSystemStore } from '@/stores/useSystemStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { createMockHomeOsApi } from './mockApi'

async function openNetworkSettings(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  await user.click(within(await screen.findByTestId('sidebar')).getByRole('button', { name: 'Settings' }))
  const settingsDialog = await screen.findByTestId('app-settings-dialog')
  await user.click(within(settingsDialog).getByRole('tab', { name: 'Device' }))
  await user.click(within(settingsDialog).getByRole('button', { name: 'Network' }))
  return screen.findByTestId('network-settings-dialog')
}

describe('NetworkSettingsDialog', () => {
  beforeEach(() => {
    useAppStore.setState({
      appInfo: null,
      settings: { ...DEFAULT_APP_SETTINGS },
      activeDialog: null,
      dialogParent: null,
      error: null
    })
    useServicesStore.setState({ config: { groups: [] }, activeServiceId: null })
    useSystemStore.setState({
      stats: null,
      interfaces: [],
      wifiNetworks: [],
      loadingInterfaces: false,
      scanningWifi: false,
      busy: false,
      error: null
    })
    useKeyboardStore.setState({ visible: false, targetMode: null, targetServiceId: null })
  })

  it('scans Wi-Fi, selects SSID, confirms switch, and connects', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    const dialog = await openNetworkSettings(user)

    await user.click(within(dialog).getByRole('button', { name: 'Scan Wi-Fi' }))
    const list = await within(dialog).findByTestId('wifi-networks-list')
    await user.click(within(list).getByRole('button', { name: /LabNet/i }))

    await user.type(within(dialog).getByLabelText('Wi-Fi Password'), 'secret123')
    await user.click(within(dialog).getByRole('button', { name: 'Connect Wi-Fi' }))

    const confirmDialog = await screen.findByRole('alertdialog')
    await user.click(within(confirmDialog).getByRole('button', { name: 'Switch Network' }))

    await waitFor(() => {
      expect(api.connectWifi).toHaveBeenCalledWith({
        iface: 'wlan0',
        ssid: 'LabNet',
        password: 'secret123',
        isHidden: false,
        security: 'WPA2'
      })
    })
    expect(await within(dialog).findByTestId('network-wifi-status')).toHaveTextContent('Connected to "LabNet"')
  })

  it('validates invalid static IPv4 inline before calling IPC, then confirms and applies valid config', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    const dialog = await openNetworkSettings(user)

    await user.click(within(dialog).getByRole('button', { name: 'Static' }))
    const ipInput = within(dialog).getByLabelText('IP Address')
    await user.clear(ipInput)
    await user.type(ipInput, '999.999.1.1')
    await user.click(within(dialog).getByRole('button', { name: 'Apply IP Settings' }))

    expect(ipInput).toHaveAttribute('aria-invalid', 'true')
    expect(await within(dialog).findByText(/valid IPv4/i)).toBeInTheDocument()
    expect(api.applyIpConfig).not.toHaveBeenCalled()

    await user.clear(ipInput)
    await user.type(ipInput, '10.0.10.50')
    await user.click(within(dialog).getByRole('button', { name: 'Apply IP Settings' }))

    const confirmDialog = await screen.findByRole('alertdialog')
    await user.click(within(confirmDialog).getByRole('button', { name: 'Apply Settings' }))

    await waitFor(() => {
      expect(api.applyIpConfig).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: 'static',
          iface: 'wlan0',
          ipAddress: '10.0.10.50',
          subnetMask: '255.255.255.0'
        })
      )
    })
  })

  it('auto-scans Wi-Fi on open, shows MAC address, toggles password visibility, and repopulates IP config on reopen', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    let dialog = await openNetworkSettings(user)

    await waitFor(() => {
      expect(api.scanWifi).toHaveBeenCalledWith('wlan0')
    })
    expect(dialog).toHaveTextContent('MAC: aa:bb:cc:dd:ee:01')

    const pwInput = within(dialog).getByPlaceholderText('Optional for open networks')
    expect(pwInput).toHaveAttribute('type', 'password')
    await user.click(within(dialog).getByRole('button', { name: 'Show Wi-Fi password' }))
    expect(pwInput).toHaveAttribute('type', 'text')

    // Close and reopen: IP Configuration section must repopulate immediately
    await user.click(within(dialog).getByRole('button', { name: 'Back to Settings' }))
    await waitFor(() => expect(screen.queryByTestId('network-settings-dialog')).not.toBeInTheDocument())
    const settingsDialog = await screen.findByTestId('app-settings-dialog')
    await user.click(within(settingsDialog).getByRole('button', { name: 'Network' }))
    dialog = await screen.findByTestId('network-settings-dialog')
    expect(await within(dialog).findByRole('button', { name: 'Static' })).toBeInTheDocument()
  })
})
