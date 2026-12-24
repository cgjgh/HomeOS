import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Switch from '@radix-ui/react-switch'
import { Icon } from '@iconify/react'
import {
  isAllowedServiceUrl,
  normalizeIconName,
  slugifyId,
  type Service,
  type ServiceGroup,
  type ServicesConfig,
  type ServicesValidationResult
} from '@shared/servicesSchemas'
import { cn } from '@/lib/cn'
import { ICON_PRESETS } from '@/lib/servicesFilter'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { VirtualKeyboard } from '@/components/keyboard/VirtualKeyboard'

type EditorTab = 'visual' | 'yaml'

function cloneConfig(config: ServicesConfig): ServicesConfig {
  return {
    groups: config.groups.map((group) => ({
      ...group,
      services: group.services.map((service) => ({ ...service }))
    }))
  }
}

function makeUniqueTempId(prefix: string, existing: Set<string>): string {
  const id = slugifyId(prefix)
  if (!existing.has(id)) return id
  let i = 2
  while (existing.has(`${id}-${i}`)) i++
  return `${id}-${i}`
}

function validateDraftConfig(draft: ServicesConfig): string | null {
  const groupNames = new Set<string>()
  for (const group of draft.groups) {
    const trimmedGroup = group.name.trim()
    if (!trimmedGroup) return 'Every group must have a name.'
    const lowerGroup = trimmedGroup.toLowerCase()
    if (groupNames.has(lowerGroup)) return `Duplicate group name "${trimmedGroup}".`
    groupNames.add(lowerGroup)

    const serviceNames = new Set<string>()
    for (const service of group.services) {
      const trimmedName = service.name.trim()
      if (!trimmedName) return `Group "${trimmedGroup}": every service must have a name.`
      const lowerName = trimmedName.toLowerCase()
      if (serviceNames.has(lowerName)) {
        return `Group "${trimmedGroup}": duplicate service name "${trimmedName}".`
      }
      serviceNames.add(lowerName)

      if (!isAllowedServiceUrl(service.url)) {
        return `Service "${trimmedName}": URL must start with http:// or https://.`
      }
    }
  }
  return null
}

function moveItem<T>(items: T[], fromIndex: number, direction: -1 | 1): T[] {
  const toIndex = fromIndex + direction
  if (toIndex < 0 || toIndex >= items.length) return items
  const next = [...items]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  return next
}

export function ServiceManagerDialog(): React.JSX.Element {
  const activeDialog = useAppStore((s) => s.activeDialog)
  const closeDialog = useAppStore((s) => s.closeDialog)
  const kbVisible = useKeyboardStore((s) => s.visible)

  const config = useServicesStore((s) => s.config)
  const rawYaml = useServicesStore((s) => s.rawYaml)
  const filePath = useServicesStore((s) => s.filePath)
  const saving = useServicesStore((s) => s.saving)
  const storeError = useServicesStore((s) => s.error)
  const saveConfig = useServicesStore((s) => s.saveConfig)
  const saveRawYaml = useServicesStore((s) => s.saveRawYaml)
  const validateYaml = useServicesStore((s) => s.validateYaml)
  const resetServices = useServicesStore((s) => s.resetServices)

  const open = activeDialog === 'service-manager'

  const [tab, setTab] = useState<EditorTab>('visual')
  const [draft, setDraft] = useState<ServicesConfig>(() => cloneConfig(config))
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null)
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null)
  const [visualStatus, setVisualStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  const [yamlText, setYamlText] = useState('')
  const [yamlValidation, setYamlValidation] = useState<ServicesValidationResult | null>(null)
  const [yamlValidating, setYamlValidating] = useState(false)
  const [yamlStatus, setYamlStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const validationSeqRef = useRef(0)
  const wasOpenRef = useRef(false)

  // Reset local editor draft & active tab only when dialog transitions closed -> open
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const nextDraft = cloneConfig(config)
      setDraft(nextDraft)
      setSelectedGroupId(nextDraft.groups[0]?.id ?? null)
      setSelectedServiceId(nextDraft.groups[0]?.services[0]?.id ?? null)
      setVisualStatus(null)
      setYamlText(rawYaml)
      setYamlValidation(null)
      setYamlStatus(null)
      setTab('visual')
    }
    wasOpenRef.current = open
  }, [open, config, rawYaml])

  // Debounced live YAML validation when on YAML tab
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

  const selectedGroup: ServiceGroup | null =
    draft.groups.find((g) => g.id === selectedGroupId) ?? draft.groups[0] ?? null

  const selectedService: Service | null =
    selectedGroup?.services.find((s) => s.id === selectedServiceId) ??
    selectedGroup?.services[0] ??
    null

  const visualValidationError = validateDraftConfig(draft)

  const updateGroup = (groupId: string, updater: (group: ServiceGroup) => ServiceGroup): void => {
    setVisualStatus(null)
    setDraft((prev) => ({
      groups: prev.groups.map((g) => (g.id === groupId ? updater(g) : g))
    }))
  }

  const handleAddGroup = (): void => {
    setVisualStatus(null)
    const usedIds = new Set(draft.groups.map((g) => g.id))
    const usedNames = new Set(draft.groups.map((g) => g.name.toLowerCase()))
    let name = 'New Group'
    let counter = 2
    while (usedNames.has(name.toLowerCase())) {
      name = `New Group ${counter++}`
    }
    const newGroup: ServiceGroup = {
      id: makeUniqueTempId(name, usedIds),
      name,
      icon: 'mdi:folder',
      services: []
    }
    setDraft((prev) => ({ groups: [...prev.groups, newGroup] }))
    setSelectedGroupId(newGroup.id)
    setSelectedServiceId(null)
  }

  const handleDeleteGroup = (groupId: string): void => {
    setVisualStatus(null)
    setDraft((prev) => {
      const nextGroups = prev.groups.filter((g) => g.id !== groupId)
      if (selectedGroup?.id === groupId) {
        setSelectedGroupId(nextGroups[0]?.id ?? null)
        setSelectedServiceId(nextGroups[0]?.services[0]?.id ?? null)
      }
      return { groups: nextGroups }
    })
  }

  const handleMoveGroup = (index: number, direction: -1 | 1): void => {
    setVisualStatus(null)
    setDraft((prev) => ({ groups: moveItem(prev.groups, index, direction) }))
  }

  const handleAddService = (): void => {
    if (!selectedGroup) return
    setVisualStatus(null)
    const usedIds = new Set(draft.groups.flatMap((g) => g.services.map((s) => s.id)))
    const usedNames = new Set(selectedGroup.services.map((s) => s.name.toLowerCase()))
    let name = 'New Service'
    let counter = 2
    while (usedNames.has(name.toLowerCase())) {
      name = `New Service ${counter++}`
    }
    const newService: Service = {
      id: makeUniqueTempId(`${selectedGroup.id}-${name}`, usedIds),
      name,
      url: 'https://example.com',
      icon: 'mdi:application',
      description: '',
      pinned: false,
      zoomFactor: 1,
      refreshIntervalSec: 0
    }
    updateGroup(selectedGroup.id, (g) => ({
      ...g,
      services: [...g.services, newService]
    }))
    setSelectedServiceId(newService.id)
  }

  const handleDeleteService = (groupId: string, serviceId: string): void => {
    setVisualStatus(null)
    updateGroup(groupId, (g) => {
      const nextServices = g.services.filter((s) => s.id !== serviceId)
      if (selectedService?.id === serviceId) {
        setSelectedServiceId(nextServices[0]?.id ?? null)
      }
      return { ...g, services: nextServices }
    })
  }

  const handleMoveService = (groupId: string, index: number, direction: -1 | 1): void => {
    setVisualStatus(null)
    updateGroup(groupId, (g) => ({
      ...g,
      services: moveItem(g.services, index, direction)
    }))
  }

  const handleUpdateService = (groupId: string, serviceId: string, patch: Partial<Service>): void => {
    updateGroup(groupId, (g) => ({
      ...g,
      services: g.services.map((s) => (s.id === serviceId ? { ...s, ...patch } : s))
    }))
  }

  const handleSaveVisual = async (): Promise<void> => {
    const error = validateDraftConfig(draft)
    if (error) {
      setVisualStatus({ type: 'error', message: error })
      return
    }
    const normalized: ServicesConfig = {
      groups: draft.groups.map((group) => ({
        ...group,
        name: group.name.trim(),
        icon: normalizeIconName(group.icon),
        services: group.services.map((service) => ({
          ...service,
          name: service.name.trim(),
          url: service.url.trim(),
          icon: normalizeIconName(service.icon)
        }))
      }))
    }
    const ok = await saveConfig(normalized)
    if (ok) {
      const latest = useServicesStore.getState()
      setDraft(cloneConfig(latest.config))
      setYamlText(latest.rawYaml)
      setVisualStatus({ type: 'success', message: 'Services saved successfully.' })
    } else {
      setVisualStatus({
        type: 'error',
        message: useServicesStore.getState().error ?? 'Failed to save services.'
      })
    }
  }

  const handleValidateYamlNow = async (): Promise<void> => {
    const seq = ++validationSeqRef.current
    setYamlValidating(true)
    const result = await validateYaml(yamlText)
    if (validationSeqRef.current === seq) {
      setYamlValidation(result)
      setYamlValidating(false)
    }
  }

  const handleSaveYaml = async (): Promise<void> => {
    const validation = await validateYaml(yamlText)
    setYamlValidation(validation)
    if (!validation || !validation.valid) {
      setYamlStatus({
        type: 'error',
        message: validation?.error ?? 'Fix YAML errors before saving.'
      })
      return
    }
    const ok = await saveRawYaml(yamlText)
    if (ok) {
      const latest = useServicesStore.getState()
      const nextDraft = cloneConfig(latest.config)
      setDraft(nextDraft)
      setSelectedGroupId(nextDraft.groups[0]?.id ?? null)
      setSelectedServiceId(nextDraft.groups[0]?.services[0]?.id ?? null)
      setYamlText(latest.rawYaml)
      setYamlStatus({ type: 'success', message: 'services.yaml saved successfully.' })
    } else {
      setYamlStatus({
        type: 'error',
        message: useServicesStore.getState().error ?? 'Failed to save services.yaml.'
      })
    }
  }

  const handleResetDefaults = async (): Promise<void> => {
    const ok = await resetServices()
    if (ok) {
      const latest = useServicesStore.getState()
      const nextDraft = cloneConfig(latest.config)
      setDraft(nextDraft)
      setSelectedGroupId(nextDraft.groups[0]?.id ?? null)
      setSelectedServiceId(nextDraft.groups[0]?.services[0]?.id ?? null)
      setYamlText(latest.rawYaml)
      setVisualStatus({ type: 'success', message: 'Restored starter catalog defaults.' })
      setYamlStatus({ type: 'success', message: 'Restored starter catalog defaults.' })
    }
  }

  const handleImportYaml = async (): Promise<void> => {
    const res = await window.homeos?.importServicesFile()
    if (!res) return
    if (!res.ok) {
      setYamlStatus({ type: 'error', message: res.error.message })
      return
    }
    if (res.data.canceled || !res.data.rawYaml) return
    setTab('yaml')
    setYamlText(res.data.rawYaml)
    if (res.data.validation) {
      setYamlValidation(res.data.validation)
      setYamlStatus(
        res.data.validation.valid
          ? { type: 'success', message: `Imported ${res.data.filePath ?? 'YAML'}. Review and click Save YAML.` }
          : { type: 'error', message: res.data.validation.error ?? 'Imported YAML has validation errors.' }
      )
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(nextOpen) => !nextOpen && closeDialog()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
        <Dialog.Content
          data-testid="service-manager-dialog"
          onPointerDownOutside={(e) => {
            if (e.target instanceof Element && e.target.closest('[data-testid="virtual-keyboard"]')) {
              e.preventDefault()
            }
          }}
          onInteractOutside={(e) => {
            if (e.target instanceof Element && e.target.closest('[data-testid="virtual-keyboard"]')) {
              e.preventDefault()
            }
          }}
          className={cn(
            'fixed left-1/2 z-50 flex w-[min(95vw,980px)] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border shadow-2xl outline-none',
            kbVisible
              ? 'top-3 h-[calc(100vh-300px)]'
              : 'top-1/2 h-[min(88vh,760px)] -translate-y-1/2'
          )}
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)'
          }}
        >
          {/* Header */}
          <div
            className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-6 py-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2.5">
              <Icon icon="lucide:layers" className="h-5 w-5" style={{ color: 'var(--accent)' }} />
              <div>
                <Dialog.Title className="text-lg font-semibold leading-tight">
                  Service Manager
                </Dialog.Title>
                {filePath && (
                  <p className="max-w-md truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {filePath}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div
                role="tablist"
                aria-label="Service editor mode"
                className="flex rounded-xl border p-1"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'visual'}
                  onClick={() => setTab('visual')}
                  className={cn(
                    'flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors',
                    tab === 'visual' ? 'bg-[var(--accent)] text-white' : 'hover:bg-[var(--bg-hover)]'
                  )}
                >
                  <Icon icon="lucide:layout-grid" className="h-3.5 w-3.5" />
                  Visual Editor
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'yaml'}
                  onClick={() => setTab('yaml')}
                  className={cn(
                    'flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors',
                    tab === 'yaml' ? 'bg-[var(--accent)] text-white' : 'hover:bg-[var(--bg-hover)]'
                  )}
                >
                  <Icon icon="lucide:file-code-2" className="h-3.5 w-3.5" />
                  YAML Editor
                </button>
              </div>

              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close service manager"
                  className="touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
                >
                  <Icon icon="lucide:x" className="h-5 w-5" />
                </button>
              </Dialog.Close>
            </div>
          </div>

          {/* Body */}
          {tab === 'visual' ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="grid min-h-0 flex-1 grid-cols-1 divide-y overflow-hidden md:grid-cols-[260px_1fr] md:divide-x md:divide-y-0" style={{ borderColor: 'var(--border-subtle)' }}>
                {/* Groups column */}
                <div className="flex min-h-0 flex-col gap-2 overflow-y-auto p-4" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                      Groups ({draft.groups.length})
                    </h3>
                    <button
                      type="button"
                      onClick={handleAddGroup}
                      className="flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-white"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <Icon icon="lucide:plus" className="h-3.5 w-3.5" />
                      Add Group
                    </button>
                  </div>

                  {draft.groups.length === 0 ? (
                    <div
                      className="rounded-xl border border-dashed p-4 text-center text-xs"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                    >
                      No groups yet. Click Add Group.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {draft.groups.map((group, idx) => {
                        const isSelected = selectedGroup?.id === group.id
                        return (
                          <div
                            key={group.id}
                            className={cn(
                              'flex items-center gap-1 rounded-xl border p-1.5 transition-colors',
                              isSelected
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                : 'hover:bg-[var(--bg-hover)]'
                            )}
                            style={!isSelected ? { borderColor: 'var(--border-subtle)' } : undefined}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedGroupId(group.id)
                                setSelectedServiceId(group.services[0]?.id ?? null)
                              }}
                              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-1.5 py-1 text-left"
                            >
                              <Icon icon={normalizeIconName(group.icon)} className="h-4 w-4 shrink-0" />
                              <span className="truncate text-sm font-medium">{group.name || 'Untitled'}</span>
                              <span className="ml-auto text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                {group.services.length}
                              </span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Move group ${group.name} up`}
                              disabled={idx === 0}
                              onClick={() => handleMoveGroup(idx, -1)}
                              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-elevated)] disabled:opacity-30"
                            >
                              <Icon icon="lucide:chevron-up" className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Move group ${group.name} down`}
                              disabled={idx === draft.groups.length - 1}
                              onClick={() => handleMoveGroup(idx, 1)}
                              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-elevated)] disabled:opacity-30"
                            >
                              <Icon icon="lucide:chevron-down" className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Group + Services Editor column */}
                <div className="flex min-h-0 flex-col gap-5 overflow-y-auto p-5">
                  {!selectedGroup ? (
                    <div className="flex h-full items-center justify-center text-sm" style={{ color: 'var(--text-muted)' }}>
                      Select or create a group to edit its services.
                    </div>
                  ) : (
                    <>
                      <div
                        className="rounded-xl border p-4"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: 'var(--border-subtle)'
                        }}
                      >
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                            Group Settings
                          </h3>
                          <button
                            type="button"
                            aria-label={`Delete group ${selectedGroup.name}`}
                            onClick={() => handleDeleteGroup(selectedGroup.id)}
                            className="flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 text-xs font-medium text-red-400 hover:bg-red-500/20"
                          >
                            <Icon icon="lucide:trash-2" className="h-3.5 w-3.5" />
                            Delete Group
                          </button>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="flex flex-col gap-1 text-xs font-medium">
                            Group Name
                            <input
                              type="text"
                              value={selectedGroup.name}
                              onChange={(e) =>
                                updateGroup(selectedGroup.id, (g) => ({ ...g, name: e.target.value }))
                              }
                              className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                borderColor: 'var(--border-subtle)'
                              }}
                            />
                          </label>

                          <label className="flex flex-col gap-1 text-xs font-medium">
                            Group Icon
                            <div className="flex items-center gap-2">
                              <div
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  borderColor: 'var(--border-subtle)'
                                }}
                              >
                                <Icon icon={normalizeIconName(selectedGroup.icon)} className="h-5 w-5" />
                              </div>
                              <input
                                type="text"
                                value={selectedGroup.icon}
                                onChange={(e) =>
                                  updateGroup(selectedGroup.id, (g) => ({ ...g, icon: e.target.value }))
                                }
                                placeholder="mdi:folder"
                                className="h-10 min-w-0 flex-1 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  borderColor: 'var(--border-subtle)'
                                }}
                              />
                            </div>
                          </label>
                        </div>
                      </div>

                      <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                            Services ({selectedGroup.services.length})
                          </h3>
                          <button
                            type="button"
                            onClick={handleAddService}
                            className="flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-white"
                            style={{ backgroundColor: 'var(--accent)' }}
                          >
                            <Icon icon="lucide:plus" className="h-3.5 w-3.5" />
                            Add Service
                          </button>
                        </div>

                        {selectedGroup.services.length === 0 ? (
                          <div
                            className="rounded-xl border border-dashed p-5 text-center text-xs"
                            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                          >
                            No services in this group yet. Click Add Service.
                          </div>
                        ) : (
                          <div className="flex flex-col gap-1.5">
                            {selectedGroup.services.map((service, idx) => {
                              const isSelected = selectedService?.id === service.id
                              return (
                                <div
                                  key={service.id}
                                  className={cn(
                                    'flex items-center gap-1 rounded-xl border p-1.5',
                                    isSelected
                                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                      : 'hover:bg-[var(--bg-hover)]'
                                  )}
                                  style={!isSelected ? { borderColor: 'var(--border-subtle)' } : undefined}
                                >
                                  <button
                                    type="button"
                                    onClick={() => setSelectedServiceId(service.id)}
                                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-1.5 py-1 text-left"
                                  >
                                    <Icon icon={normalizeIconName(service.icon)} className="h-4 w-4 shrink-0" />
                                    <span className="truncate text-sm font-medium">{service.name || 'Untitled'}</span>
                                    <span className="hidden truncate text-xs sm:inline" style={{ color: 'var(--text-muted)' }}>
                                      {service.url}
                                    </span>
                                    {service.pinned && (
                                      <Icon icon="mdi:pin" className="ml-auto h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Move service ${service.name} up`}
                                    disabled={idx === 0}
                                    onClick={() => handleMoveService(selectedGroup.id, idx, -1)}
                                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-elevated)] disabled:opacity-30"
                                  >
                                    <Icon icon="lucide:chevron-up" className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Move service ${service.name} down`}
                                    disabled={idx === selectedGroup.services.length - 1}
                                    onClick={() => handleMoveService(selectedGroup.id, idx, 1)}
                                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-elevated)] disabled:opacity-30"
                                  >
                                    <Icon icon="lucide:chevron-down" className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Delete service ${service.name}`}
                                    onClick={() => handleDeleteService(selectedGroup.id, service.id)}
                                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-red-400 hover:bg-red-500/15"
                                  >
                                    <Icon icon="lucide:trash-2" className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )
                            })}
                          </div>
                        )}

                        {selectedService && (
                          <div
                            className="mt-1 flex flex-col gap-3 rounded-xl border p-4"
                            style={{
                              backgroundColor: 'var(--bg-elevated)',
                              borderColor: 'var(--border-subtle)'
                            }}
                          >
                            <h4 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                              Edit Service
                            </h4>

                            <div className="grid gap-3 sm:grid-cols-2">
                              <label className="flex flex-col gap-1 text-xs font-medium">
                                Service Name
                                <input
                                  type="text"
                                  value={selectedService.name}
                                  onChange={(e) =>
                                    handleUpdateService(selectedGroup.id, selectedService.id, {
                                      name: e.target.value
                                    })
                                  }
                                  className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                                  style={{
                                    backgroundColor: 'var(--bg-surface)',
                                    borderColor: 'var(--border-subtle)'
                                  }}
                                />
                              </label>

                              <label className="flex flex-col gap-1 text-xs font-medium">
                                Service URL
                                <input
                                  type="url"
                                  value={selectedService.url}
                                  onChange={(e) =>
                                    handleUpdateService(selectedGroup.id, selectedService.id, {
                                      url: e.target.value
                                    })
                                  }
                                  placeholder="http://10.0.10.200:1880"
                                  className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                                  style={{
                                    backgroundColor: 'var(--bg-surface)',
                                    borderColor: isAllowedServiceUrl(selectedService.url)
                                      ? 'var(--border-subtle)'
                                      : 'var(--danger)'
                                  }}
                                />
                              </label>
                            </div>

                            <label className="flex flex-col gap-1 text-xs font-medium">
                              Description
                              <input
                                type="text"
                                value={selectedService.description}
                                onChange={(e) =>
                                  handleUpdateService(selectedGroup.id, selectedService.id, {
                                    description: e.target.value
                                  })
                                }
                                placeholder="Short description shown on dashboard card"
                                className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  borderColor: 'var(--border-subtle)'
                                }}
                              />
                            </label>

                            <label className="flex flex-col gap-1 text-xs font-medium">
                              Auto-Refresh Interval (seconds, 0 = off)
                              <input
                                type="number"
                                min={0}
                                max={86400}
                                step={10}
                                value={selectedService.refreshIntervalSec}
                                onChange={(e) => {
                                  const val = Number(e.target.value)
                                  if (Number.isInteger(val) && val >= 0 && val <= 86400) {
                                    handleUpdateService(selectedGroup.id, selectedService.id, {
                                      refreshIntervalSec: val
                                    })
                                  }
                                }}
                                className="h-10 w-36 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  borderColor: 'var(--border-subtle)'
                                }}
                              />
                            </label>

                            <div className="flex flex-col gap-2">
                              <label className="flex flex-col gap-1 text-xs font-medium">
                                Icon (Iconify name)
                                <div className="flex items-center gap-2">
                                  <div
                                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border"
                                    style={{
                                      backgroundColor: 'var(--bg-surface)',
                                      borderColor: 'var(--border-subtle)'
                                    }}
                                  >
                                    <Icon icon={normalizeIconName(selectedService.icon)} className="h-5 w-5" />
                                  </div>
                                  <input
                                    type="text"
                                    value={selectedService.icon}
                                    onChange={(e) =>
                                      handleUpdateService(selectedGroup.id, selectedService.id, {
                                        icon: e.target.value
                                      })
                                    }
                                    placeholder="mdi:application"
                                    className="h-10 min-w-0 flex-1 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                                    style={{
                                      backgroundColor: 'var(--bg-surface)',
                                      borderColor: 'var(--border-subtle)'
                                    }}
                                  />
                                </div>
                              </label>

                              <div className="flex flex-wrap gap-1.5">
                                {ICON_PRESETS.slice(0, 12).map((iconName) => {
                                  const selected = normalizeIconName(selectedService.icon) === iconName
                                  return (
                                    <button
                                      key={iconName}
                                      type="button"
                                      title={iconName}
                                      aria-label={`Choose icon ${iconName}`}
                                      onClick={() =>
                                        handleUpdateService(selectedGroup.id, selectedService.id, {
                                          icon: iconName
                                        })
                                      }
                                      className={cn(
                                        'flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors',
                                        selected
                                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                          : 'hover:bg-[var(--bg-hover)]'
                                      )}
                                      style={!selected ? { borderColor: 'var(--border-subtle)' } : undefined}
                                    >
                                      <Icon icon={iconName} className="h-4 w-4" />
                                    </button>
                                  )
                                })}
                              </div>
                            </div>

                            <div className="flex items-center justify-between pt-1">
                              <label htmlFor="service-pinned-switch" className="cursor-pointer text-sm font-medium">
                                Pin to sidebar
                              </label>
                              <Switch.Root
                                id="service-pinned-switch"
                                checked={selectedService.pinned}
                                onCheckedChange={(checked) =>
                                  handleUpdateService(selectedGroup.id, selectedService.id, {
                                    pinned: checked
                                  })
                                }
                                className="relative h-7 w-12 cursor-pointer rounded-full border border-transparent transition-colors data-[state=checked]:bg-[var(--accent)] data-[state=unchecked]:bg-zinc-600"
                              >
                                <Switch.Thumb className="block h-5.5 w-5.5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[22px]" />
                              </Switch.Root>
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Visual footer */}
              <div
                className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t px-6 py-3.5"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="min-w-0 text-xs">
                  {visualValidationError ? (
                    <span className="font-medium text-red-400" role="alert">
                      {visualValidationError}
                    </span>
                  ) : visualStatus ? (
                    <span
                      className={cn(
                        'font-medium',
                        visualStatus.type === 'success' ? 'text-emerald-400' : 'text-red-400'
                      )}
                    >
                      {visualStatus.message}
                    </span>
                  ) : storeError ? (
                    <span className="text-red-400">{storeError}</span>
                  ) : (
                    <span style={{ color: 'var(--text-muted)' }}>
                      Changes save atomically to services.yaml
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleResetDefaults()}
                    className="touch-target cursor-pointer rounded-xl border px-3.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    Reset Defaults
                  </button>
                  <button
                    type="button"
                    onClick={closeDialog}
                    className="touch-target cursor-pointer rounded-xl border px-3.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={saving || Boolean(visualValidationError)}
                    onClick={() => void handleSaveVisual()}
                    className="touch-target cursor-pointer rounded-xl px-4 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    {saving ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="flex min-h-0 flex-1 flex-col gap-3 p-5">
                <div
                  data-testid="yaml-validation-banner"
                  className={cn(
                    'flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs',
                    yamlValidating
                      ? 'border-zinc-500/40 bg-zinc-500/10 text-zinc-300'
                      : yamlValidation?.valid
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : yamlValidation
                          ? 'border-red-500/40 bg-red-500/10 text-red-300'
                          : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Icon
                      icon={
                        yamlValidating
                          ? 'lucide:loader-circle'
                          : yamlValidation?.valid
                            ? 'lucide:check-circle-2'
                            : yamlValidation
                              ? 'lucide:alert-circle'
                              : 'lucide:info'
                      }
                      className={cn('h-4 w-4 shrink-0', yamlValidating && 'animate-spin')}
                    />
                    <span>
                      {yamlValidating
                        ? 'Validating YAML...'
                        : yamlValidation?.valid && yamlValidation.stats
                          ? `Valid YAML · ${yamlValidation.stats.totalGroups} groups · ${yamlValidation.stats.totalServices} services · ${yamlValidation.stats.pinnedServices} pinned`
                          : yamlValidation?.error
                            ? yamlValidation.error
                            : 'Edit YAML below to validate against the HomeOS schema.'}
                    </span>
                  </div>

                  {yamlValidation && !yamlValidation.valid && yamlValidation.line !== undefined && (
                    <span className="rounded bg-red-500/20 px-2 py-0.5 font-mono text-[11px]">
                      Line {yamlValidation.line}
                      {yamlValidation.column !== undefined ? `, Col ${yamlValidation.column}` : ''}
                    </span>
                  )}
                </div>

                <textarea
                  data-testid="yaml-editor"
                  aria-label="Services YAML editor"
                  value={yamlText}
                  onChange={(e) => {
                    setYamlStatus(null)
                    setYamlText(e.target.value)
                  }}
                  spellCheck={false}
                  className="min-h-0 flex-1 resize-none rounded-xl border p-4 font-mono text-xs leading-relaxed outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)'
                  }}
                />

                {yamlValidation && !yamlValidation.valid && yamlValidation.issues && yamlValidation.issues.length > 1 && (
                  <ul className="max-h-24 list-inside list-disc overflow-y-auto rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs text-red-300">
                    {yamlValidation.issues.map((issue, idx) => (
                      <li key={idx}>
                        {issue.path ? `${issue.path}: ` : ''}
                        {issue.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* YAML footer */}
              <div
                className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t px-6 py-3.5"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="text-xs">
                  {yamlStatus ? (
                    <span
                      className={cn(
                        'font-medium',
                        yamlStatus.type === 'success' ? 'text-emerald-400' : 'text-red-400'
                      )}
                    >
                      {yamlStatus.message}
                    </span>
                  ) : (
                    <span style={{ color: 'var(--text-muted)' }}>
                      Validates syntax, URL protocols, and duplicate names
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleImportYaml()}
                    className="touch-target cursor-pointer rounded-xl border px-3.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    Import YAML
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleValidateYamlNow()}
                    className="touch-target cursor-pointer rounded-xl border px-3.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    Validate
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setYamlText(rawYaml)
                      setYamlStatus(null)
                    }}
                    className="touch-target cursor-pointer rounded-xl border px-3.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    Reset to Saved
                  </button>
                  <button
                    type="button"
                    disabled={saving || yamlValidating || (yamlValidation !== null && !yamlValidation.valid)}
                    onClick={() => void handleSaveYaml()}
                    className="touch-target cursor-pointer rounded-xl px-4 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    {saving ? 'Saving...' : 'Save YAML'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </Dialog.Content>
        <VirtualKeyboard floating />
      </Dialog.Portal>
    </Dialog.Root>
  )
}
