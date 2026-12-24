import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
      activeDialog: null,
      dialogParent: null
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
    expect(kb).toHaveAttribute('data-floating', 'true')
    expect(within(kb).queryByText('Shell Input')).not.toBeInTheDocument()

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

    await user.click(within(await screen.findByTestId('sidebar')).getByRole('button', { name: 'Settings' }))
    const settingsDialog = await screen.findByTestId('app-settings-dialog')
    await user.click(within(settingsDialog).getByRole('tab', { name: 'Device' }))
    await user.click(within(settingsDialog).getByRole('button', { name: 'Virtual Keyboard' }))
    const dialog = await screen.findByTestId('keyboard-settings-dialog')

    const numInput = within(dialog).getByLabelText('Test Numeric Input')
    await user.click(numInput)

    const kb = await screen.findByTestId('virtual-keyboard')
    expect(kb).toHaveAttribute('data-layout', 'numeric')

    await user.click(within(kb).getByRole('button', { name: '4' }))
    await user.click(within(kb).getByRole('button', { name: '2' }))

    expect(numInput).toHaveValue('42')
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

  it('auto-hides on shell blur, stays open on keyboard keys and input switches', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(within(await screen.findByTestId('sidebar')).getByRole('button', { name: 'Settings' }))
    const settingsDialog = await screen.findByTestId('app-settings-dialog')
    await user.click(within(settingsDialog).getByRole('tab', { name: 'Device' }))
    await user.click(within(settingsDialog).getByRole('button', { name: 'Virtual Keyboard' }))
    const dialog = await screen.findByTestId('keyboard-settings-dialog')

    const textInput = within(dialog).getByLabelText('Test Text Input')
    const numInput = within(dialog).getByLabelText('Test Numeric Input')
    await user.click(textInput)

    const kb = await screen.findByTestId('virtual-keyboard')
    expect(kb).toHaveAttribute('data-layout', 'default')

    // Clicking a virtual keyboard key keeps the keyboard visible
    await user.click(within(kb).getByRole('button', { name: 'a' }))
    expect(screen.getByTestId('virtual-keyboard')).toBeInTheDocument()

    // Switching directly to another editable input keeps it visible and updates layout
    await user.click(numInput)
    expect(screen.getByTestId('virtual-keyboard')).toHaveAttribute('data-layout', 'numeric')

    // Focusing a non-editable element auto-hides the keyboard
    await user.click(within(dialog).getByRole('button', { name: 'Compact' }))
    await waitFor(() => {
      expect(screen.queryByTestId('virtual-keyboard')).not.toBeInTheDocument()
    })
  })

  it('keeps keyboard open on shell blur and view blur when Auto-Hide on Focus Loss is disabled', async () => {
    const api = createMockHomeOsApi({ keyboardAutoHideOnBlur: false })
    let emitViewBlur: ((evt: { serviceId: string }) => void) | undefined
    api.onViewInputBlur = (cb: (evt: { serviceId: string }) => void) => {
      emitViewBlur = cb
      return () => undefined
    }
    const user = userEvent.setup()
    render(<App />)

    const search = await screen.findByRole('searchbox', { name: 'Search services' })
    await user.click(search)
    await screen.findByTestId('virtual-keyboard')

    // Blur shell input onto non-editable heading
    await user.click(screen.getByRole('heading', { name: 'Dashboard' }))
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(screen.getByTestId('virtual-keyboard')).toBeInTheDocument()

    // Embedded view blur should also be ignored when disabled
    act(() => {
      useKeyboardStore.getState().openForView('plc', 'text', true)
    })
    act(() => {
      emitViewBlur?.({ serviceId: 'plc' })
    })
    expect(useKeyboardStore.getState().visible).toBe(true)
    expect(screen.getByTestId('virtual-keyboard')).toBeInTheDocument()
  })

  it('auto-hides view-targeted keyboard on non-input shell chrome tap, but not on keyboard key tap', async () => {
    createMockHomeOsApi({ keyboardAutoHideOnBlur: true })
    const user = userEvent.setup()
    render(<App />)

    await screen.findByRole('heading', { name: 'Dashboard' })

    act(() => {
      useKeyboardStore.getState().openForView('plc', 'text', true)
    })
    const kb = await screen.findByTestId('virtual-keyboard')
    expect(kb).toHaveAttribute('data-target', 'view')

    // Tapping a virtual keyboard key keeps the view-targeted keyboard open
    await user.click(within(kb).getByRole('button', { name: 'a' }))
    expect(screen.getByTestId('virtual-keyboard')).toBeInTheDocument()

    // Tapping non-editable shell chrome hides it
    await user.click(screen.getByRole('heading', { name: 'Dashboard' }))
    await waitFor(() => {
      expect(screen.queryByTestId('virtual-keyboard')).not.toBeInTheDocument()
    })
  })

  it('defers hiding shell keyboard while pointer is held down on a dialog button to prevent mid-click shifts', async () => {
    createMockHomeOsApi({ keyboardAutoHideOnBlur: true })
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    const settingsDialog = await screen.findByTestId('app-settings-dialog')
    await user.click(within(settingsDialog).getByRole('tab', { name: 'Device' }))
    await user.click(within(settingsDialog).getByRole('button', { name: 'Virtual Keyboard' }))
    const dialog = await screen.findByTestId('keyboard-settings-dialog')
    const textInput = within(dialog).getByLabelText('Test Text Input')
    const resetBtn = within(dialog).getByRole('button', { name: 'Reset Defaults' })

    await user.click(textInput)
    await screen.findByTestId('virtual-keyboard')

    // Simulate starting a click on a non-editable button and holding longer than the 50ms blur timer
    fireEvent.pointerDown(resetBtn)
    act(() => {
      textInput.blur()
    })

    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(screen.getByTestId('virtual-keyboard')).toBeInTheDocument()

    // Releasing the pointer schedules and performs the hide
    fireEvent.pointerUp(window)
    await waitFor(() => {
      expect(screen.queryByTestId('virtual-keyboard')).not.toBeInTheDocument()
    })
  })

  it('docks inside <main> when a service is active while keeping sidebar outside', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))
    const openButtons = screen.getAllByRole('button', { name: /^Open / })
    await user.click(openButtons[0])

    await screen.findByTestId('service-toolbar')
    act(() => {
      useKeyboardStore.getState().openForView('plc', 'text', true)
    })

    const kb = await screen.findByTestId('virtual-keyboard')
    expect(kb).toHaveAttribute('data-floating', 'false')

    const main = screen.getByRole('main')
    const sidebar = screen.getByTestId('sidebar')
    expect(main).toContainElement(kb)
    expect(sidebar).not.toContainElement(kb)
  })

  it('uses compact width for floating numeric layout and full width for QWERTY', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    const search = await screen.findByRole('searchbox', { name: 'Search services' })
    await user.click(search)

    const kb = await screen.findByTestId('virtual-keyboard')
    expect(kb).toHaveAttribute('data-floating', 'true')
    expect(kb.className).toContain('w-[min(calc(100vw-24px),56rem)]')

    await user.click(within(kb).getByRole('button', { name: '123' }))
    expect(kb).toHaveAttribute('data-layout', 'numeric')
    expect(kb.className).toContain('w-[min(calc(100vw-24px),28rem)]')
  })

  it('publishes --vk-height including the floating bottom offset when measured height is non-zero', async () => {
    createMockHomeOsApi()
    const originalRect = HTMLElement.prototype.getBoundingClientRect
    const originalInnerHeight = window.innerHeight
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.getAttribute('data-testid') === 'virtual-keyboard') {
        return {
          x: 100,
          y: 548,
          top: 548,
          left: 100,
          right: 900,
          bottom: 788,
          width: 800,
          height: 240,
          toJSON: () => ({})
        } as DOMRect
      }
      return originalRect.call(this)
    }

    try {
      const user = userEvent.setup()
      render(<App />)

      const search = await screen.findByRole('searchbox', { name: 'Search services' })
      await user.click(search)

      await screen.findByTestId('virtual-keyboard')
      await waitFor(() => {
        expect(document.documentElement.style.getPropertyValue('--vk-height')).toBe('252px')
      })
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect
      Object.defineProperty(window, 'innerHeight', { value: originalInnerHeight, configurable: true })
      document.documentElement.style.removeProperty('--vk-height')
    }
  })
})
