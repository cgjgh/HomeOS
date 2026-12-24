import { useEffect, useState } from 'react'
import { Icon } from '@iconify/react'
import type { PowerAction } from '@shared/systemSchemas'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/stores/useAppStore'
import { useLockStore } from '@/stores/useLockStore'
import { useSystemStore } from '@/stores/useSystemStore'
import {
  SettingsDialogShell,
  SettingsSection,
  StatusBanner,
  useConfirm,
  type StatusMessage
} from './SettingsUI'

type PendingAction = PowerAction | 'quit'

const PROGRESS_LABEL: Record<PendingAction, string> = {
  reboot: 'Rebooting device…',
  shutdown: 'Shutting down device…',
  quit: 'Quitting HomeOS…'
}

export function PowerControlsDialog(): React.JSX.Element {
  const activeDialog = useAppStore((s) => s.activeDialog)
  const powerAction = useSystemStore((s) => s.powerAction)
  const busy = useSystemStore((s) => s.busy)
  const hasPassword = useLockStore((s) => s.hasPassword)
  const lockNow = useLockStore((s) => s.lockNow)
  const { confirm, confirmDialog } = useConfirm()

  const open = activeDialog === 'power-controls'
  const [inProgress, setInProgress] = useState<PendingAction | null>(null)
  const [status, setStatus] = useState<StatusMessage>(null)

  useEffect(() => {
    if (!open) {
      setInProgress(null)
      setStatus(null)
    }
  }, [open])

  const runPowerAction = async (action: PowerAction): Promise<void> => {
    const isReboot = action === 'reboot'
    const ok = await confirm({
      title: isReboot ? 'Reboot this device?' : 'Shut down this device?',
      message: isReboot
        ? 'All services will stop and the device will restart. HomeOS reopens automatically.'
        : 'The device will power off. You will need physical access to turn it back on.',
      confirmLabel: isReboot ? 'Confirm Reboot' : 'Confirm Shutdown',
      tone: isReboot ? 'warning' : 'danger'
    })
    if (!ok) return
    setStatus(null)
    setInProgress(action)
    const result = await powerAction(action)
    setInProgress(null)
    if (result.ok && result.data) {
      setStatus({ type: 'success', message: result.data.message })
    } else {
      setStatus({ type: 'error', message: result.error ?? `Failed to ${action}.` })
    }
  }

  const handleQuit = async (): Promise<void> => {
    const ok = await confirm({
      title: 'Quit HomeOS?',
      message: 'The kiosk will close and this screen will show the operating system until HomeOS is started again.',
      confirmLabel: 'Quit HomeOS',
      tone: 'danger'
    })
    if (!ok) return
    setInProgress('quit')
    void window.homeos?.quit()
  }

  const disabled = busy || inProgress !== null

  return (
    <SettingsDialogShell
      dialogId="power-controls"
      title="Power"
      description="Lock, restart or shut down this device."
      icon="lucide:power"
      iconTone="danger"
      closeLabel="Close power controls"
      testId="power-controls-dialog"
      size="sm"
    >
      {inProgress && (
        <div role="status" className="banner banner-info flex items-center gap-2 text-sm">
          <Icon icon="lucide:loader-2" className="h-4 w-4 animate-spin" aria-hidden />
          {PROGRESS_LABEL[inProgress]}
        </div>
      )}
      <StatusBanner status={status} testId="power-status" />

      <SettingsSection title="This App">
        <div className="grid grid-cols-2 gap-3">
          {hasPassword && (
            <PowerTile
              icon="lucide:lock"
              label="Lock Screen"
              disabled={disabled}
              onClick={() => void lockNow()}
            />
          )}
          <PowerTile
            icon="lucide:refresh-cw"
            label="Reload App"
            disabled={disabled}
            onClick={() => void window.homeos?.reload()}
          />
          <PowerTile icon="lucide:log-out" label="Quit HomeOS" disabled={disabled} onClick={() => void handleQuit()} />
        </div>
      </SettingsSection>

      <SettingsSection title="Device">
        <div className="grid grid-cols-2 gap-3">
          <PowerTile
            icon="lucide:rotate-ccw"
            label="Reboot Device"
            tone="warning"
            disabled={disabled}
            onClick={() => void runPowerAction('reboot')}
          />
          <PowerTile
            icon="lucide:power"
            label="Shutdown Device"
            tone="danger"
            disabled={disabled}
            onClick={() => void runPowerAction('shutdown')}
          />
        </div>
      </SettingsSection>
      {confirmDialog}
    </SettingsDialogShell>
  )
}

function PowerTile({
  icon,
  label,
  onClick,
  tone,
  disabled
}: {
  icon: string
  label: string
  onClick: () => void
  tone?: 'warning' | 'danger'
  disabled?: boolean
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex min-h-[88px] cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border p-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        tone === 'danger'
          ? 'btn-danger'
          : tone === 'warning'
            ? 'border-amber-500/40 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20'
            : 'btn-secondary'
      )}
    >
      <Icon icon={icon} className="h-6 w-6" aria-hidden />
      {label}
    </button>
  )
}
