import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Icon } from '@iconify/react'
import type { PowerAction } from '@shared/systemSchemas'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/stores/useAppStore'
import { useSystemStore } from '@/stores/useSystemStore'

export function PowerControlsDialog(): React.JSX.Element {
  const activeDialog = useAppStore((s) => s.activeDialog)
  const closeDialog = useAppStore((s) => s.closeDialog)
  const powerAction = useSystemStore((s) => s.powerAction)
  const busy = useSystemStore((s) => s.busy)

  const open = activeDialog === 'power-controls'

  const [pendingAction, setPendingAction] = useState<PowerAction | null>(null)
  const [status, setStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  useEffect(() => {
    if (!open) {
      setPendingAction(null)
      setStatus(null)
    }
  }, [open])

  const handleConfirm = async (): Promise<void> => {
    if (!pendingAction) return
    const action = pendingAction
    setPendingAction(null)
    const result = await powerAction(action)
    if (result.ok && result.data) {
      setStatus({ type: 'success', message: result.data.message })
    } else {
      setStatus({ type: 'error', message: result.error ?? `Failed to ${action}.` })
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(nextOpen) => !nextOpen && closeDialog()}>
      <Dialog.Portal>
        <Dialog.Overlay className="app-no-drag fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
        <Dialog.Content
          data-testid="power-controls-dialog"
          className="app-no-drag fixed top-1/2 left-1/2 z-50 flex w-[min(92vw,460px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border shadow-2xl outline-none"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)'
          }}
        >
          <div
            className="flex items-center justify-between border-b px-6 py-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2.5">
              <Icon icon="lucide:power" className="h-5 w-5 text-red-400" />
              <Dialog.Title className="text-lg font-semibold">Power Controls</Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close power controls"
                className="touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
              >
                <Icon icon="lucide:x" className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>

          <div className="flex flex-col gap-4 p-6">
            {status && (
              <div
                role="alert"
                data-testid="power-status"
                className={cn(
                  'rounded-xl border px-4 py-2.5 text-xs font-medium',
                  status.type === 'success'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-red-500/40 bg-red-500/10 text-red-300'
                )}
              >
                {status.message}
              </div>
            )}

            {pendingAction ? (
              <div
                data-testid="power-confirm-box"
                className="flex flex-col gap-4 rounded-xl border border-red-500/40 bg-red-500/10 p-5 text-center"
              >
                <div className="text-sm font-semibold text-red-200">
                  Are you sure you want to {pendingAction === 'reboot' ? 'reboot' : 'shut down'} this device?
                </div>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingAction(null)}
                    className="touch-target cursor-pointer rounded-xl border px-4 text-xs font-medium hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirm()}
                    className="touch-target cursor-pointer rounded-xl bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                  >
                    {pendingAction === 'reboot' ? 'Confirm Reboot' : 'Confirm Shutdown'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <PowerTile
                  icon="lucide:refresh-cw"
                  label="Reload App"
                  onClick={() => void window.homeos?.reload()}
                />
                <PowerTile
                  icon="lucide:log-out"
                  label="Quit HomeOS"
                  onClick={() => void window.homeos?.quit()}
                />
                <PowerTile
                  icon="lucide:rotate-ccw"
                  label="Reboot Device"
                  warning
                  onClick={() => {
                    setStatus(null)
                    setPendingAction('reboot')
                  }}
                />
                <PowerTile
                  icon="lucide:power"
                  label="Shutdown Device"
                  danger
                  onClick={() => {
                    setStatus(null)
                    setPendingAction('shutdown')
                  }}
                />
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface PowerTileProps {
  icon: string
  label: string
  onClick: () => void
  warning?: boolean
  danger?: boolean
}

function PowerTile({ icon, label, onClick, warning, danger }: PowerTileProps): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex min-h-[88px] cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border p-4 text-sm font-medium transition-colors',
        danger
          ? 'border-red-500/40 bg-red-500/10 text-red-400 hover:bg-red-500/20'
          : warning
            ? 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
            : 'hover:bg-[var(--bg-hover)]'
      )}
      style={!danger && !warning ? { borderColor: 'var(--border-subtle)' } : undefined}
    >
      <Icon icon={icon} className="h-6 w-6" />
      {label}
    </button>
  )
}
