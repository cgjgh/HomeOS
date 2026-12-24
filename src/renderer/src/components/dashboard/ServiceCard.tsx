import { Icon } from '@iconify/react'
import type { Service, ServiceHealthEntry } from '@shared/servicesSchemas'
import { cn } from '@/lib/cn'
import { formatServiceHost } from '@/lib/servicesFilter'

interface ServiceCardProps {
  service: Service
  health?: ServiceHealthEntry
  onOpen: (serviceId: string) => void
  onTogglePin: (serviceId: string) => void
}

export function ServiceCard({ service, health, onOpen, onTogglePin }: ServiceCardProps): React.JSX.Element {
  const host = formatServiceHost(service.url)
  const healthLabel = health
    ? health.status === 'online'
      ? `Online${health.latencyMs !== undefined ? ` · ${health.latencyMs}ms` : ''}`
      : health.status === 'offline'
        ? 'Offline'
        : 'Unknown'
    : ''

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid="service-card"
      data-service-id={service.id}
      aria-label={`Open ${service.name}`}
      onClick={() => onOpen(service.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen(service.id)
        }
      }}
      className="wallpaper-glass group relative flex min-h-[116px] cursor-pointer flex-col justify-between gap-3 rounded-2xl border p-4 text-left transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)'
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent)'
            }}
          >
            <Icon icon={service.icon} className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="truncate text-sm font-semibold">{service.name}</h3>
              {health && (
                <span
                  data-testid="service-health-dot"
                  data-status={health.status}
                  title={healthLabel}
                  aria-label={`${service.name} status: ${healthLabel}`}
                  className={cn(
                    'h-2 w-2 shrink-0 rounded-full',
                    health.status === 'online'
                      ? 'bg-emerald-400'
                      : health.status === 'offline'
                        ? 'bg-red-400'
                        : 'bg-zinc-500'
                  )}
                />
              )}
            </div>
            <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
              {host}
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-label={service.pinned ? `Unpin ${service.name}` : `Pin ${service.name}`}
          aria-pressed={service.pinned}
          onClick={(e) => {
            e.stopPropagation()
            onTogglePin(service.id)
          }}
          className={cn(
            'flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-hover)]',
            service.pinned ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
          )}
        >
          <Icon icon={service.pinned ? 'mdi:pin' : 'mdi:pin-outline'} className="h-4 w-4" />
        </button>
      </div>

      {service.description && (
        <p className="line-clamp-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {service.description}
        </p>
      )}
    </div>
  )
}
