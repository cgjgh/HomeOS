import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/schemas'
import { App } from '@/App'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { createMockHomeOsApi } from './mockApi'

describe('ServiceManagerDialog', () => {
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
  })

  it('adds a group and service in Visual Editor, validates unsafe URL, and saves', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))
    await user.click(within(screen.getByTestId('sidebar')).getByRole('button', { name: 'Manage Services' }))

    const dialog = await screen.findByTestId('service-manager-dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Add Group' }))

    const groupNameInput = within(dialog).getByLabelText('Group Name')
    await user.clear(groupNameInput)
    await user.type(groupNameInput, 'PLC Lab')

    await user.click(within(dialog).getByRole('button', { name: 'Add Service' }))

    const serviceNameInput = within(dialog).getByLabelText('Service Name')
    await user.clear(serviceNameInput)
    await user.type(serviceNameInput, 'Weidmuller PLC')

    const urlInput = within(dialog).getByLabelText('Service URL')
    await user.clear(urlInput)
    await user.type(urlInput, 'javascript:alert(1)')

    expect(within(dialog).getByRole('button', { name: 'Save Changes' })).toBeDisabled()
    expect(within(dialog).getByRole('alert')).toHaveTextContent('http:// or https://')

    await user.clear(urlInput)
    await user.type(urlInput, 'https://10.0.60.120/')
    expect(within(dialog).getByRole('button', { name: 'Save Changes' })).not.toBeDisabled()

    await user.click(within(dialog).getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => {
      expect(api.saveServices).toHaveBeenCalledTimes(1)
    })
    expect(await within(dialog).findByText('Services saved successfully.')).toBeInTheDocument()
  })

  it('validates broken YAML and saves valid YAML in YAML Editor tab', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))
    await user.click(within(screen.getByTestId('sidebar')).getByRole('button', { name: 'Manage Services' }))

    const dialog = await screen.findByTestId('service-manager-dialog')
    await user.click(within(dialog).getByRole('tab', { name: 'YAML Editor' }))

    const editor = within(dialog).getByTestId('yaml-editor')
    fireEvent.change(editor, { target: { value: 'groups: [unclosed' } })

    await waitFor(() => {
      expect(within(dialog).getByTestId('yaml-validation-banner')).toHaveTextContent(/syntax error/i)
    })
    expect(within(dialog).getByRole('button', { name: 'Save Changes' })).toBeDisabled()

    const validYaml = [
      'groups:',
      '  - name: Telemetry',
      '    services:',
      '      - name: EMQX',
      '        url: http://10.0.10.200:18083',
      '        pinned: true'
    ].join('\n')

    fireEvent.change(editor, { target: { value: validYaml } })

    await waitFor(() => {
      expect(within(dialog).getByTestId('yaml-validation-banner')).toHaveTextContent('Valid YAML')
    })

    await user.click(within(dialog).getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => {
      expect(api.saveServices).toHaveBeenCalledWith({ rawYaml: validYaml })
    })
    expect(await within(dialog).findByText('services.yaml saved successfully.')).toBeInTheDocument()
  })

  it('guards unsaved changes on cancel, syncs Visual to YAML, and confirms group deletion', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))
    await user.click(within(screen.getByTestId('sidebar')).getByRole('button', { name: 'Manage Services' }))

    const dialog = await screen.findByTestId('service-manager-dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Add Group' }))
    const groupNameInput = within(dialog).getByLabelText('Group Name')
    await user.clear(groupNameInput)
    await user.type(groupNameInput, 'Synced Lab')

    expect(within(dialog).getByTestId('unsaved-changes-chip')).toBeInTheDocument()

    // Cancel prompts discard confirmation; Keep Editing keeps the dialog open
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    let confirmDialog = await screen.findByRole('alertdialog')
    await user.click(within(confirmDialog).getByRole('button', { name: 'Keep Editing' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(dialog).toBeInTheDocument()

    // Visual edits sync into the YAML tab
    await user.click(within(dialog).getByRole('tab', { name: 'YAML Editor' }))
    expect((within(dialog).getByTestId('yaml-editor') as HTMLTextAreaElement).value).toContain('Synced Lab')

    // Switch back and confirm Delete Group
    await waitFor(() => {
      expect(within(dialog).getByTestId('yaml-validation-banner')).toHaveTextContent('Valid YAML')
    })
    await user.click(within(dialog).getByRole('tab', { name: 'Visual Editor' }))
    await user.click(within(dialog).getByRole('button', { name: 'Delete group Synced Lab' }))
    confirmDialog = await screen.findByRole('alertdialog')
    await user.click(within(confirmDialog).getByRole('button', { name: 'Delete Group' }))
    await waitFor(() => {
      expect(within(dialog).queryByText('Synced Lab')).not.toBeInTheDocument()
    })
  })

  it('browses, searches, filters, and selects icons via the offline IconPicker', async () => {
    const api = createMockHomeOsApi()
    const user = userEvent.setup()
    render(<App />)

    await waitFor(() => expect(screen.getAllByTestId('service-card')).toHaveLength(6))
    await user.click(within(screen.getByTestId('sidebar')).getByRole('button', { name: 'Manage Services' }))

    const dialog = await screen.findByTestId('service-manager-dialog')
    const serviceIconInput = within(dialog).getByLabelText('Icon')

    // Typing a partial prefix opens the searchable picker automatically
    await user.clear(serviceIconInput)
    await user.type(serviceIconInput, 'mdi')
    const panel = await within(dialog).findByTestId('service-icon-panel')
    expect(panel).toBeVisible()

    // Filter by pack (Lucide) and search for wifi
    const searchInput = within(panel).getByTestId('service-icon-search')
    await user.clear(searchInput)
    await user.type(searchInput, 'wifi')
    const packGroup = within(panel).getByRole('group', { name: 'Icon pack filter' })
    await user.click(within(packGroup).getByRole('button', { name: 'Lucide' }))

    await user.click(within(panel).getByRole('button', { name: 'Choose icon lucide:wifi' }))
    expect(serviceIconInput).toHaveValue('lucide:wifi')

    await user.click(within(dialog).getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => {
      expect(api.saveServices).toHaveBeenCalledTimes(1)
    })
    expect(await within(dialog).findByText('Services saved successfully.')).toBeInTheDocument()
  })
})
