import { Icon } from '@iconify/react'
import { findServiceById } from '@/lib/servicesFilter'
import { useServicesStore } from '@/stores/useServicesStore'

export function ServiceStagePlaceholder(): React.JSX.Element {
  const config = useServicesStore((s) => s.config)
  const activeServiceId = useServicesStore((s) => s.activeServiceId)
  const selectService = useServicesStore((s) => s.selectService)
  const togglePin = useServicesStore((s) => s.togglePin)

  const match = activeServiceId ? findServiceById(config, activeServiceId) : null

  if (!match) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <button
          type="button"
          onClick={() => selectService(null)}
          className="touch-target cursor-pointer rounded-xl px-4 text-sm font-medium text-white"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          Back to Dashboard
        </button>
      </div>
    )
  }

  const { group, service } = match

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)'
        }}
      >
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => selectService(null)}
            className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-sm font-medium hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Icon icon="lucide:arrow-left" className="h-4 w-4" />
            Back to Dashboard
          </button>

          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent)'
            }}
          >
            <Icon icon={service.icon} className="h-5 w-5" />
          </div>

          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{service.name}</div>
            <div className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
              {service.url}
            </div>
          </div>
        </div>

        <button
          type="button"
          aria-label={service.pinned ? `Unpin ${service.name}` : `Pin ${service.name}`}
          aria-pressed={service.pinned}
          onClick={() => void togglePin(group.id, service.id)}
          className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-sm font-medium hover:bg-[var(--bg-hover)]"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Icon icon={service.pinned ? 'mdi:pin' : 'mdi:pin-outline'} className="h-4 w-4" />
          {service.pinned ? 'Pinned' : 'Pin'}
        </button>
      </div>

      <div
        data-testid="service-viewport"
        className="flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed p-8 text-center"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)'
        }}
      >
        <Icon icon="lucide:app-window" className="h-10 w-10" style={{ color: 'var(--accent)' }} />
        <div className="text-base font-semibold">Ready for Phase 3 Embedded View</div>
        <p className="max-w-md text-xs" style={{ color: 'var(--text-secondary)' }}>
          <code className="rounded px-1 py-0.5" style={{ backgroundColor: 'var(--bg-elevated)' }}>
            {service.url}
          </code>{' '}
          will mount inside a managed <code className="rounded px-1 py-0.5" style={{ backgroundColor: 'var(--bg-elevated)' }}>WebContentsView</code> with LRU hibernation and per-host TLS trust.
        </p>
      </div>
    </div>
  )
}
