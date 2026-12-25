import { useCallback, useState } from 'react'
import type { DiagnosticsReport } from '@shared/diagnosticsSchemas'
import type { ThemeMode, UpdateAppSettingsInput } from '@shared/schemas'
import { useAppStore } from '@/stores/useAppStore'
import { useServicesStore } from '@/stores/useServicesStore'
import { useUpdaterStore, type UpdaterStoreState } from '@/stores/useUpdaterStore'
import { useViewStore } from '@/stores/useViewStore'
import { useWallpaperStore } from '@/stores/useWallpaperStore'
import { getWallpaperPreset } from '@shared/wallpaperPresets'
import { useWeatherStore } from '@/stores/useWeatherStore'
import { useDisplayPowerStore } from '@/stores/useDisplayPowerStore'
import { DisplayPowerSection } from './DisplayPowerSection'
import {
  Button,
  NumberStepper,
  RowBadge,
  SegmentedControl,
  SettingLinkRow,
  SettingRow,
  SettingSwitchRow,
  SettingsSection,
  type ConfirmOptions,
  type StatusMessage
} from './SettingsUI'

export interface PanelContext {
  setStatus: (status: StatusMessage) => void
  confirm: (options: ConfirmOptions) => Promise<boolean>
  confirmWithPassword: (options: ConfirmOptions & { passwordLabel: string }) => Promise<string | null>
}

interface PanelProps {
  ctx: PanelContext
}

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: string }[] = [
  { value: 'dark', label: 'Dark', icon: 'lucide:moon' },
  { value: 'light', label: 'Light', icon: 'lucide:sun' },
  { value: 'system', label: 'System', icon: 'lucide:monitor' }
]

/** Instant-apply helper: persists a settings patch and surfaces failures inline instead of silently. */
function useApplySetting(setStatus: PanelContext['setStatus']): (patch: UpdateAppSettingsInput) => Promise<boolean> {
  const updateSettings = useAppStore((s) => s.updateSettings)
  return useCallback(
    async (patch) => {
      const ok = await updateSettings(patch)
      if (!ok) {
        const state = useAppStore.getState()
        setStatus({ type: 'error', message: state.error ?? 'Failed to save setting.' })
        state.clearError()
      }
      return ok
    },
    [updateSettings, setStatus]
  )
}

const restartBadge = <RowBadge tone="warning">Restart</RowBadge>

// ---------------------------------------------------------------------------
// General
// ---------------------------------------------------------------------------

export function GeneralPanel({ ctx }: PanelProps): React.JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const openSubDialog = useAppStore((s) => s.openSubDialog)
  const servicesConfig = useServicesStore((s) => s.config)
  const apply = useApplySetting(ctx.setStatus)

  const allServices = servicesConfig.groups.flatMap((group) =>
    group.services.map((service) => ({ id: service.id, label: `${group.name} — ${service.name}` }))
  )

  return (
    <>
      <SettingsSection title="Startup">
        <SettingRow
          label="Startup View"
          htmlFor="setting-startup-service"
          description="Open the Dashboard or launch straight into a service when HomeOS starts."
        >
          <select
            id="setting-startup-service"
            value={settings.startupServiceId ?? ''}
            onChange={(e) => void apply({ startupServiceId: e.target.value || null })}
            className="settings-field w-60 max-w-full"
          >
            <option value="">Dashboard</option>
            {allServices.map((svc) => (
              <option key={svc.id} value={svc.id}>
                {svc.label}
              </option>
            ))}
          </select>
        </SettingRow>
      </SettingsSection>

      <SettingsSection title="Services">
        <SettingLinkRow
          icon="lucide:layers"
          label="Manage Services"
          description="Add, edit, group and reorder dashboard services."
          value={`${allServices.length} ${allServices.length === 1 ? 'service' : 'services'}`}
          onClick={() => openSubDialog('service-manager')}
        />
        <SettingSwitchRow
          id="setting-health-checks"
          label="Service Health Checks"
          description="Periodically probe services to show online/offline status dots."
          checked={settings.enableHealthChecks}
          onCheckedChange={(checked) => void apply({ enableHealthChecks: checked })}
        />
      </SettingsSection>
    </>
  )
}

// ---------------------------------------------------------------------------
// Appearance
// ---------------------------------------------------------------------------

const ONLINE_PROVIDER_LABELS: Record<string, string> = {
  bing: 'Bing Daily',
  picsum: 'Picsum Curated',
  wikimedia: 'Wikimedia POTD',
  nasa: 'NASA Space',
  'custom-url': 'Custom URL'
}

export function AppearancePanel({ ctx }: PanelProps): React.JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const openSubDialog = useAppStore((s) => s.openSubDialog)
  const weatherLocation = useWeatherStore((s) => s.location)
  const homescreenWallpaper = useWallpaperStore((s) => s.homescreen)
  const wallpaperLibrary = useWallpaperStore((s) => s.library)
  const apply = useApplySetting(ctx.setStatus)

  const wallpaperSummary = (() => {
    if (homescreenWallpaper.mode === 'preset') {
      return getWallpaperPreset(homescreenWallpaper.presetId)?.name ?? 'Preset'
    }
    if (homescreenWallpaper.mode === 'gradient') return 'Custom Gradient'
    if (homescreenWallpaper.mode === 'local') {
      return wallpaperLibrary.find((i) => i.id === homescreenWallpaper.localId)?.name ?? 'Custom Image'
    }
    if (homescreenWallpaper.mode === 'online') {
      return ONLINE_PROVIDER_LABELS[homescreenWallpaper.onlineProvider] ?? 'Online'
    }
    return 'None'
  })()

  return (
    <>
      <SettingsSection title="Theme">
        <SegmentedControl
          ariaLabel="Theme"
          options={THEME_OPTIONS}
          value={settings.theme}
          onChange={(theme) => void apply({ theme })}
        />
      </SettingsSection>

      <SettingsSection title="Personalization">
        <SettingLinkRow
          icon="lucide:image"
          label="Wallpaper"
          description="Live motion, curated presets, gradients, custom or auto-updating images."
          value={wallpaperSummary}
          onClick={() => openSubDialog('wallpaper-settings')}
        />
        <SettingLinkRow
          icon="lucide:cloud-sun"
          label="Weather"
          description="Location, units, refresh interval and where the forecast appears."
          value={weatherLocation?.name ?? 'Not set up'}
          onClick={() => openSubDialog('weather-settings')}
        />
      </SettingsSection>

      <SettingsSection title="Motion">
        <SettingSwitchRow
          id="setting-reduced-motion"
          label="Reduced Motion"
          description="Minimize animations and transitions for lower-power hardware."
          checked={settings.reducedMotion}
          onCheckedChange={(checked) => void apply({ reducedMotion: checked })}
        />
      </SettingsSection>
    </>
  )
}

// ---------------------------------------------------------------------------
// Device
// ---------------------------------------------------------------------------

export function DevicePanel({ ctx }: PanelProps): React.JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const openSubDialog = useAppStore((s) => s.openSubDialog)
  const apply = useApplySetting(ctx.setStatus)

  return (
    <>
      <SettingsSection title="Hardware & Connectivity">
        <SettingLinkRow
          icon="lucide:sliders-horizontal"
          label="Display & Audio"
          description="Brightness, volume and screen blanking."
          onClick={() => openSubDialog('hardware-controls')}
        />
        <SettingLinkRow
          icon="lucide:network"
          label="Network"
          description="Wi-Fi networks and IP configuration."
          onClick={() => openSubDialog('network-settings')}
        />
        <SettingLinkRow
          icon="lucide:keyboard"
          label="Virtual Keyboard"
          description="On-screen keyboard behavior and size."
          onClick={() => openSubDialog('keyboard-settings')}
        />
      </SettingsSection>

      <SettingsSection title="Kiosk">
        <SettingSwitchRow
          id="setting-kiosk-mode"
          label="Kiosk Mode"
          description="Launch fullscreen without window chrome."
          badge={restartBadge}
          checked={settings.kioskMode}
          onCheckedChange={(checked) => void apply({ kioskMode: checked })}
        />
        <SettingSwitchRow
          id="setting-show-cursor"
          label="Show Cursor"
          description="Display the mouse pointer throughout the interface."
          checked={settings.showCursor}
          onCheckedChange={(checked) => void apply({ showCursor: checked })}
        />
      </SettingsSection>

      <DisplayPowerSection ctx={ctx} />
    </>
  )
}

// ---------------------------------------------------------------------------
// Updates
// ---------------------------------------------------------------------------

function describeUpdaterStatus(updater: UpdaterStoreState): string {
  switch (updater.status) {
    case 'unsupported':
      return 'Auto-updates are available in packaged builds.'
    case 'checking':
      return 'Checking for updates…'
    case 'not-available':
      return 'You are on the latest version.'
    case 'available':
      return updater.canAutoInstall
        ? `Version ${updater.availableVersion} is available.`
        : `Version ${updater.availableVersion} is available for manual download (.deb).`
    case 'downloading':
      return `Downloading (${updater.downloadPercent ?? 0}%)…`
    case 'downloaded':
      return `Version ${updater.availableVersion} is ready to install.`
    case 'error':
      return updater.error ?? 'Update check failed.'
    default:
      return 'Check GitHub Releases for updates.'
  }
}

export function UpdatesPanel({ ctx }: PanelProps): React.JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const updater = useUpdaterStore()
  const apply = useApplySetting(ctx.setStatus)

  const handleInstall = async (): Promise<void> => {
    const ok = await ctx.confirm({
      title: 'Restart and install update?',
      message: `HomeOS will close and restart to install version ${updater.availableVersion}.`,
      confirmLabel: 'Restart & Install',
      tone: 'primary'
    })
    if (ok) void updater.installUpdate()
  }

  return (
    <>
      <SettingsSection title="Software Update">
        <div className="settings-card flex flex-col gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium">HomeOS v{updater.currentVersion}</div>
              <p
                className="text-xs"
                data-testid="updater-status-text"
                aria-live="polite"
                style={{ color: updater.status === 'error' ? 'var(--danger)' : 'var(--text-muted)' }}
              >
                {describeUpdaterStatus(updater)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                loading={updater.status === 'checking'}
                disabled={updater.status === 'downloading'}
                icon="lucide:refresh-cw"
                onClick={() => void updater.checkForUpdates()}
              >
                Check for Updates
              </Button>
              {updater.status === 'available' && updater.canAutoInstall && (
                <Button variant="primary" icon="lucide:download" onClick={() => void updater.downloadUpdate()}>
                  Download Update
                </Button>
              )}
              {updater.status === 'downloaded' && updater.canAutoInstall && (
                <Button variant="primary" icon="lucide:rotate-ccw" onClick={() => void handleInstall()}>
                  Restart & Install
                </Button>
              )}
            </div>
          </div>

          {updater.status === 'downloading' && (
            <div
              role="progressbar"
              aria-label="Update download progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={updater.downloadPercent ?? 0}
              className="h-2 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--border-subtle)' }}
            >
              <div
                className="h-full transition-[width]"
                style={{ width: `${updater.downloadPercent ?? 0}%`, backgroundColor: 'var(--accent)' }}
              />
            </div>
          )}

          {updater.releaseNotes && (
            <p
              className="max-h-32 overflow-y-auto rounded-lg border p-2.5 text-xs whitespace-pre-line"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              {updater.releaseNotes}
            </p>
          )}

          {updater.status === 'available' && !updater.canAutoInstall && updater.releaseUrl && (
            <p className="text-xs break-all" style={{ color: 'var(--text-muted)' }}>
              Release page: <span className="font-mono">{updater.releaseUrl}</span>
            </p>
          )}
        </div>
      </SettingsSection>

      <SettingsSection title="Preferences">
        <SettingSwitchRow
          id="setting-auto-updates"
          label="Auto-check for Updates"
          description="Check GitHub Releases on startup and every 4 hours."
          checked={settings.autoCheckUpdates}
          onCheckedChange={(checked) => void apply({ autoCheckUpdates: checked })}
        />
        <SettingSwitchRow
          id="setting-prerelease-updates"
          label="Include Pre-releases (Beta)"
          description="Receive beta and release-candidate builds when available."
          checked={settings.allowPrereleaseUpdates}
          onCheckedChange={(checked) => void apply({ allowPrereleaseUpdates: checked })}
        />
      </SettingsSection>
    </>
  )
}

// ---------------------------------------------------------------------------
// Backup & Data
// ---------------------------------------------------------------------------

export function DataPanel({ ctx }: PanelProps): React.JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const initializeApp = useAppStore((s) => s.initialize)
  const loadServices = useServicesStore((s) => s.loadServices)
  const loadTrustedHosts = useViewStore((s) => s.loadTrustedHosts)
  const loadWallpaperState = useWallpaperStore((s) => s.loadState)
  const loadWeatherState = useWeatherStore((s) => s.loadState)
  const apply = useApplySetting(ctx.setStatus)

  const [busy, setBusy] = useState<'export' | 'import' | 'diagnostics' | 'export-logs' | null>(null)
  const [showDiagnostics, setShowDiagnostics] = useState(false)
  const [diagnostics, setDiagnostics] = useState<DiagnosticsReport | null>(null)
  const [diagnosticsError, setDiagnosticsError] = useState<string | null>(null)

  const handleExport = async (): Promise<void> => {
    ctx.setStatus(null)
    setBusy('export')
    try {
      const res = await window.homeos?.exportConfigBundle()
      if (!res) return
      if (!res.ok) ctx.setStatus({ type: 'error', message: res.error.message })
      else if (!res.data.canceled)
        ctx.setStatus({ type: 'success', message: `Exported backup to ${res.data.filePath ?? 'file'}.` })
    } finally {
      setBusy(null)
    }
  }

  const handleImport = async (): Promise<void> => {
    const ok = await ctx.confirm({
      title: 'Import a backup?',
      message:
        'Importing replaces your current settings, services and trusted hosts with the contents of the backup file.',
      confirmLabel: 'Choose Backup File',
      tone: 'warning'
    })
    if (!ok) return
    ctx.setStatus(null)
    setBusy('import')
    try {
      const res = await window.homeos?.importConfigBundle()
      if (!res) return
      if (!res.ok) {
        ctx.setStatus({ type: 'error', message: res.error.message })
        return
      }
      if (!res.data.canceled) {
        await Promise.all([
          initializeApp(),
          loadServices(),
          loadTrustedHosts(),
          loadWallpaperState(),
          loadWeatherState(),
          useDisplayPowerStore.getState().loadState()
        ])
        const wpCount = res.data.importedWallpapers ?? 0
        ctx.setStatus({
          type: 'success',
          message:
            wpCount > 0
              ? `Imported ${res.data.importedServices} services, ${res.data.importedTrustedHosts} trusted hosts, and ${wpCount} ${wpCount === 1 ? 'wallpaper' : 'wallpapers'}.`
              : `Imported ${res.data.importedServices} services and ${res.data.importedTrustedHosts} trusted hosts.`
        })
      }
    } finally {
      setBusy(null)
    }
  }

  const handleToggleDiagnostics = async (): Promise<void> => {
    const next = !showDiagnostics
    setShowDiagnostics(next)
    if (!next) return
    setDiagnosticsError(null)
    setBusy('diagnostics')
    try {
      const res = await window.homeos?.getDiagnosticsReport()
      if (res?.ok) setDiagnostics(res.data)
      else setDiagnosticsError(res?.error.message ?? 'Diagnostics are unavailable.')
    } finally {
      setBusy(null)
    }
  }

  const handleCopyDiagnostics = async (): Promise<void> => {
    ctx.setStatus(null)
    let report = diagnostics
    if (!report) {
      const res = await window.homeos?.getDiagnosticsReport()
      if (!res?.ok) {
        ctx.setStatus({ type: 'error', message: res?.error.message ?? 'Diagnostics are unavailable.' })
        return
      }
      report = res.data
      setDiagnostics(report)
    }
    const text = [
      'HomeOS Diagnostics Report',
      `Version: ${report.appInfo.version}`,
      `Platform: ${report.appInfo.platform} / ${report.appInfo.arch}`,
      `Electron: ${report.electronVersion}`,
      `Chromium: ${report.chromeVersion}`,
      `Node: ${report.nodeVersion}`,
      `Memory RSS: ${report.memoryUsageMb.rss} MB`,
      `Warm Views: ${report.warmViewCount}`,
      ...(report.lowMemoryMode !== undefined
        ? [`Low-Memory Mode: ${report.lowMemoryMode ? 'On' : 'Off'}`]
        : []),
      `Log File: ${report.logFilePath}`,
      '',
      '--- Recent Logs ---',
      ...(report.recentLogs.length > 0 ? report.recentLogs : ['No log entries yet.'])
    ].join('\n')
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard is unavailable.')
      }
      await navigator.clipboard.writeText(text)
      ctx.setStatus({ type: 'success', message: 'Diagnostics copied to clipboard.' })
    } catch (error) {
      ctx.setStatus({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to copy diagnostics.'
      })
    }
  }

  const handleExportLogs = async (): Promise<void> => {
    ctx.setStatus(null)
    setBusy('export-logs')
    try {
      const res = await window.homeos?.exportDiagnostics()
      if (!res) return
      if (!res.ok) ctx.setStatus({ type: 'error', message: res.error.message })
      else if (!res.data.canceled)
        ctx.setStatus({
          type: 'success',
          message: `Exported diagnostics and logs to ${res.data.filePath ?? 'file'}.`
        })
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <SettingsSection title="Backups">
        <SettingSwitchRow
          id="setting-backup-on-save"
          label="Auto-Backup on Save"
          description="Keep rotating backup copies before writing configuration updates."
          checked={settings.backupOnSave}
          onCheckedChange={(checked) => void apply({ backupOnSave: checked })}
        />
        <SettingRow
          label="Configuration Bundle"
          description="Export settings, services and trusted hosts to a file, or restore from one."
        >
          <Button icon="lucide:download" loading={busy === 'export'} onClick={() => void handleExport()}>
            Export Backup
          </Button>
          <Button icon="lucide:upload" loading={busy === 'import'} onClick={() => void handleImport()}>
            Import Backup
          </Button>
        </SettingRow>
      </SettingsSection>

      <SettingsSection title="Diagnostics">
        <SettingRow label="System Report" description="Versions, memory usage and recent log entries.">
          <Button
            icon="lucide:activity"
            loading={busy === 'diagnostics'}
            aria-expanded={showDiagnostics}
            onClick={() => void handleToggleDiagnostics()}
          >
            {showDiagnostics ? 'Hide Diagnostics' : 'View Diagnostics'}
          </Button>
          <Button icon="lucide:copy" onClick={() => void handleCopyDiagnostics()}>
            Copy Diagnostics
          </Button>
          <Button
            icon="lucide:file-down"
            loading={busy === 'export-logs'}
            onClick={() => void handleExportLogs()}
          >
            Export Logs
          </Button>
        </SettingRow>

        {showDiagnostics && diagnosticsError && (
          <p role="alert" className="banner banner-error">
            {diagnosticsError}
          </p>
        )}

        {showDiagnostics && diagnostics && (
          <div data-testid="diagnostics-panel" className="settings-card flex flex-col gap-2 p-3 text-xs">
            <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
              <span>Electron: {diagnostics.electronVersion}</span>
              <span>Chromium: {diagnostics.chromeVersion}</span>
              <span>Node: {diagnostics.nodeVersion}</span>
              <span>
                Platform: {diagnostics.appInfo.platform} / {diagnostics.appInfo.arch}
              </span>
              <span>Memory RSS: {diagnostics.memoryUsageMb.rss} MB</span>
              <span>Warm Views: {diagnostics.warmViewCount}</span>
              {diagnostics.lowMemoryMode !== undefined && (
                <span>Low-Memory Mode: {diagnostics.lowMemoryMode ? 'On' : 'Off'}</span>
              )}
              <span className="truncate sm:col-span-2" title={diagnostics.logFilePath}>
                Log: {diagnostics.logFilePath}
              </span>
            </div>
            <pre
              className="max-h-48 overflow-auto rounded-lg border p-2 font-mono text-[11px]"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              {diagnostics.recentLogs.length > 0 ? diagnostics.recentLogs.join('\n') : 'No log entries yet.'}
            </pre>
          </div>
        )}
      </SettingsSection>
    </>
  )
}

// ---------------------------------------------------------------------------
// Advanced
// ---------------------------------------------------------------------------

export function AdvancedPanel({ ctx }: PanelProps): React.JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const resetSettings = useAppStore((s) => s.resetSettings)
  const refreshPoolStatus = useViewStore((s) => s.refreshPoolStatus)
  const apply = useApplySetting(ctx.setStatus)

  const handleReset = async (): Promise<void> => {
    const ok = await ctx.confirm({
      title: 'Reset settings to defaults?',
      message:
        'All application settings on this page return to their defaults. Services, wallpapers and the lock password are not affected.',
      confirmLabel: 'Reset Settings',
      tone: 'danger'
    })
    if (!ok) return
    const success = await resetSettings()
    ctx.setStatus(
      success
        ? { type: 'success', message: 'Settings were reset to defaults.' }
        : { type: 'error', message: useAppStore.getState().error ?? 'Failed to reset settings.' }
    )
  }

  const handleQuit = async (): Promise<void> => {
    const ok = await ctx.confirm({
      title: 'Quit HomeOS?',
      message: 'The kiosk will close and this screen will show the operating system until HomeOS is started again.',
      confirmLabel: 'Quit HomeOS',
      tone: 'danger'
    })
    if (ok) void window.homeos?.quit()
  }

  return (
    <>
      <SettingsSection title="Performance">
        <SettingSwitchRow
          id="setting-gpu-accel"
          label="Hardware Acceleration"
          description="Use the GPU for smoother visuals."
          badge={restartBadge}
          checked={settings.enableGpuAcceleration}
          onCheckedChange={(checked) => void apply({ enableGpuAcceleration: checked })}
        />
        <SettingRow
          label={<span id="setting-max-warm-views-label">Warm View Pool Size</span>}
          description="Recently used service tabs kept alive in memory (1–12). Higher is faster to switch, but uses more RAM."
        >
          <NumberStepper
            id="setting-max-warm-views"
            label="warm view pool size"
            value={settings.maxWarmViews}
            min={1}
            max={12}
            onChange={(value) =>
              void apply({ maxWarmViews: value }).then((ok) => {
                if (ok) void refreshPoolStatus()
              })
            }
          />
        </SettingRow>
      </SettingsSection>

      <SettingsSection title="Maintenance" description="Troubleshooting actions for this app.">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Button icon="lucide:refresh-cw" onClick={() => void window.homeos?.reload()}>
            Reload
          </Button>
          <Button icon="lucide:rotate-cw" onClick={() => void window.homeos?.forceReload()}>
            Force Reload
          </Button>
          <Button icon="lucide:undo-2" variant="danger" onClick={() => void handleReset()}>
            Reset Defaults
          </Button>
          <Button icon="lucide:log-out" variant="danger" onClick={() => void handleQuit()}>
            Quit HomeOS
          </Button>
        </div>
      </SettingsSection>
    </>
  )
}
