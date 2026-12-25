import { useEffect, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import type { RestartReason } from '@shared/schemas'
import { useAppStore } from '@/stores/useAppStore'
import { useUpdaterStore } from '@/stores/useUpdaterStore'
import {
  Button,
  SettingsDialogShell,
  StatusBanner,
  TabPanel,
  Tabs,
  useConfirm,
  type StatusMessage,
  type TabDef
} from './SettingsUI'
import {
  AdvancedPanel,
  AppearancePanel,
  DataPanel,
  DevicePanel,
  GeneralPanel,
  UpdatesPanel,
  type PanelContext
} from './AppSettingsPanels'
import { SecurityPanel } from './SecurityPanel'
import { RemoteAccessPanel } from './RemoteAccessPanel'

export type SettingsCategory =
  | 'general'
  | 'appearance'
  | 'device'
  | 'security'
  | 'remote'
  | 'updates'
  | 'data'
  | 'advanced'

/** Ordered from most- to least-frequently used; maintenance/danger lives last. */
const CATEGORIES: TabDef<SettingsCategory>[] = [
  { id: 'general', label: 'General', icon: 'lucide:house' },
  { id: 'appearance', label: 'Appearance', icon: 'lucide:palette' },
  { id: 'device', label: 'Device', icon: 'lucide:monitor-smartphone' },
  { id: 'security', label: 'Security', icon: 'lucide:shield' },
  { id: 'remote', label: 'Remote Access', icon: 'lucide:smartphone' },
  { id: 'updates', label: 'Updates', icon: 'lucide:download' },
  { id: 'data', label: 'Backup & Data', icon: 'lucide:database' },
  { id: 'advanced', label: 'Advanced', icon: 'lucide:wrench' }
]

const RESTART_REASON_LABELS: Record<RestartReason, string> = {
  kioskMode: 'Kiosk Mode',
  enableGpuAcceleration: 'Hardware Acceleration'
}

const TAB_ID_PREFIX = 'app-settings'

export function AppSettingsDialog(): React.JSX.Element {
  const activeDialog = useAppStore((s) => s.activeDialog)
  const dialogParent = useAppStore((s) => s.dialogParent)
  const requiresRestart = useAppStore((s) => s.requiresRestart)
  const restartReasons = useAppStore((s) => s.restartReasons)
  const updaterStatus = useUpdaterStore((s) => s.status)

  const [category, setCategoryState] = useState<SettingsCategory>('general')
  const [status, setStatus] = useState<StatusMessage>(null)
  const { confirm, confirmWithPassword, confirmDialog } = useConfirm()
  const contentRef = useRef<HTMLDivElement | null>(null)

  const open = activeDialog === 'app-settings'

  useEffect(() => {
    if (!open) setStatus(null)
    if (activeDialog === null && dialogParent === null) {
      setCategoryState('general')
    }
  }, [open, activeDialog, dialogParent])

  const setCategory = (next: SettingsCategory): void => {
    setCategoryState(next)
    setStatus(null)
    contentRef.current?.scrollTo?.({ top: 0 })
  }

  const updateReady = updaterStatus === 'available' || updaterStatus === 'downloaded'
  const tabs = CATEGORIES.map((tab) =>
    tab.id === 'updates' && updateReady
      ? {
          ...tab,
          badge: (
            <span
              aria-label="Update available"
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: 'var(--accent)' }}
            />
          )
        }
      : tab
  )

  const ctx: PanelContext = { setStatus, confirm, confirmWithPassword }

  return (
    <SettingsDialogShell
      dialogId="app-settings"
      title="Settings"
      description="Personalize, secure and maintain this HomeOS device."
      icon="lucide:settings"
      closeLabel="Close settings"
      testId="app-settings-dialog"
      size="xl"
      fixedHeight
      withKeyboard
      scrollBody={false}
    >
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <nav
          aria-label="Settings categories"
          className="shrink-0 border-b p-2 sm:w-52 sm:overflow-y-auto sm:border-r sm:border-b-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Tabs
            tabs={tabs}
            value={category}
            onChange={setCategory}
            idPrefix={TAB_ID_PREFIX}
            ariaLabel="Settings categories"
            orientation="responsive"
          />
        </nav>

        <div
          ref={contentRef}
          className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-5"
        >
          {requiresRestart && (
            <div
              role="alert"
              data-testid="restart-banner"
              className="banner banner-warning flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <Icon icon="lucide:rotate-ccw" className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Restart required</div>
                  <p className="text-xs opacity-90">
                    Changed: {restartReasons.map((r) => RESTART_REASON_LABELS[r] ?? r).join(', ')}.
                    Restart HomeOS to apply.
                  </p>
                </div>
              </div>
              <Button variant="warning-solid" icon="lucide:rotate-ccw" onClick={() => void window.homeos?.relaunch()}>
                Restart Now
              </Button>
            </div>
          )}

          <StatusBanner status={status} testId="settings-status" onDismiss={() => setStatus(null)} />

          <TabPanel idPrefix={TAB_ID_PREFIX} tabId={category} className="flex flex-col gap-6">
            {category === 'general' && <GeneralPanel ctx={ctx} />}
            {category === 'appearance' && <AppearancePanel ctx={ctx} />}
            {category === 'device' && <DevicePanel ctx={ctx} />}
            {category === 'security' && <SecurityPanel ctx={ctx} />}
            {category === 'remote' && <RemoteAccessPanel ctx={ctx} />}
            {category === 'updates' && <UpdatesPanel ctx={ctx} />}
            {category === 'data' && <DataPanel ctx={ctx} />}
            {category === 'advanced' && <AdvancedPanel ctx={ctx} />}
          </TabPanel>
        </div>
      </div>
      {confirmDialog}
    </SettingsDialogShell>
  )
}
