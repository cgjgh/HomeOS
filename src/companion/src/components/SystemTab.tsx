import { useEffect, useState } from 'react'
import type { DiagnosticsReport } from '@shared/diagnosticsSchemas'
import type { TrustedHostEntry } from '@shared/viewsSchemas'
import type { WallpaperTarget } from '@shared/wallpaperSchemas'
import type { CompanionApi } from '../api'

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result ?? '')
      const idx = result.indexOf(',')
      resolve(idx >= 0 ? result.slice(idx + 1) : result)
    }
    reader.onerror = () => reject(new Error('Failed to read file.'))
    reader.readAsDataURL(file)
  })
}

export function SystemTab({
  api,
  onDataImported,
  onMessage
}: {
  api: CompanionApi
  onDataImported: () => Promise<void>
  onMessage: (tone: 'ok' | 'err', text: string) => void
}): React.JSX.Element {
  const [diag, setDiag] = useState<DiagnosticsReport | null>(null)
  const [trusted, setTrusted] = useState<TrustedHostEntry[]>([])
  const [logLevel, setLogLevel] = useState<'ALL' | 'INFO' | 'WARN' | 'ERROR'>('ALL')
  const [logQuery, setLogQuery] = useState('')
  const [wpTarget, setWpTarget] = useState<WallpaperTarget>('homescreen')
  const [busy, setBusy] = useState(false)

  const load = async (): Promise<void> => {
    setBusy(true)
    try {
      const [d, t] = await Promise.all([api.getDiagnostics(), api.listTrustedHosts()])
      setDiag(d)
      setTrusted(t)
    } catch (err) {
      onMessage('err', err instanceof Error ? err.message : 'Failed to load diagnostics.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const filteredLogs = (diag?.recentLogs ?? []).filter((line) => {
    if (logLevel !== 'ALL' && !line.includes(`[${logLevel}]`)) return false
    if (logQuery.trim() && !line.toLowerCase().includes(logQuery.trim().toLowerCase())) return false
    return true
  })

  const handleImportBackup = async (file: File | undefined): Promise<void> => {
    if (!file) return
    if (!window.confirm('Import backup? This replaces current settings, services, trusted hosts, and wallpapers.')) return
    setBusy(true)
    try {
      const raw = await file.text()
      const res = await api.importBackup(raw)
      await onDataImported()
      await load()
      onMessage(
        'ok',
        `Imported ${res.importedServices} services, ${res.importedTrustedHosts} TLS hosts, ${res.importedWallpapers} wallpapers.`
      )
    } catch (err) {
      onMessage('err', err instanceof Error ? err.message : 'Backup import failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleUploadWallpaper = async (file: File | undefined): Promise<void> => {
    if (!file) return
    setBusy(true)
    try {
      const dataBase64 = await fileToBase64(file)
      await api.uploadWallpaper(file.name, dataBase64, wpTarget)
      onMessage('ok', `Uploaded wallpaper to ${wpTarget}.`)
    } catch (err) {
      onMessage('err', err instanceof Error ? err.message : 'Wallpaper upload failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleRevokeHost = async (host: string): Promise<void> => {
    if (!window.confirm(`Revoke trusted TLS certificate for ${host}?`)) return
    try {
      setTrusted(await api.revokeTrustedHost(host))
      onMessage('ok', `Revoked ${host}.`)
    } catch (err) {
      onMessage('err', err instanceof Error ? err.message : 'Failed to revoke host.')
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="c-card flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Diagnostics &amp; Logs</h2>
          <div className="flex gap-2">
            <button type="button" className="c-btn min-h-9 py-1 text-xs" disabled={busy} onClick={() => void load()}>
              Refresh
            </button>
            <button
              type="button"
              className="c-btn min-h-9 py-1 text-xs"
              onClick={() =>
                void api
                  .downloadProtected('/api/v1/diagnostics/logs.txt', 'homeos-diagnostics.txt')
                  .catch((err: unknown) => onMessage('err', err instanceof Error ? err.message : 'Download failed.'))
              }
            >
              Download .txt
            </button>
          </div>
        </div>
        {diag && (
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
            <div>Electron: {diag.electronVersion}</div>
            <div>Chromium: {diag.chromeVersion}</div>
            <div>Node: {diag.nodeVersion}</div>
            <div>RSS: {diag.memoryUsageMb.rss} MB</div>
            <div>Warm views: {diag.warmViewCount}</div>
            <div>Low-mem: {diag.lowMemoryMode ? 'On' : 'Off'}</div>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <select
            value={logLevel}
            onChange={(e) => setLogLevel(e.target.value as 'ALL' | 'INFO' | 'WARN' | 'ERROR')}
            aria-label="Filter log level"
            className="c-input w-28"
          >
            <option value="ALL">All</option>
            <option value="INFO">INFO</option>
            <option value="WARN">WARN</option>
            <option value="ERROR">ERROR</option>
          </select>
          <input
            type="search"
            value={logQuery}
            onChange={(e) => setLogQuery(e.target.value)}
            placeholder="Search logs..."
            aria-label="Search logs"
            className="c-input flex-1"
          />
        </div>
        <pre
          data-testid="companion-logs"
          className="max-h-72 overflow-auto rounded-xl border p-3 font-mono text-[11px] leading-relaxed"
          style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}
        >
          {filteredLogs.length > 0 ? filteredLogs.join('\n') : 'No matching log entries.'}
        </pre>
      </section>

      <section className="c-card flex flex-col gap-3 p-4">
        <h2 className="text-sm font-semibold">Fleet Backup &amp; Wallpaper</h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="c-btn"
            onClick={() =>
              void api
                .downloadProtected('/api/v1/backup', 'homeos-backup.json')
                .catch((err: unknown) => onMessage('err', err instanceof Error ? err.message : 'Export failed.'))
            }
          >
            Export Backup JSON
          </button>
          <label className="c-btn">
            Import Backup JSON
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                void handleImportBackup(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
          <select
            value={wpTarget}
            onChange={(e) => setWpTarget(e.target.value as WallpaperTarget)}
            aria-label="Wallpaper target"
            className="c-input w-40"
          >
            <option value="homescreen">Homescreen</option>
            <option value="lockscreen">Lockscreen</option>
          </select>
          <label className="c-btn c-btn-primary">
            Upload Wallpaper
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                void handleUploadWallpaper(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
        </div>
      </section>

      <section className="c-card flex flex-col gap-3 p-4">
        <h2 className="text-sm font-semibold">Trusted TLS Hosts ({trusted.length})</h2>
        {trusted.length === 0 ? (
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            No custom self-signed TLS hosts trusted.
          </p>
        ) : (
          trusted.map((entry) => (
            <div key={entry.host} className="flex items-center justify-between gap-2 rounded-xl border p-3 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}>
              <div className="min-w-0">
                <div className="truncate font-mono font-semibold">{entry.host}</div>
                <div className="truncate font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {entry.fingerprint}
                </div>
              </div>
              <button type="button" className="c-btn c-btn-danger min-h-9 py-1 text-xs" onClick={() => void handleRevokeHost(entry.host)}>
                Revoke
              </button>
            </div>
          ))
        )}
      </section>
    </div>
  )
}
