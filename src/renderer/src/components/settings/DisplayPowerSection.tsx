import { useEffect } from 'react'
import { Icon } from '@iconify/react'
import {
  formatIdleDurationLabel,
  type NightScheduleAction,
  type ScreensaverMode,
  type UpdateDisplayPowerConfigInput
} from '@shared/displayPowerSchemas'
import { useAppStore } from '@/stores/useAppStore'
import { useDisplayPowerStore } from '@/stores/useDisplayPowerStore'
import type { PanelContext } from './AppSettingsPanels'
import {
  Button,
  RangeSlider,
  RowBadge,
  SegmentedControl,
  SettingRow,
  SettingSwitchRow,
  SettingsSection
} from './SettingsUI'

interface DisplayPowerSectionProps {
  ctx: PanelContext
}

const DIM_TIMEOUT_OPTIONS = [0, 30_000, 60_000, 120_000, 300_000, 600_000, 900_000, 1_800_000]
const SCREENSAVER_TIMEOUT_OPTIONS = [0, 60_000, 120_000, 300_000, 600_000, 900_000, 1_800_000, 3_600_000]
const BLANK_TIMEOUT_OPTIONS = [0, 300_000, 600_000, 900_000, 1_800_000, 3_600_000, 7_200_000]
const PHOTO_INTERVAL_OPTIONS = [
  { value: 15, label: '15s' },
  { value: 30, label: '30s' },
  { value: 60, label: '1 min' },
  { value: 300, label: '5 min' }
]

const SCREENSAVER_MODE_OPTIONS: { value: ScreensaverMode; label: string; icon: string }[] = [
  { value: 'clock', label: 'Clock', icon: 'lucide:clock' },
  { value: 'photo-frame', label: 'Photo Frame', icon: 'lucide:image' },
  { value: 'minimal', label: 'Minimal', icon: 'lucide:moon' }
]

const NIGHT_ACTION_OPTIONS: { value: NightScheduleAction; label: string; icon: string }[] = [
  { value: 'dim', label: 'Dim', icon: 'lucide:sun-dim' },
  { value: 'screensaver', label: 'Screensaver', icon: 'lucide:sparkles' },
  { value: 'blank', label: 'Screen Off', icon: 'lucide:monitor-off' }
]

const STAGE_LABELS: Record<string, string> = {
  active: 'Active',
  dimmed: 'Dimmed',
  screensaver: 'Screensaver',
  blanked: 'Screen Off'
}

export function DisplayPowerSection({ ctx }: DisplayPowerSectionProps): React.JSX.Element {
  const closeAllDialogs = useAppStore((s) => s.closeAllDialogs)
  const dp = useDisplayPowerStore()

  useEffect(() => {
    void useDisplayPowerStore.getState().loadState()
  }, [])

  const apply = async (patch: UpdateDisplayPowerConfigInput): Promise<void> => {
    const ok = await dp.updateConfig(patch)
    if (!ok) {
      const err = useDisplayPowerStore.getState().error
      ctx.setStatus({ type: 'error', message: err ?? 'Failed to update display power settings.' })
      useDisplayPowerStore.getState().clearError()
    }
  }

  const handlePreviewScreensaver = async (): Promise<void> => {
    closeAllDialogs()
    await dp.startScreensaver()
  }

  return (
    <>
      <SettingsSection title="Idle Power Pipeline">
        <div className="settings-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span style={{ color: 'var(--text-muted)' }}>Status:</span>
            <RowBadge tone={dp.stage === 'active' ? 'accent' : 'warning'}>
              {STAGE_LABELS[dp.stage] ?? dp.stage}
            </RowBadge>
            {dp.inNightSchedule && <RowBadge tone="warning">Quiet Hours Active</RowBadge>}
          </div>
          <Button
            icon="lucide:sparkles"
            data-testid="preview-screensaver-btn"
            onClick={() => void handlePreviewScreensaver()}
          >
            Preview Screensaver
          </Button>
        </div>

        <SettingSwitchRow
          id="dp-enabled"
          label="Enable Idle Power Pipeline"
          description="Automatically dim, launch an ambient screensaver, and blank the display when idle."
          checked={dp.enabled}
          onCheckedChange={(checked) => void apply({ enabled: checked })}
        />

        <SettingRow
          label="Dim After"
          htmlFor="dp-dim-after"
          description="Lower display brightness after inactivity."
        >
          <select
            id="dp-dim-after"
            value={dp.dimAfterMs}
            disabled={!dp.enabled}
            onChange={(e) => void apply({ dimAfterMs: Number(e.target.value) })}
            className="settings-field w-36"
          >
            {DIM_TIMEOUT_OPTIONS.map((ms) => (
              <option key={ms} value={ms}>
                {formatIdleDurationLabel(ms)}
              </option>
            ))}
          </select>
        </SettingRow>

        {dp.enabled && dp.dimAfterMs > 0 && (
          <div className="settings-card flex flex-col gap-1 px-4 pt-3 pb-2">
            <div className="flex items-center justify-between text-sm font-medium">
              <label htmlFor="dp-dim-brightness" className="flex items-center gap-2">
                <Icon icon="lucide:sun-dim" className="h-4 w-4" style={{ color: 'var(--accent)' }} aria-hidden />
                Dim Brightness
              </label>
              <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {dp.dimBrightnessPercent}%
              </span>
            </div>
            <RangeSlider
              id="dp-dim-brightness"
              value={dp.dimBrightnessPercent}
              min={5}
              max={80}
              step={5}
              ariaValueText={`${dp.dimBrightnessPercent}%`}
              onCommit={(value) => void apply({ dimBrightnessPercent: value })}
            />
          </div>
        )}

        <SettingRow
          label="Screensaver After"
          htmlFor="dp-screensaver-after"
          description="Show the ambient screensaver after inactivity."
        >
          <select
            id="dp-screensaver-after"
            value={dp.screensaverAfterMs}
            disabled={!dp.enabled}
            onChange={(e) => void apply({ screensaverAfterMs: Number(e.target.value) })}
            className="settings-field w-36"
          >
            {SCREENSAVER_TIMEOUT_OPTIONS.map((ms) => (
              <option key={ms} value={ms}>
                {formatIdleDurationLabel(ms)}
              </option>
            ))}
          </select>
        </SettingRow>

        <SettingRow label="Screensaver Style" description="Choose what appears during idle mode.">
          <SegmentedControl
            ariaLabel="Screensaver Style"
            options={SCREENSAVER_MODE_OPTIONS}
            value={dp.screensaverMode}
            onChange={(screensaverMode) => void apply({ screensaverMode })}
          />
        </SettingRow>

        {dp.screensaverMode === 'photo-frame' && (
          <SettingRow
            label="Photo Interval"
            htmlFor="dp-photo-interval"
            description="How often to cycle through uploaded wallpaper photos."
          >
            <select
              id="dp-photo-interval"
              value={dp.screensaverPhotoIntervalSec}
              onChange={(e) => void apply({ screensaverPhotoIntervalSec: Number(e.target.value) })}
              className="settings-field w-36"
            >
              {PHOTO_INTERVAL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </SettingRow>
        )}

        <SettingSwitchRow
          id="dp-show-clock"
          label="Show Clock"
          description="Display the current time and date on the screensaver."
          checked={dp.screensaverShowClock}
          onCheckedChange={(checked) => void apply({ screensaverShowClock: checked })}
        />

        <SettingSwitchRow
          id="dp-show-weather"
          label="Show Weather"
          description="Include current weather when weather is configured."
          checked={dp.screensaverShowWeather}
          onCheckedChange={(checked) => void apply({ screensaverShowWeather: checked })}
        />

        <SettingSwitchRow
          id="dp-burn-in-shift"
          label="Burn-In Protection"
          description="Subtly shift screensaver elements every minute."
          checked={dp.screensaverBurnInShift}
          onCheckedChange={(checked) => void apply({ screensaverBurnInShift: checked })}
        />

        <SettingRow
          label="Turn Screen Off After"
          htmlFor="dp-blank-after"
          description="Blank the display completely after extended inactivity."
        >
          <select
            id="dp-blank-after"
            value={dp.blankAfterMs}
            disabled={!dp.enabled}
            onChange={(e) => void apply({ blankAfterMs: Number(e.target.value) })}
            className="settings-field w-36"
          >
            {BLANK_TIMEOUT_OPTIONS.map((ms) => (
              <option key={ms} value={ms}>
                {formatIdleDurationLabel(ms)}
              </option>
            ))}
          </select>
        </SettingRow>
      </SettingsSection>

      <SettingsSection title="Night Schedule (Quiet Hours)">
        <SettingSwitchRow
          id="dp-night-enabled"
          label="Enable Night Schedule"
          description="Automatically dim or turn off the display overnight and wake in the morning."
          checked={dp.nightScheduleEnabled}
          onCheckedChange={(checked) => void apply({ nightScheduleEnabled: checked })}
        />

        <SettingRow
          label="Start Time"
          htmlFor="dp-night-start"
          description="When quiet hours begin (24-hour local time)."
        >
          <input
            id="dp-night-start"
            type="time"
            value={dp.nightStartTime}
            disabled={!dp.nightScheduleEnabled}
            onChange={(e) => {
              if (e.target.value) void apply({ nightStartTime: e.target.value })
            }}
            className="settings-field w-36"
          />
        </SettingRow>

        <SettingRow
          label="End Time"
          htmlFor="dp-night-end"
          description="When the display wakes automatically."
        >
          <input
            id="dp-night-end"
            type="time"
            value={dp.nightEndTime}
            disabled={!dp.nightScheduleEnabled}
            onChange={(e) => {
              if (e.target.value) void apply({ nightEndTime: e.target.value })
            }}
            className="settings-field w-36"
          />
        </SettingRow>

        <SettingRow
          label="Night Behavior"
          description="Action taken automatically during quiet hours."
        >
          <SegmentedControl
            ariaLabel="Night Behavior"
            options={NIGHT_ACTION_OPTIONS}
            value={dp.nightAction}
            onChange={(nightAction) => void apply({ nightAction })}
          />
        </SettingRow>

        {dp.nightAction !== 'blank' && (
          <div className="settings-card flex flex-col gap-1 px-4 pt-3 pb-2">
            <div className="flex items-center justify-between text-sm font-medium">
              <label htmlFor="dp-night-brightness" className="flex items-center gap-2">
                <Icon icon="lucide:moon" className="h-4 w-4" style={{ color: 'var(--accent)' }} aria-hidden />
                Night Brightness
              </label>
              <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {dp.nightBrightnessPercent}%
              </span>
            </div>
            <RangeSlider
              id="dp-night-brightness"
              value={dp.nightBrightnessPercent}
              min={1}
              max={50}
              step={1}
              ariaValueText={`${dp.nightBrightnessPercent}%`}
              onCommit={(value) => void apply({ nightBrightnessPercent: value })}
            />
          </div>
        )}
      </SettingsSection>
    </>
  )
}
