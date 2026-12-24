import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { UpdateBanner } from '@/components/updater/UpdateBanner'
import { App } from '@/App'
import { useUpdaterStore } from '@/stores/useUpdaterStore'
import { useAppStore } from '@/stores/useAppStore'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { createMockHomeOsApi } from './mockApi'

describe('UpdateBanner & AppSettings updates section', () => {
  beforeEach(() => {
    useUpdaterStore.setState({
      status: 'idle',
      currentVersion: '0.1.0',
      canAutoInstall: true,
      availableVersion: undefined,
      downloadPercent: undefined,
      error: undefined,
      dismissed: false
    })
    useAppStore.setState({
      settings: { ...DEFAULT_APP_SETTINGS },
      activeDialog: null
    })
  })

  it('transitions through available -> downloading -> downloaded and calls actions', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<UpdateBanner />)

    expect(screen.queryByTestId('update-banner')).not.toBeInTheDocument()

    act(() => {
      useUpdaterStore.getState().applyStateEvent({
        status: 'available',
        currentVersion: '0.1.0',
        canAutoInstall: true,
        availableVersion: '0.2.0'
      })
    })
    expect(await screen.findByTestId('update-banner')).toHaveTextContent('0.2.0 is available')
    await user.click(screen.getByRole('button', { name: 'Download' }))
    expect(api.downloadUpdate).toHaveBeenCalledTimes(1)

    act(() => {
      useUpdaterStore.getState().applyStateEvent({
        status: 'downloading',
        currentVersion: '0.1.0',
        canAutoInstall: true,
        availableVersion: '0.2.0',
        downloadPercent: 55
      })
    })
    expect(screen.getByTestId('update-banner')).toHaveTextContent('55%')

    act(() => {
      useUpdaterStore.getState().applyStateEvent({
        status: 'downloaded',
        currentVersion: '0.1.0',
        canAutoInstall: true,
        availableVersion: '0.2.0',
        downloadPercent: 100
      })
    })
    await user.click(screen.getByRole('button', { name: 'Restart & Install' }))
    expect(api.installUpdate).toHaveBeenCalledTimes(1)
  })

  it('exposes Check for Updates in App Settings', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(within(await screen.findByTestId('sidebar')).getByRole('button', { name: 'Settings' }))
    const dialog = await screen.findByRole('dialog')

    await user.click(within(dialog).getByRole('tab', { name: 'Updates' }))
    await user.click(within(dialog).getByRole('button', { name: 'Check for Updates' }))
    await waitFor(() => {
      expect(api.checkForUpdates).toHaveBeenCalledTimes(1)
    })
    expect(within(dialog).getByTestId('updater-status-text')).toHaveTextContent(
      'packaged builds'
    )
  })
})
