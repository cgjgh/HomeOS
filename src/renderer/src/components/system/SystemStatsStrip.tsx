import { useEffect, useState } from 'react'
import { Icon } from '@iconify/react'
import { useLockStore } from '@/stores/useLockStore'
import { useSystemStore } from '@/stores/useSystemStore'

export function formatUptime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '—'
  const total = Math.floor(seconds)
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)

  if (days > 0) return `${days}d ${hours}h ${minutes}m`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 GB'
  const gb = bytes / (1024 * 1024 * 1024)
  return gb >= 10 ? `${Math.round(gb)} GB` : `${gb.toFixed(1)} GB`
}

export function formatThroughput(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 B/s'
  if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)} B/s`
  if (bytesPerSec < 1024 * 1024) return `${Math.round(bytesPerSec / 1024)} KB/s`
  return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`
}

export function SystemStatsStrip(): React.JSX.Element {
  const stats = useSystemStore((s) => s.stats)
  const statsLoading = useSystemStore((s) => s.statsLoading)
  const fetchStats = useSystemStore((s) => s.fetchStats)
  const isLocked = useLockStore((s) => s.isLocked)
  const [copiedIp, setCopiedIp] = useState(false)

  useEffect(() => {
    if (isLocked || stats !== null) return
    void fetchStats()
  }, [isLocked, stats, fetchStats])

  const handleCopyIp = async (): Promise<void> => {
    const ip = stats?.network?.ip4
    if (!ip) return
    try {
      await navigator.clipboard.writeText(ip)
      setCopiedIp(true)
      window.setTimeout(() => setCopiedIp(false), 1500)
    } catch {
      // Clipboard may be unavailable in restricted environments
    }
  }

  const cpuValue = stats?.cpu ? `${stats.cpu.usagePercent}%` : '—'
  const cpuDetail = stats?.cpu?.temperatureC !== null && stats?.cpu?.temperatureC !== undefined
    ? `${stats.cpu.temperatureC}°C`
    : 'Load ' + (stats?.cpu?.loadAvg1m ?? '—')

  const ramValue = stats?.memory ? `${stats.memory.usagePercent}%` : '—'
  const ramDetail = stats?.memory
    ? `${formatBytesCompact(stats.memory.usedBytes)} / ${formatBytesCompact(stats.memory.totalBytes)}`
    : 'Memory'

  const diskValue = stats?.storage ? `${stats.storage.usagePercent}%` : '—'
  const diskDetail = stats?.storage
    ? `${stats.storage.mount} (${formatBytesCompact(stats.storage.freeBytes)} free)`
    : 'Storage'

  const netValue = stats?.network
    ? stats.network.ssid || stats.network.ip4 || stats.network.iface
    : 'Offline'
  const throughputDetail =
    stats?.network && (stats.network.rxBytesPerSec > 0 || stats.network.txBytesPerSec > 0)
      ? `↓ ${formatThroughput(stats.network.rxBytesPerSec)} · ↑ ${formatThroughput(stats.network.txBytesPerSec)}`
      : null
  const netDetail = stats?.network
    ? [
        stats.network.signalPercent !== null
          ? `${stats.network.signalPercent}% · ${stats.network.ip4 ?? 'No IP'}`
          : stats.network.iface,
        throughputDetail
      ]
        .filter(Boolean)
        .join(' · ')
    : 'No active link'

  return (
    <section
      data-testid="system-stats-strip"
      aria-label="System telemetry"
      className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5"
    >
      <StatTile icon="lucide:cpu" label="CPU" value={cpuValue} detail={cpuDetail} />
      <StatTile icon="lucide:memory-stick" label="RAM" value={ramValue} detail={ramDetail} />
      <StatTile icon="lucide:hard-drive" label="Disk" value={diskValue} detail={diskDetail} />
      <div
        className="wallpaper-glass flex flex-col justify-between rounded-2xl border px-3.5 py-2.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)'
        }}
      >
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
            <Icon icon="lucide:wifi" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            Network
          </div>
          {stats?.network?.ip4 && (
            <button
              type="button"
              onClick={() => void handleCopyIp()}
              aria-label="Copy IP address"
              className="cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-medium hover:bg-[var(--bg-hover)]"
              style={{ color: copiedIp ? 'var(--success)' : 'var(--text-muted)' }}
            >
              {copiedIp ? 'Copied' : 'Copy IP'}
            </button>
          )}
        </div>
        <div className="mt-0.5 truncate text-sm font-semibold tabular-nums">{netValue}</div>
        <div className="truncate text-[11px]" style={{ color: 'var(--text-secondary)' }} title={netDetail}>
          {netDetail}
        </div>
      </div>
      <div
        className="wallpaper-glass col-span-2 flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 sm:col-span-1"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)'
        }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
            <Icon icon="lucide:clock" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            Uptime
          </div>
          <div className="mt-0.5 truncate text-sm font-semibold tabular-nums">
            {formatUptime(stats?.uptimeSeconds ?? null)}
          </div>
        </div>
        <button
          type="button"
          aria-label="Refresh system stats"
          onClick={() => void fetchStats()}
          className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
        >
          <Icon
            icon="lucide:refresh-cw"
            className={statsLoading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
          />
        </button>
      </div>
    </section>
  )
}

interface StatTileProps {
  icon: string
  label: string
  value: string
  detail: string
}

function StatTile({ icon, label, value, detail }: StatTileProps): React.JSX.Element {
  return (
    <div
      className="wallpaper-glass flex flex-col justify-between rounded-2xl border px-3.5 py-2.5"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)'
      }}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
        <Icon icon={icon} className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
        {label}
      </div>
      <div className="mt-0.5 truncate text-sm font-semibold tabular-nums">{value}</div>
      <div className="truncate text-[11px]" style={{ color: 'var(--text-secondary)' }} title={detail}>
        {detail}
      </div>
    </div>
  )
}
