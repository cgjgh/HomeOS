import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import type { Service, ServiceGroup, ServicesConfig, ServicesValidationResult } from '@shared/servicesSchemas'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import {
  Button,
  SettingsDialogShell,
  StatusBanner,
  TabPanel,
  Tabs,
  UnsavedChip,
  useConfirm,
  useDiscardChangesGuard,
  type StatusMessage
} from '@/components/settings/SettingsUI'
import { GroupList } from '@/components/settings/serviceManager/GroupList'
import { GroupEditor, ServiceEditor } from '@/components/settings/serviceManager/ServiceEditor'
import { YamlEditor } from '@/components/settings/serviceManager/YamlEditor'
import {
  cloneConfig,
  configsEqual,
  createGroup,
  createService,
  defaultSelection,
  moveItem,
  normalizeDraft,
  reconcileSelection,
  serializeDraftYaml,
  validateDraft,
  type Selection
} from '@/components/settings/serviceManager/draftUtils'

type EditorTab = 'visual' | 'yaml'

const TAB_PREFIX = 'service-manager'
const EDITOR_TABS = [
  { id: 'visual' as const, label: 'Visual Editor', icon: 'lucide:layout-grid' },
  { id: 'yaml' as const, label: 'YAML Editor', icon: 'lucide:file-code-2' }
]

/**
 * Draft + Save editor for services.yaml.
 *
 * The Visual and YAML tabs share one source of truth: switching Visual → YAML serialises the
 * draft, switching YAML → Visual parses the YAML (blocked with an inline error when invalid).
 * "Save Changes" always saves the active tab's content.
 */
export function ServiceManagerDialog(): React.JSX.Element {
  const open = useAppStore((s) => s.activeDialog === 'service-manager')
  const closeDialog = useAppStore((s) => s.closeDialog)

  const config = useServicesStore((s) => s.config)
  const rawYaml = useServicesStore((s) => s.rawYaml)
  const filePath = useServicesStore((s) => s.filePath)
  const saving = useServicesStore((s) => s.saving)
  const saveConfig = useServicesStore((s) => s.saveConfig)
  const saveRawYaml = useServicesStore((s) => s.saveRawYaml)
  const validateYaml = useServicesStore((s) => s.validateYaml)
  const resetServices = useServicesStore((s) => s.resetServices)

  const { confirm, confirmDialog } = useConfirm()

  const [tab, setTab] = useState<EditorTab>('visual')
  const [draft, setDraft] = useState<ServicesConfig>(() => cloneConfig(config))
  const [selection, setSelection] = useState<Selection>(null)
  /** Narrow screens show either the list or the editor (master/detail). */
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list')
  const [status, setStatus] = useState<StatusMessage>(null)
  const [resetting, setResetting] = useState(false)
  const [switchingTab, setSwitchingTab] = useState(false)

  const [yamlText, setYamlText] = useState('')
  const [yamlValidation, setYamlValidation] = useState<ServicesValidationResult | null>(null)
  const [yamlValidating, setYamlValidating] = useState(false)
  const [yamlNotice, setYamlNotice] = useState<StatusMessage>(null)
  const validationSeqRef = useRef(0)
  const wasOpenRef = useRef(false)

  /** Replace both editors with the store's saved state (after open / save / reset). */
  const loadFromStore = (keepSelection: boolean): void => {
    const latest = useServicesStore.getState()
    const next = cloneConfig(latest.config)
    setDraft(next)
    setSelection((current) => (keepSelection ? reconcileSelection(next, current) : defaultSelection(next)))
    setYamlText(latest.rawYaml)
    setYamlValidation(null)
    setYamlNotice(null)
  }

  // Reset the editor only on the closed -> open transition.
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      loadFromStore(false)
      setStatus(null)
      setTab('visual')
      setMobileView('list')
    }
    wasOpenRef.current = open
  }, [open])

  // Debounced live YAML validation on the YAML tab.
  useEffect(() => {
    if (!open || tab !== 'yaml') return
    const seq = ++validationSeqRef.current
    setYamlValidating(true)
    const timer = window.setTimeout(async () => {
      const result = await validateYaml(yamlText)
      if (validationSeqRef.current === seq) {
        setYamlValidation(result)
        setYamlValidating(false)
      }
    }, 200)
    return () => window.clearTimeout(timer)
  }, [open, tab, yamlText, validateYaml])

  const draftValidation = useMemo(() => validateDraft(draft), [draft])
  const visualDirty = !configsEqual(draft, config)
  const yamlDirty = yamlText !== rawYaml
  const isDirty = tab === 'visual' ? visualDirty : yamlDirty
  const guardClose = useDiscardChangesGuard(isDirty, confirm)

  const selectedGroup: ServiceGroup | null = selection
    ? (draft.groups.find((g) => g.id === selection.groupId) ?? null)
    : null
  const selectedService: Service | null =
    selection?.kind === 'service'
      ? (selectedGroup?.services.find((s) => s.id === selection.serviceId) ?? null)
      : null

  // ---- Draft mutations -----------------------------------------------------

  const mutate = (updater: (prev: ServicesConfig) => ServicesConfig): void => {
    setStatus(null)
    setDraft(updater)
  }

  const updateGroup = (groupId: string, patch: Partial<ServiceGroup>): void =>
    mutate((prev) => ({ groups: prev.groups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)) }))

  const updateService = (groupId: string, serviceId: string, patch: Partial<Service>): void =>
    mutate((prev) => ({
      groups: prev.groups.map((g) =>
        g.id === groupId
          ? { ...g, services: g.services.map((s) => (s.id === serviceId ? { ...s, ...patch } : s)) }
          : g
      )
    }))

  const select = (next: Selection): void => {
    setSelection(next)
    setMobileView('detail')
  }

  const handleAddGroup = (): void => {
    const group = createGroup(draft)
    mutate((prev) => ({ groups: [...prev.groups, group] }))
    select({ kind: 'group', groupId: group.id })
  }

  const handleAddService = (groupId: string): void => {
    const group = draft.groups.find((g) => g.id === groupId)
    if (!group) return
    const service = createService(draft, group)
    updateGroup(groupId, { services: [...group.services, service] })
    select({ kind: 'service', groupId, serviceId: service.id })
  }

  const handleDeleteGroup = async (group: ServiceGroup): Promise<void> => {
    const count = group.services.length
    const ok = await confirm({
      title: `Delete group "${group.name || 'Untitled'}"?`,
      message:
        count > 0
          ? `This also deletes its ${count} ${count === 1 ? 'service' : 'services'}. Nothing is written until you save.`
          : 'Nothing is written until you save.',
      confirmLabel: 'Delete Group',
      tone: 'danger'
    })
    if (!ok) return
    const next = { groups: draft.groups.filter((g) => g.id !== group.id) }
    mutate(() => next)
    setSelection(defaultSelection(next))
    setMobileView('list')
  }

  const handleDeleteService = async (groupId: string, service: Service): Promise<void> => {
    const ok = await confirm({
      title: `Delete service "${service.name || 'Untitled'}"?`,
      message: 'The service is removed from its group. Nothing is written until you save.',
      confirmLabel: 'Delete Service',
      tone: 'danger'
    })
    if (!ok) return
    const group = draft.groups.find((g) => g.id === groupId)
    if (!group) return
    updateGroup(groupId, { services: group.services.filter((s) => s.id !== service.id) })
    setSelection({ kind: 'group', groupId })
  }

  // ---- Tabs (single source of truth) ---------------------------------------

  const handleTabChange = async (next: EditorTab): Promise<void> => {
    if (next === tab || switchingTab) return
    setStatus(null)
    if (next === 'yaml') {
      setYamlText(visualDirty ? serializeDraftYaml(normalizeDraft(draft)) : rawYaml)
      setYamlValidation(null)
      setYamlNotice(null)
      setTab('yaml')
      return
    }

    let nextDraft: ServicesConfig
    if (!yamlDirty) {
      nextDraft = cloneConfig(config)
    } else {
      setSwitchingTab(true)
      const result = await validateYaml(yamlText)
      setSwitchingTab(false)
      if (!result?.valid || !result.data) {
        if (result) setYamlValidation(result)
        setYamlNotice({
          type: 'error',
          message: 'Fix the YAML errors before switching to the Visual Editor.'
        })
        return
      }
      nextDraft = cloneConfig(result.data)
    }
    setDraft(nextDraft)
    setSelection((current) => reconcileSelection(nextDraft, current))
    setYamlNotice(null)
    setTab('visual')
  }

  // ---- Save / reset / import -----------------------------------------------

  const handleSave = async (): Promise<void> => {
    setStatus(null)
    let ok: boolean
    let successMessage: string
    if (tab === 'visual') {
      if (draftValidation.messages.length > 0) return
      ok = await saveConfig(normalizeDraft(draft))
      successMessage = 'Services saved successfully.'
    } else {
      const validation = await validateYaml(yamlText)
      setYamlValidation(validation)
      if (!validation?.valid) {
        setStatus({ type: 'error', message: validation?.error ?? 'Fix YAML errors before saving.' })
        return
      }
      ok = await saveRawYaml(yamlText)
      successMessage = 'services.yaml saved successfully.'
    }
    if (ok) {
      loadFromStore(true)
      setStatus({ type: 'success', message: successMessage })
    } else {
      setStatus({
        type: 'error',
        message: useServicesStore.getState().error ?? 'Failed to save services.'
      })
    }
  }

  const handleResetDefaults = async (): Promise<void> => {
    const ok = await confirm({
      title: 'Reset services to defaults?',
      message:
        'services.yaml will be replaced with the starter catalog. All your groups and services — including unsaved changes — will be lost.',
      confirmLabel: 'Reset Services',
      tone: 'danger'
    })
    if (!ok) return
    setStatus(null)
    setResetting(true)
    const done = await resetServices()
    setResetting(false)
    if (done) {
      loadFromStore(false)
      setMobileView('list')
      setStatus({ type: 'success', message: 'Restored starter catalog defaults.' })
    } else {
      setStatus({
        type: 'error',
        message: useServicesStore.getState().error ?? 'Failed to reset services.'
      })
    }
  }

  const handleRevertYaml = async (): Promise<void> => {
    const ok = await confirm({
      title: 'Discard YAML changes?',
      message: 'The editor will be reset to the saved services.yaml. Your edits will be lost.',
      confirmLabel: 'Reset to Saved',
      tone: 'warning'
    })
    if (!ok) return
    setStatus(null)
    setYamlNotice(null)
    setYamlText(rawYaml)
  }

  const handleImportYaml = async (): Promise<void> => {
    if (yamlDirty) {
      const ok = await confirm({
        title: 'Replace editor contents?',
        message: 'Importing a file replaces the YAML in the editor. Your current edits will be lost.',
        confirmLabel: 'Import File',
        tone: 'warning'
      })
      if (!ok) return
    }
    setStatus(null)
    const res = await window.homeos?.importServicesFile()
    if (!res) {
      setYamlNotice({ type: 'error', message: 'Importing files is not available.' })
      return
    }
    if (!res.ok) {
      setYamlNotice({ type: 'error', message: res.error.message })
      return
    }
    if (res.data.canceled || !res.data.rawYaml) return
    setYamlText(res.data.rawYaml)
    const validation = res.data.validation
    if (validation) setYamlValidation(validation)
    setYamlNotice(
      validation && !validation.valid
        ? { type: 'error', message: validation.error ?? 'Imported YAML has validation errors.' }
        : { type: 'info', message: `Imported ${res.data.filePath ?? 'YAML'}. Review it, then tap Save Changes.` }
    )
  }

  const handleCancel = async (): Promise<void> => {
    if (await guardClose()) closeDialog()
  }

  // ---- Render --------------------------------------------------------------

  const validationSummary: StatusMessage =
    tab === 'visual' && draftValidation.messages.length > 0
      ? {
          type: 'error',
          message:
            draftValidation.messages.length > 1
              ? `${draftValidation.messages[0]} (+${draftValidation.messages.length - 1} more)`
              : draftValidation.messages[0]
        }
      : null

  const saveDisabled =
    !isDirty ||
    saving ||
    resetting ||
    (tab === 'visual'
      ? draftValidation.messages.length > 0
      : yamlValidating || (yamlValidation !== null && !yamlValidation.valid))

  return (
    <SettingsDialogShell
      dialogId="service-manager"
      title="Service Manager"
      description={filePath || 'Edit dashboard groups and services'}
      icon="lucide:layers"
      closeLabel="Close service manager"
      testId="service-manager-dialog"
      size="xl"
      fixedHeight
      withKeyboard
      scrollBody={false}
      onBeforeClose={guardClose}
      headerExtra={<UnsavedChip show={isDirty} />}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          <Button
            variant="danger"
            icon="lucide:rotate-ccw"
            loading={resetting}
            disabled={saving}
            onClick={() => void handleResetDefaults()}
          >
            Reset Defaults
          </Button>
          <span className="flex-1" />
          <Button variant="secondary" onClick={() => void handleCancel()}>
            Cancel
          </Button>
          <Button
            variant="primary"
            icon="lucide:save"
            loading={saving}
            disabled={saveDisabled}
            onClick={() => void handleSave()}
          >
            Save Changes
          </Button>
        </div>
      }
    >
      <div className="flex shrink-0 items-center gap-3 border-b px-4 py-2" style={{ borderColor: 'var(--border-subtle)' }}>
        <Tabs
          tabs={EDITOR_TABS}
          value={tab}
          onChange={(next) => void handleTabChange(next)}
          idPrefix={TAB_PREFIX}
          ariaLabel="Service editor mode"
        />
        {switchingTab && (
          <Icon icon="lucide:loader-2" className="h-4 w-4 animate-spin" role="img" aria-label="Checking YAML" />
        )}
      </div>

      {tab === 'visual' ? (
        <TabPanel idPrefix={TAB_PREFIX} tabId="visual" className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(260px,320px)_1fr]">
            <aside
              aria-label="Groups and services"
              className={cn(
                'min-h-0 flex-col md:flex md:border-r',
                mobileView === 'list' ? 'flex' : 'hidden'
              )}
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <GroupList
                draft={draft}
                selection={selection}
                invalidIds={draftValidation.invalidIds}
                onSelect={select}
                onAddGroup={handleAddGroup}
                onAddService={handleAddService}
                onMoveGroup={(index, dir) => mutate((prev) => ({ groups: moveItem(prev.groups, index, dir) }))}
                onMoveService={(groupId, index, dir) => {
                  const group = draft.groups.find((g) => g.id === groupId)
                  if (group) updateGroup(groupId, { services: moveItem(group.services, index, dir) })
                }}
              />
            </aside>

            <section
              aria-label="Editor"
              className={cn('min-h-0 flex-col md:flex', mobileView === 'detail' ? 'flex' : 'hidden')}
            >
              <div
                className="flex shrink-0 items-center gap-2 border-b px-3 py-1.5"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <Button
                  variant="ghost"
                  icon="lucide:chevron-left"
                  className="md:hidden"
                  onClick={() => setMobileView('list')}
                >
                  All groups
                </Button>
                <p className="min-w-0 truncate px-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                  {selectedGroup ? (
                    <>
                      {selectedGroup.name || 'Untitled group'}
                      {selectedService && <> › {selectedService.name || 'Untitled service'}</>}
                    </>
                  ) : (
                    'Nothing selected'
                  )}
                </p>
              </div>

              <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-5">
                {selectedService && selectedGroup ? (
                  <ServiceEditor
                    key={selectedService.id}
                    service={selectedService}
                    fieldErrors={draftValidation.fields}
                    onChange={(patch) => updateService(selectedGroup.id, selectedService.id, patch)}
                    onDelete={() => void handleDeleteService(selectedGroup.id, selectedService)}
                  />
                ) : selectedGroup ? (
                  <GroupEditor
                    key={selectedGroup.id}
                    group={selectedGroup}
                    fieldErrors={draftValidation.fields}
                    onChange={(patch) => updateGroup(selectedGroup.id, patch)}
                    onAddService={() => handleAddService(selectedGroup.id)}
                    onDelete={() => void handleDeleteGroup(selectedGroup)}
                  />
                ) : (
                  <p className="m-auto text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                    Select or create a group to edit its services.
                  </p>
                )}
              </div>
            </section>
          </div>
        </TabPanel>
      ) : (
        <TabPanel idPrefix={TAB_PREFIX} tabId="yaml" className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <YamlEditor
            value={yamlText}
            onChange={(next) => {
              setStatus(null)
              setYamlNotice(null)
              setYamlText(next)
            }}
            validation={yamlValidation}
            validating={yamlValidating}
            notice={yamlNotice}
            onImport={() => void handleImportYaml()}
            onRevert={() => void handleRevertYaml()}
            canRevert={yamlDirty}
          />
        </TabPanel>
      )}

      {(validationSummary || status) && (
        <div className="shrink-0 px-4 pb-3">
          <StatusBanner
            status={validationSummary ?? status}
            testId="service-manager-status"
            onDismiss={validationSummary ? undefined : () => setStatus(null)}
          />
        </div>
      )}

      {confirmDialog}
    </SettingsDialogShell>
  )
}
