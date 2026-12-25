import { useEffect, useState } from 'react'
import type { Service, ServiceGroup, ServicesConfig } from '@shared/servicesSchemas'
import type { CompanionApi } from '../api'

export function ServicesTab({
  api,
  config,
  rawYaml,
  onSaved,
  onMessage
}: {
  api: CompanionApi
  config: ServicesConfig
  rawYaml: string
  onSaved: (next: ServicesConfig, nextYaml: string) => void
  onMessage: (tone: 'ok' | 'err', text: string) => void
}): React.JSX.Element {
  const [mode, setMode] = useState<'visual' | 'yaml'>('visual')
  const [draft, setDraft] = useState<ServicesConfig>(() => structuredClone(config))
  const [yamlDraft, setYamlDraft] = useState(rawYaml)
  const [yamlError, setYamlError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setDraft(structuredClone(config))
    setYamlDraft(rawYaml)
  }, [config, rawYaml])

  const updateGroup = (gIdx: number, patch: Partial<ServiceGroup>): void => {
    setDraft((prev) => ({
      groups: prev.groups.map((g, i) => (i === gIdx ? { ...g, ...patch } : g))
    }))
  }

  const updateService = (gIdx: number, sIdx: number, patch: Partial<Service>): void => {
    setDraft((prev) => ({
      groups: prev.groups.map((g, i) =>
        i === gIdx
          ? { ...g, services: g.services.map((s, j) => (j === sIdx ? { ...s, ...patch } : s)) }
          : g
      )
    }))
  }

  const addGroup = (): void => {
    const n = draft.groups.length + 1
    setDraft((prev) => ({
      groups: [
        ...prev.groups,
        { id: `group-${Date.now()}`, name: `New Group ${n}`, icon: 'mdi:folder', services: [] }
      ]
    }))
  }

  const addService = (gIdx: number): void => {
    setDraft((prev) => ({
      groups: prev.groups.map((g, i) =>
        i === gIdx
          ? {
              ...g,
              services: [
                ...g.services,
                {
                  id: `svc-${Date.now()}`,
                  name: `New Service ${g.services.length + 1}`,
                  url: 'https://example.com',
                  icon: 'mdi:application',
                  description: '',
                  pinned: false,
                  zoomFactor: 1,
                  refreshIntervalSec: 0,
                  restrictToOrigin: false,
                  healthCheck: true,
                  healthUrl: ''
                }
              ]
            }
          : g
      )
    }))
  }

  const deleteService = (gIdx: number, sIdx: number): void => {
    setDraft((prev) => ({
      groups: prev.groups.map((g, i) =>
        i === gIdx ? { ...g, services: g.services.filter((_, j) => j !== sIdx) } : g
      )
    }))
  }

  const deleteGroup = (gIdx: number): void => {
    if (!window.confirm('Delete this group and all its services?')) return
    setDraft((prev) => ({ groups: prev.groups.filter((_, i) => i !== gIdx) }))
  }

  const handleValidateYaml = async (): Promise<boolean> => {
    try {
      const res = await api.validateServicesYaml(yamlDraft)
      if (!res.valid) {
        setYamlError(res.error ?? 'Invalid YAML')
        return false
      }
      setYamlError(null)
      return true
    } catch (err) {
      setYamlError(err instanceof Error ? err.message : 'Validation failed.')
      return false
    }
  }

  const handleSave = async (): Promise<void> => {
    setBusy(true)
    try {
      if (mode === 'yaml') {
        const ok = await handleValidateYaml()
        if (!ok) return
        const saved = await api.saveServices({ rawYaml: yamlDraft })
        onSaved(saved.config, saved.rawYaml)
        onMessage('ok', `Saved ${saved.stats.totalServices} services.`)
      } else {
        const saved = await api.saveServices({ config: draft })
        onSaved(saved.config, saved.rawYaml)
        onMessage('ok', `Saved ${saved.stats.totalServices} services.`)
      }
    } catch (err) {
      onMessage('err', err instanceof Error ? err.message : 'Failed to save services.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-xl border p-1" style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}>
          <button
            type="button"
            className={`min-h-9 cursor-pointer rounded-lg px-3 text-xs font-medium ${mode === 'visual' ? 'bg-[var(--accent)] text-white' : ''}`}
            onClick={() => setMode('visual')}
          >
            Visual
          </button>
          <button
            type="button"
            className={`min-h-9 cursor-pointer rounded-lg px-3 text-xs font-medium ${mode === 'yaml' ? 'bg-[var(--accent)] text-white' : ''}`}
            onClick={() => setMode('yaml')}
          >
            YAML
          </button>
        </div>

        <div className="flex gap-2">
          {mode === 'visual' && (
            <button type="button" className="c-btn" onClick={addGroup}>
              + Group
            </button>
          )}
          <button type="button" className="c-btn c-btn-primary" disabled={busy} onClick={() => void handleSave()}>
            {busy ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>

      {mode === 'yaml' ? (
        <div className="c-card flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">services.yaml</span>
            <button type="button" className="c-btn min-h-9 py-1 text-xs" onClick={() => void handleValidateYaml()}>
              Validate
            </button>
          </div>
          {yamlError && (
            <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs text-red-200">
              {yamlError}
            </div>
          )}
          <textarea
            value={yamlDraft}
            onChange={(e) => {
              setYamlDraft(e.target.value)
              setYamlError(null)
            }}
            spellCheck={false}
            rows={18}
            aria-label="Services YAML"
            className="c-input font-mono text-xs leading-relaxed"
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {draft.groups.map((group, gIdx) => (
            <section key={group.id} className="c-card flex flex-col gap-3 p-4">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={group.name}
                  onChange={(e) => updateGroup(gIdx, { name: e.target.value })}
                  aria-label="Group name"
                  className="c-input flex-1 font-semibold"
                />
                <button type="button" className="c-btn" onClick={() => addService(gIdx)}>
                  + Service
                </button>
                <button type="button" className="c-btn c-btn-danger" onClick={() => deleteGroup(gIdx)}>
                  Del
                </button>
              </div>

              {group.services.map((svc, sIdx) => (
                <div
                  key={svc.id}
                  className="flex flex-col gap-2 rounded-xl border p-3"
                  style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}
                >
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={svc.name}
                      onChange={(e) => updateService(gIdx, sIdx, { name: e.target.value })}
                      placeholder="Service name"
                      aria-label="Service name"
                      className="c-input"
                    />
                    <input
                      type="url"
                      value={svc.url}
                      onChange={(e) => updateService(gIdx, sIdx, { url: e.target.value })}
                      placeholder="https://..."
                      aria-label="Service URL"
                      className="c-input font-mono text-xs"
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={svc.icon}
                      onChange={(e) => updateService(gIdx, sIdx, { icon: e.target.value })}
                      placeholder="mdi:application"
                      aria-label="Service icon"
                      className="c-input font-mono text-xs"
                    />
                    <input
                      type="url"
                      value={svc.healthUrl}
                      onChange={(e) => updateService(gIdx, sIdx, { healthUrl: e.target.value })}
                      placeholder="Optional health URL"
                      aria-label="Health URL"
                      className="c-input font-mono text-xs"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={svc.pinned}
                        onChange={(e) => updateService(gIdx, sIdx, { pinned: e.target.checked })}
                      />
                      Pinned
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={svc.restrictToOrigin}
                        onChange={(e) => updateService(gIdx, sIdx, { restrictToOrigin: e.target.checked })}
                      />
                      Origin lock
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={svc.healthCheck}
                        onChange={(e) => updateService(gIdx, sIdx, { healthCheck: e.target.checked })}
                      />
                      Health check
                    </label>
                    <button
                      type="button"
                      className="c-btn c-btn-danger ml-auto min-h-9 py-1 text-xs"
                      onClick={() => deleteService(gIdx, sIdx)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
