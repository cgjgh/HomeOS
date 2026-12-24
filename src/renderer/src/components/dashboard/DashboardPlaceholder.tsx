import { Icon } from '@iconify/react'
import { useAppStore } from '@/stores/useAppStore'

export function DashboardPlaceholder(): React.JSX.Element {
  const appInfo = useAppStore((s) => s.appInfo)
  const settings = useAppStore((s) => s.settings)
  const recovered = useAppStore((s) => s.recoveredFromCorruption)
  const recoveryMessage = useAppStore((s) => s.recoveryMessage)
  const openDialog = useAppStore((s) => s.openDialog)

  return (
    <div className="mx-auto flex h-full w-full max-w-5xl flex-col gap-6 overflow-y-auto p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">HomeOS Shell</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Phase 1 foundation is running with hardened Electron defaults and atomic config storage.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openDialog('app-settings')}
          className="touch-target flex cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-medium text-white transition-colors"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <Icon icon="lucide:sliders-horizontal" className="h-4 w-4" />
          Open App Settings
        </button>
      </div>

      {recovered && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-300"
        >
          <Icon icon="lucide:triangle-alert" className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <div className="font-semibold">Configuration recovered</div>
            <p className="mt-0.5 text-xs opacity-90">
              Corrupted settings were quarantined and reset to safe defaults.
              {recoveryMessage ? ` (${recoveryMessage})` : ''}
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatusCard
          icon="lucide:shield-check"
          title="Security Posture"
          value="Hardened"
          detail="contextIsolation · sandbox · no nodeIntegration"
        />
        <StatusCard
          icon="lucide:cpu"
          title="Runtime"
          value={appInfo ? `${appInfo.platform} (${appInfo.arch})` : 'Loading...'}
          detail={settings.enableGpuAcceleration ? 'Hardware acceleration enabled' : 'Software rendering'}
        />
        <StatusCard
          icon="lucide:database"
          title="Config Engine"
          value={settings.backupOnSave ? 'Atomic + Backups' : 'Atomic writes'}
          detail={appInfo?.userDataPath ?? 'Resolving userData path...'}
        />
      </div>

      <section
        className="rounded-2xl border p-5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)'
        }}
      >
        <h2 className="text-sm font-semibold">Next Up</h2>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Phase 2 adds the Zod-validated <code className="rounded px-1 py-0.5" style={{ backgroundColor: 'var(--bg-elevated)' }}>services.yaml</code>{' '}
          catalog, categorized dashboard grid, sidebar pins, and visual/YAML service manager.
        </p>
      </section>
    </div>
  )
}

interface StatusCardProps {
  icon: string
  title: string
  value: string
  detail: string
}

function StatusCard({ icon, title, value, detail }: StatusCardProps): React.JSX.Element {
  return (
    <div
      className="flex flex-col gap-2 rounded-2xl border p-5"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)'
      }}
    >
      <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
        <Icon icon={icon} className="h-4 w-4" style={{ color: 'var(--accent)' }} />
        {title}
      </div>
      <div className="text-lg font-semibold">{value}</div>
      <div className="truncate text-xs" style={{ color: 'var(--text-secondary)' }} title={detail}>
        {detail}
      </div>
    </div>
  )
}
