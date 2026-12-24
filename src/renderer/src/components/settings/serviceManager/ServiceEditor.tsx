import { useEffect, useState } from 'react'
import type { Service, ServiceGroup } from '@shared/servicesSchemas'
import { IconPicker } from '@/components/settings/IconPicker'
import {
  Button,
  Field,
  NumberStepper,
  SettingsSection,
  SettingSwitchRow,
  fieldA11y
} from '@/components/settings/SettingsUI'
import { ZOOM_MAX, ZOOM_MIN, groupFieldKey, serviceFieldKey } from './draftUtils'

export function GroupEditor({
  group,
  fieldErrors,
  onChange,
  onAddService,
  onDelete
}: {
  group: ServiceGroup
  fieldErrors: Record<string, string>
  onChange: (patch: Partial<ServiceGroup>) => void
  onAddService: () => void
  onDelete: () => void
}): React.JSX.Element {
  const nameError = fieldErrors[groupFieldKey(group.id, 'name')]
  return (
    <>
      <SettingsSection title="Group">
        <div className="settings-card flex flex-col gap-4 p-4">
          <Field id="group-name-input" label="Group Name" error={nameError}>
            <input
              {...fieldA11y('group-name-input', { error: nameError })}
              type="text"
              value={group.name}
              onChange={(e) => onChange({ name: e.target.value })}
              className="settings-field"
            />
          </Field>
          <IconPicker
            id="group-icon-input"
            label="Group Icon"
            value={group.icon}
            onChange={(icon) => onChange({ icon })}
            placeholder="mdi:folder"
            testIdPrefix="group-icon"
          />
        </div>
      </SettingsSection>

      <SettingsSection
        title={`Services (${group.services.length})`}
        description={
          group.services.length === 0
            ? 'No services in this group yet.'
            : 'Select a service in the list to edit it. Use the arrows to reorder.'
        }
        action={
          <Button variant="primary" icon="lucide:plus" onClick={onAddService}>
            Add Service
          </Button>
        }
      >
        {null}
      </SettingsSection>

      <SettingsSection title="Danger zone">
        <div className="settings-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <p className="min-w-0 flex-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            Deleting this group also deletes its {group.services.length}{' '}
            {group.services.length === 1 ? 'service' : 'services'}.
          </p>
          <Button
            variant="danger"
            icon="lucide:trash-2"
            onClick={onDelete}
            aria-label={`Delete group ${group.name}`}
          >
            Delete Group
          </Button>
        </div>
      </SettingsSection>
    </>
  )
}

export function ServiceEditor({
  service,
  fieldErrors,
  onChange,
  onDelete
}: {
  service: Service
  fieldErrors: Record<string, string>
  onChange: (patch: Partial<Service>) => void
  onDelete: () => void
}): React.JSX.Element {
  const nameError = fieldErrors[serviceFieldKey(service.id, 'name')]
  const urlError = fieldErrors[serviceFieldKey(service.id, 'url')]
  const refreshError = fieldErrors[serviceFieldKey(service.id, 'refresh')]
  const healthUrlError = fieldErrors[serviceFieldKey(service.id, 'healthUrl')]
  // Local text so partially typed / invalid numbers stay visible (and flagged) instead of being dropped.
  const [refreshText, setRefreshText] = useState(() =>
    Number.isFinite(service.refreshIntervalSec) ? String(service.refreshIntervalSec) : ''
  )

  useEffect(() => {
    if (!Number.isFinite(service.refreshIntervalSec)) return
    setRefreshText((prev) => {
      const trimmed = prev.trim()
      if (/^\d+$/.test(trimmed) && Number(trimmed) === service.refreshIntervalSec) return prev
      return String(service.refreshIntervalSec)
    })
  }, [service.refreshIntervalSec])

  return (
    <>
      <SettingsSection title="Identity">
        <div className="settings-card flex flex-col gap-4 p-4">
          <Field id="service-name-input" label="Service Name" error={nameError}>
            <input
              {...fieldA11y('service-name-input', { error: nameError })}
              type="text"
              value={service.name}
              onChange={(e) => onChange({ name: e.target.value })}
              className="settings-field"
            />
          </Field>
          <IconPicker
            id="service-icon-input"
            label="Icon"
            value={service.icon}
            onChange={(icon) => onChange({ icon })}
            placeholder="mdi:application"
            showQuickPresets
            testIdPrefix="service-icon"
          />
          <Field
            id="service-url-input"
            label="Service URL"
            error={urlError}
            hint="Must start with http:// or https://"
          >
            <input
              {...fieldA11y('service-url-input', { error: urlError, hint: true })}
              type="url"
              inputMode="url"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              value={service.url}
              onChange={(e) => onChange({ url: e.target.value })}
              placeholder="http://10.0.10.200:1880"
              className="settings-field"
            />
          </Field>
        </div>
      </SettingsSection>

      <SettingsSection title="Display & behaviour">
        <div className="settings-card flex flex-col gap-4 p-4">
          <Field id="service-description-input" label="Description" hint="Shown on the dashboard card.">
            <input
              {...fieldA11y('service-description-input', { hint: true })}
              type="text"
              value={service.description}
              onChange={(e) => onChange({ description: e.target.value })}
              placeholder="Short description shown on dashboard card"
              className="settings-field"
            />
          </Field>
        </div>
        <SettingSwitchRow
          id="service-pinned-switch"
          label="Pin to sidebar"
          description="Show this service in the sidebar's pinned list."
          checked={service.pinned}
          onCheckedChange={(pinned) => onChange({ pinned })}
        />
        <SettingSwitchRow
          id="service-restrict-origin-switch"
          label="Restrict to origin"
          description="Block navigation to external websites outside this service's host and port."
          checked={service.restrictToOrigin}
          onCheckedChange={(restrictToOrigin) => onChange({ restrictToOrigin })}
        />
        <SettingSwitchRow
          id="service-health-check-switch"
          label="Health check"
          description="Probe this service to show online/offline status dots."
          checked={service.healthCheck}
          onCheckedChange={(healthCheck) => onChange({ healthCheck })}
        />
        {service.healthCheck && (
          <div className="settings-card flex flex-col gap-4 p-4">
            <Field
              id="service-health-url-input"
              label="Custom Health URL"
              error={healthUrlError}
              hint="Optional. Defaults to the main Service URL."
            >
              <input
                {...fieldA11y('service-health-url-input', { error: healthUrlError, hint: true })}
                type="url"
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={service.healthUrl}
                onChange={(e) => onChange({ healthUrl: e.target.value })}
                placeholder="http://10.0.10.200:1880/api/health"
                className="settings-field"
              />
            </Field>
          </div>
        )}
      </SettingsSection>

      <SettingsSection title="Advanced">
        <div className="settings-card flex flex-col gap-4 p-4">
          <Field
            id="service-refresh-input"
            label="Auto-Refresh Interval (seconds)"
            error={refreshError}
            hint="0 turns auto-refresh off."
          >
            <input
              {...fieldA11y('service-refresh-input', { error: refreshError, hint: true })}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={refreshText}
              onChange={(e) => {
                const text = e.target.value
                setRefreshText(text)
                const trimmed = text.trim()
                const value = trimmed === '' || !/^\d+$/.test(trimmed) ? Number.NaN : Number(trimmed)
                onChange({ refreshIntervalSec: value })
              }}
              className="settings-field max-w-40"
            />
          </Field>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <span id="service-zoom-value-label" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Page Zoom
              </span>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Default zoom when this service opens.
              </p>
            </div>
            <NumberStepper
              id="service-zoom-value"
              label="page zoom"
              value={service.zoomFactor}
              min={ZOOM_MIN}
              max={ZOOM_MAX}
              step={0.1}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => onChange({ zoomFactor: Number(v.toFixed(2)) })}
            />
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title="Danger zone">
        <div className="settings-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <p className="min-w-0 flex-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            Remove this service from its group.
          </p>
          <Button
            variant="danger"
            icon="lucide:trash-2"
            onClick={onDelete}
            aria-label={`Delete service ${service.name}`}
          >
            Delete Service
          </Button>
        </div>
      </SettingsSection>
    </>
  )
}
