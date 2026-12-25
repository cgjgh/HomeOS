import { useState } from 'react'
import type { RemoteStatusSummary, RemoteToastTone } from '@shared/remoteSchemas'
import type { ServiceHealthMap, ServicesConfig } from '@shared/servicesSchemas'
import type { HardwareControlsState } from '@shared/systemSchemas'
import type { CompanionApi } from '../api'

export function ControlTab({
  api,
  status,
  services,
  health,
  hardware,
  onRefresh,
  onMessage
}: {
  api: CompanionApi
  status: RemoteStatusSummary | null
  services: ServicesConfig
  health: ServiceHealthMap
  hardware: HardwareControlsState | null
  onRefresh: () => Promise<void>
  onMessage: (tone: 'ok' | 'err', text: string) => void
}): React.JSX.Element {
  const [notifyTitle, setNotifyTitle] = useState('HomeOS')
  const [notifyText, setNotifyText] = useState('')
  const [notifyTone, setNotifyTone] = useState<RemoteToastTone>('info')
  const [unlockPass, setUnlockPass] = useState('')
  const [showUnlock, setShowUnlock] = useState(false)
  const [busy, setBusy] = useState(false)

  const run = async (label: string, fn: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    try {
      await fn()
      onMessage('ok', label)
      await onRefresh()
    } catch (err) {
      onMessage('err', err instanceof Error ? err.message : 'Action failed.')
    } finally {
      setBusy(false)
    }
  }

  const handlePower = async (action: 'reboot' | 'shutdown' | 'relaunch' | 'quit'): Promise<void> => {
    if (!window.confirm(`Confirm ${action} on kiosk "${status?.hostname ?? 'HomeOS'}"?`)) return
    await run(`Sent ${action} command.`, () => api.powerAction(action))
  }

  const activeServiceId = status?.poolStatus.activeServiceId ?? null
  const isLocked = Boolean(status?.lockState.isLocked)

  return (
    <div className="flex flex-col gap-4">
      {/* Status overview */}
      <section className="c-card flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold">{status?.hostname ?? 'HomeOS Kiosk'}</div>
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              v{status?.appInfo.version ?? '—'} · {status?.appInfo.platform ?? '—'}/{status?.appInfo.arch ?? '—'}
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span
              className={`rounded-full px-2.5 py-1 font-medium ${
                isLocked ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {isLocked ? 'Locked' : 'Unlocked'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-xl p-2.5" style={{ background: 'var(--bg-elevated)' }}>
            <div style={{ color: 'var(--text-muted)' }}>CPU</div>
            <div className="mt-0.5 text-sm font-semibold tabular-nums">
              {status?.stats?.cpu ? `${status.stats.cpu.usagePercent}%` : '—'}
            </div>
          </div>
          <div className="rounded-xl p-2.5" style={{ background: 'var(--bg-elevated)' }}>
            <div style={{ color: 'var(--text-muted)' }}>RAM</div>
            <div className="mt-0.5 text-sm font-semibold tabular-nums">
              {status?.stats?.memory ? `${status.stats.memory.usagePercent}%` : '—'}
            </div>
          </div>
          <div className="rounded-xl p-2.5" style={{ background: 'var(--bg-elevated)' }}>
            <div style={{ color: 'var(--text-muted)' }}>Temp</div>
            <div className="mt-0.5 text-sm font-semibold tabular-nums">
              {status?.stats?.cpu?.temperatureC != null ? `${Math.round(status.stats.cpu.temperatureC)}°C` : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* Quick actions / unstick */}
      <section className="c-card flex flex-col gap-3 p-4">
        <h2 className="text-sm font-semibold">Unstick &amp; Quick Actions</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button type="button" className="c-btn" disabled={busy} onClick={() => void run('Returned to Dashboard.', () => api.goHome())}>
            Dashboard
          </button>
          <button type="button" className="c-btn" disabled={busy} onClick={() => void run('Reloaded view.', () => api.reload(false))}>
            Reload
          </button>
          <button type="button" className="c-btn" disabled={busy} onClick={() => void run('Force-reloaded view.', () => api.reload(true))}>
            Force Reload
          </button>
          {activeServiceId && (
            <button
              type="button"
              className="c-btn"
              disabled={busy}
              onClick={() => void run('Cleared service session.', () => api.clearServiceSession(activeServiceId))}
            >
              Clear Session
            </button>
          )}
          {isLocked ? (
            <button type="button" className="c-btn c-btn-primary" disabled={busy} onClick={() => setShowUnlock((v) => !v)}>
              Unlock Screen
            </button>
          ) : status?.lockState.hasPassword ? (
            <button type="button" className="c-btn" disabled={busy} onClick={() => void run('Locked kiosk screen.', () => api.lock())}>
              Lock Screen
            </button>
          ) : null}
          <button type="button" className="c-btn" disabled={busy} onClick={() => void handlePower('relaunch')}>
            Relaunch App
          </button>
          <button type="button" className="c-btn c-btn-danger" disabled={busy} onClick={() => void handlePower('reboot')}>
            Reboot
          </button>
          <button type="button" className="c-btn c-btn-danger" disabled={busy} onClick={() => void handlePower('shutdown')}>
            Shutdown
          </button>
        </div>

        {showUnlock && (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!unlockPass) return
              void run('Unlocked kiosk screen.', async () => {
                await api.unlock(unlockPass)
                setUnlockPass('')
                setShowUnlock(false)
              })
            }}
          >
            <input
              type="password"
              value={unlockPass}
              onChange={(e) => setUnlockPass(e.target.value)}
              placeholder="Lock screen password / PIN"
              aria-label="Lock screen password"
              className="c-input flex-1"
            />
            <button type="submit" className="c-btn c-btn-primary" disabled={busy || !unlockPass}>
              Unlock
            </button>
          </form>
        )}
      </section>

      {/* Services quick launch */}
      <section className="c-card flex flex-col gap-3 p-4">
        <h2 className="text-sm font-semibold">Launch Service on Kiosk</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {services.groups.flatMap((g) =>
            g.services.map((svc) => {
              const active = activeServiceId === svc.id
              const h = health[svc.id]
              return (
                <button
                  key={svc.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void run(`Opened ${svc.name} on kiosk.`, () => api.openService(svc.id))}
                  className="c-btn justify-between text-left"
                  style={active ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' } : undefined}
                >
                  <span className="truncate">{svc.name}</span>
                  {h && (
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        h.status === 'online' ? 'bg-emerald-400' : h.status === 'offline' ? 'bg-red-400' : 'bg-zinc-500'
                      }`}
                    />
                  )}
                </button>
              )
            })
          )}
        </div>
      </section>

      {/* Display & Audio */}
      {hardware && (
        <section className="c-card flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Display &amp; Audio</h2>
            <button
              type="button"
              className="c-btn"
              disabled={busy || !hardware.blankSupported}
              onClick={() => void run('Blanked display.', () => api.blankScreen())}
            >
              Blank Screen
            </button>
          </div>
          {hardware.brightness.supported && hardware.brightness.percent !== null && (
            <label className="flex flex-col gap-1 text-xs">
              <span className="flex justify-between">
                <span>Brightness</span>
                <span className="tabular-nums">{hardware.brightness.percent}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={hardware.brightness.percent}
                onChange={(e) => void run(`Brightness ${e.target.value}%`, () => api.setBrightness(Number(e.target.value)))}
              />
            </label>
          )}
          {hardware.volume.supported && hardware.volume.percent !== null && (
            <div className="flex flex-col gap-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="flex justify-between">
                  <span>Volume</span>
                  <span className="tabular-nums">
                    {hardware.volume.muted ? 'Muted' : `${hardware.volume.percent}%`}
                  </span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={hardware.volume.percent}
                  onChange={(e) => void run(`Volume ${e.target.value}%`, () => api.setVolume(Number(e.target.value)))}
                />
              </label>
              <button
                type="button"
                className="c-btn self-start"
                onClick={() => void run(hardware.volume.muted ? 'Unmuted audio.' : 'Muted audio.', () => api.setMuted(!hardware.volume.muted))}
              >
                {hardware.volume.muted ? 'Unmute' : 'Mute'}
              </button>
            </div>
          )}
        </section>
      )}

      {/* Send notification to kiosk */}
      <section className="c-card flex flex-col gap-3 p-4">
        <h2 className="text-sm font-semibold">Send Notification to Screen</h2>
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!notifyText.trim()) return
            void run('Sent notification to kiosk.', async () => {
              await api.notify({ title: notifyTitle.trim() || 'HomeOS', message: notifyText.trim(), tone: notifyTone })
              setNotifyText('')
            })
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={notifyTitle}
              onChange={(e) => setNotifyTitle(e.target.value)}
              placeholder="Title"
              aria-label="Notification title"
              className="c-input"
            />
            <select
              value={notifyTone}
              onChange={(e) => setNotifyTone(e.target.value as RemoteToastTone)}
              aria-label="Notification tone"
              className="c-input"
            >
              <option value="info">Info</option>
              <option value="success">Success</option>
              <option value="warning">Warning</option>
              <option value="danger">Alert</option>
            </select>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={notifyText}
              onChange={(e) => setNotifyText(e.target.value)}
              placeholder="Message to show on the kiosk..."
              aria-label="Notification message"
              className="c-input flex-1"
            />
            <button type="submit" className="c-btn c-btn-primary" disabled={busy || !notifyText.trim()}>
              Send
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
