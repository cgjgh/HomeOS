import { useEffect, useState } from 'react'
import type { RemoteBindMode, RemoteTokenScope } from '@shared/remoteSchemas'
import { useRemoteAccessStore } from '@/stores/useRemoteAccessStore'
import type { PanelContext } from './AppSettingsPanels'
import { MqttBridgeSection } from './MqttBridgeSection'
import {
  Button,
  Field,
  RowBadge,
  SegmentedControl,
  SettingRow,
  SettingSwitchRow,
  SettingsSection
} from './SettingsUI'

const BIND_OPTIONS: Array<{ value: RemoteBindMode; label: string; icon: string }> = [
  { value: 'lan', label: 'LAN', icon: 'lucide:wifi' },
  { value: 'localhost', label: 'Localhost Only', icon: 'lucide:lock' }
]

const SCOPE_OPTIONS: Array<{ value: RemoteTokenScope; label: string }> = [
  { value: 'kiosk', label: 'Kiosk Control' },
  { value: 'admin', label: 'Full Admin' }
]

function formatRelativeRemaining(expiresAt: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.ceil((Date.parse(expiresAt) - nowMs) / 1000))
  const m = Math.floor(diffSec / 60)
  const s = diffSec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function RemoteAccessPanel({ ctx }: { ctx: PanelContext }): React.JSX.Element {
  const state = useRemoteAccessStore()
  const [portDraft, setPortDraft] = useState(String(state.port))
  const [tokenLabel, setTokenLabel] = useState('')
  const [tokenScope, setTokenScope] = useState<RemoteTokenScope>('kiosk')
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    void useRemoteAccessStore.getState().loadState()
  }, [])

  useEffect(() => {
    setPortDraft(String(state.port))
  }, [state.port])

  useEffect(() => {
    if (!state.activePairing) return
    setNowMs(Date.now())
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [state.activePairing])

  useEffect(() => {
    if (state.error) {
      ctx.setStatus({ type: 'error', message: state.error })
      state.clearError()
    }
  }, [state.error, ctx, state])

  const copyText = async (text: string, label: string): Promise<void> => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard is unavailable.')
      await navigator.clipboard.writeText(text)
      ctx.setStatus({ type: 'success', message: `Copied ${label}.` })
    } catch (error) {
      ctx.setStatus({
        type: 'error',
        message: error instanceof Error ? error.message : `Failed to copy ${label}.`
      })
    }
  }

  const parsedPort = Number(portDraft.trim())
  const portValid = Number.isInteger(parsedPort) && parsedPort >= 1024 && parsedPort <= 65535
  const portDirty = portValid && parsedPort !== state.port

  const handleApplyPort = async (): Promise<void> => {
    if (!portValid) {
      ctx.setStatus({ type: 'error', message: 'Port must be a whole number between 1024 and 65535.' })
      return
    }
    const ok = await state.updateConfig({ port: parsedPort })
    if (ok) {
      ctx.setStatus({ type: 'success', message: `Updated remote access port to ${parsedPort}.` })
    }
  }

  const handleCreateToken = async (): Promise<void> => {
    const trimmed = tokenLabel.trim()
    if (!trimmed) {
      ctx.setStatus({ type: 'error', message: 'Enter a label for the API token.' })
      return
    }
    const created = await state.createApiToken({ label: trimmed, scope: tokenScope })
    if (created) {
      setTokenLabel('')
      ctx.setStatus({ type: 'success', message: `Created API token "${created.label}". Copy it now — it will not be shown again.` })
    }
  }

  const handleRevokeAll = async (): Promise<void> => {
    const ok = await ctx.confirm({
      title: 'Revoke all paired devices?',
      message: 'Every phone and browser session will be signed out and must pair again with a new QR code.',
      confirmLabel: 'Revoke All',
      tone: 'danger'
    })
    if (!ok) return
    const done = await state.revokeAllSessions()
    if (done) {
      ctx.setStatus({ type: 'success', message: 'Revoked all paired devices.' })
    }
  }

  const handleRevokeToken = async (id: string, label: string): Promise<void> => {
    const ok = await ctx.confirm({
      title: `Revoke API token "${label}"?`,
      message: 'Any automation or Home Assistant integration using this token will lose access immediately.',
      confirmLabel: 'Revoke Token',
      tone: 'danger'
    })
    if (!ok) return
    await state.revokeApiToken(id)
  }

  const primaryUrl = state.urls[0] ?? null

  return (
    <>
      <SettingsSection
        title="Companion Web App & REST API"
        description="Serve a mobile-friendly web admin app and scoped HTTPS REST API directly from this kiosk."
      >
        <SettingSwitchRow
          id="setting-remote-enabled"
          label="Enable Remote Access"
          description="Off by default. Opens an HTTPS server using a per-device local CA certificate."
          checked={state.enabled}
          disabled={state.busy}
          onCheckedChange={(checked) => void state.updateConfig({ enabled: checked })}
        />

        <SettingRow
          label="Network Scope"
          description="LAN lets phones on your local network connect. Localhost Only restricts access to this device."
        >
          <SegmentedControl
            ariaLabel="Network Scope"
            options={BIND_OPTIONS}
            value={state.bindMode}
            onChange={(bindMode) => void state.updateConfig({ bindMode })}
          />
        </SettingRow>

        <SettingRow label="HTTPS Port" htmlFor="setting-remote-port" description="1024–65535 (default 8443).">
          <div className="flex items-center gap-2">
            <input
              id="setting-remote-port"
              type="text"
              inputMode="numeric"
              value={portDraft}
              onChange={(e) => setPortDraft(e.target.value)}
              className="settings-field w-28 font-mono"
            />
            <Button
              disabled={!portDirty || state.busy}
              onClick={() => void handleApplyPort()}
            >
              Apply Port
            </Button>
          </div>
        </SettingRow>

        {state.lastError && (
          <p role="alert" data-testid="remote-server-error" className="banner banner-error">
            {state.lastError}
          </p>
        )}

        {state.running && primaryUrl && (
          <div data-testid="remote-connection-card" className="settings-card flex flex-col gap-2 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden />
                <span className="text-sm font-medium">HTTPS server running</span>
                <RowBadge tone="accent">Port {state.boundPort ?? state.port}</RowBadge>
              </div>
              <Button icon="lucide:copy" onClick={() => void copyText(primaryUrl, 'companion URL')}>
                Copy URL
              </Button>
            </div>
            <div className="flex flex-col gap-1 font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {state.urls.map((url) => (
                <span key={url}>{url}</span>
              ))}
            </div>
            {state.certFingerprint && (
              <div className="truncate font-mono text-[11px]" style={{ color: 'var(--text-muted)' }} title={state.certFingerprint}>
                TLS SHA-256: {state.certFingerprint}
              </div>
            )}
          </div>
        )}
      </SettingsSection>

      <SettingsSection
        title="Pair a Phone or Browser"
        description="Scan a single-use QR code to sign in with an expiring HttpOnly session."
      >
        <div className="settings-card flex flex-col gap-3 px-4 py-3">
          {!state.activePairing ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {state.running
                  ? 'Generate a 5-minute pairing code to link a companion device.'
                  : 'Enable Remote Access above to generate a pairing QR code.'}
              </p>
              <Button
                variant="primary"
                icon="lucide:qr-code"
                disabled={!state.running || state.busy}
                onClick={() => void state.startPairing()}
              >
                Generate Pairing QR
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              <img
                src={state.activePairing.qrDataUrl}
                alt="HomeOS pairing QR code"
                data-testid="remote-pairing-qr"
                className="h-44 w-44 rounded-xl border bg-white p-2"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Scan with your phone camera, or enter this code at the companion URL:
                </div>
                <div
                  data-testid="remote-pairing-code"
                  className="font-mono text-2xl font-bold tracking-[0.2em]"
                >
                  {state.activePairing.code}
                </div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Expires in {formatRelativeRemaining(state.activePairing.expiresAt, nowMs)}
                </div>
                <div className="mt-1 flex flex-wrap gap-2">
                  <Button
                    icon="lucide:refresh-cw"
                    disabled={state.busy}
                    onClick={() => void state.startPairing()}
                  >
                    New Code
                  </Button>
                  <Button
                    icon="lucide:x"
                    disabled={state.busy}
                    onClick={() => void state.cancelPairing()}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </SettingsSection>

      <SettingsSection
        title={`Paired Devices (${state.sessions.length})`}
        action={
          state.sessions.length > 0 ? (
            <Button variant="danger" icon="lucide:log-out" onClick={() => void handleRevokeAll()}>
              Revoke All
            </Button>
          ) : undefined
        }
      >
        {state.sessions.length === 0 ? (
          <div className="settings-card px-4 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
            No paired devices yet.
          </div>
        ) : (
          <div data-testid="remote-sessions-list" className="flex flex-col gap-2">
            {state.sessions.map((session) => (
              <div
                key={session.id}
                className="settings-card flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium">{session.deviceName}</div>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Last seen {new Date(session.lastSeenAt).toLocaleString()}
                  </div>
                </div>
                <Button
                  variant="danger"
                  icon="lucide:trash-2"
                  disabled={state.busy}
                  aria-label={`Revoke ${session.deviceName}`}
                  onClick={() => void state.revokeSession(session.id)}
                >
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        )}
      </SettingsSection>

      <SettingsSection
        title="API Tokens (Home Assistant / Scripts)"
        description="Scoped Bearer tokens for automated REST calls. Kiosk scope cannot edit config, network, or power."
      >
        <div className="settings-card flex flex-col gap-3 px-4 py-3">
          <div className="flex flex-wrap items-end gap-2">
            <Field id="remote-token-label" label="Token Label">
              <input
                id="remote-token-label"
                type="text"
                value={tokenLabel}
                onChange={(e) => setTokenLabel(e.target.value)}
                placeholder="Home Assistant"
                className="settings-field w-48"
              />
            </Field>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Scope
              </span>
              <SegmentedControl
                ariaLabel="Token Scope"
                options={SCOPE_OPTIONS}
                value={tokenScope}
                onChange={setTokenScope}
              />
            </div>
            <Button
              variant="primary"
              icon="lucide:key-round"
              disabled={state.busy}
              onClick={() => void handleCreateToken()}
            >
              Create Token
            </Button>
          </div>

          {state.lastCreatedToken && (
            <div
              data-testid="remote-created-token"
              className="flex flex-col gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-amber-300">
                  Copy token for "{state.lastCreatedToken.label}" now — shown only once
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    icon="lucide:copy"
                    onClick={() => void copyText(state.lastCreatedToken!.token, 'API token')}
                  >
                    Copy
                  </Button>
                  <Button icon="lucide:x" onClick={() => state.clearCreatedToken()}>
                    Dismiss
                  </Button>
                </div>
              </div>
              <code className="break-all rounded-lg border border-amber-500/30 bg-black/30 px-2.5 py-1.5 font-mono text-[11px] text-amber-100">
                {state.lastCreatedToken.token}
              </code>
            </div>
          )}
        </div>

        {state.apiTokens.length > 0 && (
          <div data-testid="remote-tokens-list" className="flex flex-col gap-2">
            {state.apiTokens.map((tok) => (
              <div
                key={tok.id}
                className="settings-card flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{tok.label}</span>
                    <RowBadge tone={tok.scope === 'admin' ? 'warning' : 'accent'}>
                      {tok.scope}
                    </RowBadge>
                  </div>
                  <div className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {tok.prefix}
                    {tok.lastUsedAt ? ` · Last used ${new Date(tok.lastUsedAt).toLocaleString()}` : ' · Never used'}
                  </div>
                </div>
                <Button
                  variant="danger"
                  icon="lucide:trash-2"
                  disabled={state.busy}
                  aria-label={`Revoke token ${tok.label}`}
                  onClick={() => void handleRevokeToken(tok.id, tok.label)}
                >
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        )}
      </SettingsSection>

      <MqttBridgeSection ctx={ctx} />
    </>
  )
}
