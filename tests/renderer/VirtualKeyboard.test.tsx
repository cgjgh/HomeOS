import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { App } from '@/App'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { createMockHomeOsApi } from './mockApi'

describe('VirtualKeyboard & KeyboardSettingsDialog', () => {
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
  })

  it('auto-opens on search focus and types keys that filter dashboard cards', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))

    const search = screen.getByRole('searchbox', { name: 'Search services' })
    await user.click(search)

    const kb = await screen.findByTestId('virtual-keyboard')
    expect(kb).toHaveAttribute('data-layout', 'default')
    expect(kb).toHaveAttribute('data-target', 'shell')

    await user.click(within(kb).getByRole('button', { name: 'n' }))
    await user.click(within(kb).getByRole('button', { name: 'o' }))
    await user.click(within(kb).getByRole('button', { name: 'd' }))
    await user.click(within(kb).getByRole('button', { name: 'e' }))

    expect(search).toHaveValue('node')
    expect(screen.getAllByTestId('service-card')).toHaveLength(1)

    await user.click(within(kb).getByRole('button', { name: 'Hide virtual keyboard' }))
    expect(screen.queryByTestId('virtual-keyboard')).not.toBeInTheDocument()
  })

  it('switches to numeric layout for Test Numeric Input inside Keyboard Settings dialog', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(within(await screen.findByTestId('sidebar')).getByRole('button', { name: 'Keyboard Settings' }))
    const dialog = await screen.findByTestId('keyboard-settings-dialog')

    const numInput = within(dialog).getByLabelText('Test Numeric Input')
    await user.click(numInput)

    const kb = await screen.findByTestId('virtual-keyboard')
    expect(kb).toHaveAttribute('data-layout', 'numeric')

    await user.click(within(kb).getByRole('button', { name: '4' }))
    await user.click(within(kb).getByRole('button', { name: '2' }))

    expect(numInput).toHaveValue(42)
    // Dialog must remain open while tapping virtual keyboard keys
    expect(dialog).toBeInTheDocument()
  })

  it('respects Show on Focus disabled setting', async () => {
    createMockHomeOsApi({ keyboardShowOnFocus: false })
    const user = userEvent.setup()
    render(<App />)

    const search = await screen.findByRole('searchbox', { name: 'Search services' })
    await user.click(search)

    expect(screen.queryByTestId('virtual-keyboard')).not.toBeInTheDocument()
  })
})
