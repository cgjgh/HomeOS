import { useEffect, useState } from 'react'
import { Icon } from '@iconify/react'
import type { HardwareControlsState } from '@shared/systemSchemas'
import { useAppStore } from '@/stores/useAppStore'
import { useDisplayPowerStore } from '@/stores/useDisplayPowerStore'
import {
  Button,
  RangeSlider,
  SettingsDialogShell,
  SettingsSection,
  SettingSwitchRow,
  StatusBanner,
  type StatusMessage
} from './SettingsUI'

const DEFAULT_STATE: HardwareControlsState = {
  brightness: { supported: false, percent: null },
  ambientLight: { supported: false, lux: null },
  volume: { supported: false, percent: null, muted: false },
  blankSupported: true
}

export function HardwareControlsDialog(): React.JSX.Element {
  const activeDialog = useAppStore((s) => s.activeDialog)
  const autoBrightness = useAppStore((s) => s.settings.autoBrightness)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const closeAllDialogs = useAppStore((s) => s.closeAllDialogs)
  const startScreensaver = useDisplayPowerStore((s) => s.startScreensaver)
  const open = activeDialog === 'hardware-controls'

  const [state, setState] = useState<HardwareControlsState>(DEFAULT_STATE)
  const [status, setStatus] = useState<StatusMessage>(null)
  const [loading, setLoading] = useState(false)
  const [blanking, setBlanking] = useState(false)

  useEffect(() => {
    if (!open) return
    setStatus(null)
    setLoading(true)
    void window.homeos
      ?.getHardwareState()
      .then((res) => {
        if (res.ok) setState(res.data)
        else setStatus({ type: 'error', message: res.error.message })
      })
      .finally(() => setLoading(false))
  }, [open])

  useEffect(() => {
    if (!open || !autoBrightness || !state.ambientLight.supported) return
    const timer = window.setInterval(() => {
      void window.homeos?.getHardwareState().then((res) => {
        if (res.ok) setState(res.data)
      })
    }, 4000)
    return () => window.clearInterval(timer)
  }, [open, autoBrightness, state.ambientLight.supported])

  /** Apply a hardware call; on failure surface the error instead of failing silently. */
  const applyResult = (
    res: Awaited<ReturnType<NonNullable<typeof window.homeos>['setVolume']>> | undefined,
    fallback: string
  ): void => {
    if (!res) return
    if (res.ok) setState(res.data)
    else setStatus({ type: 'error', message: res.error.message || fallback })
  }

  const handleBrightness = async (percent: number): Promise<void> => {
    if (autoBrightness) {
      const ok = await updateSettings({ autoBrightness: false })
      if (!ok) {
        useAppStore.getState().clearError()
      }
    }
    setState((prev) => ({ ...prev, brightness: { ...prev.brightness, percent } }))
    applyResult(await window.homeos?.setBrightness(percent), 'Failed to set brightness.')
  }

  const handleAutoBrightnessToggle = async (checked: boolean): Promise<void> => {
    const ok = await updateSettings({ autoBrightness: checked })
    if (!ok) {
      const store = useAppStore.getState()
      setStatus({ type: 'error', message: store.error ?? 'Failed to update auto-brightness.' })
      store.clearError()
      return
    }
    applyResult(await window.homeos?.getHardwareState(), 'Failed to refresh hardware state.')
  }

  const handleVolume = async (percent: number): Promise<void> => {
    setState((prev) => ({ ...prev, volume: { ...prev.volume, percent } }))
    applyResult(await window.homeos?.setVolume(percent), 'Failed to set volume.')
  }

  const handleToggleMute = async (): Promise<void> => {
    applyResult(await window.homeos?.setMuted(!state.volume.muted), 'Failed to change mute.')
  }

  const handleBlankScreen = async (): Promise<void> => {
    setStatus(null)
    setBlanking(true)
    const res = await window.homeos?.blankScreen()
    setBlanking(false)
    if (!res) return
    setStatus(res.ok ? { type: 'success', message: res.data.message } : { type: 'error', message: res.error.message })
  }

  const brightnessText =
    state.brightness.supported && state.brightness.percent !== null ? `${state.brightness.percent}%` : 'Unsupported'
  const volumeText =
    state.volume.supported && state.volume.percent !== null
      ? state.volume.muted
        ? 'Muted'
        : `${state.volume.percent}%`
      : 'Unsupported'

  return (
    <SettingsDialogShell
      dialogId="hardware-controls"
      title="Display & Audio"
      description="Brightness, volume and screen blanking."
      icon="lucide:sliders-horizontal"
      closeLabel="Close hardware controls"
      testId="hardware-controls-dialog"
      size="sm"
    >
      <StatusBanner status={status} testId="hardware-status" onDismiss={() => setStatus(null)} />

      <SettingsSection title="Display">
        <div className="settings-card flex flex-col gap-1 px-4 pt-3 pb-2">
          <div className="flex items-center justify-between text-sm font-medium">
            <label htmlFor="hw-brightness" className="flex items-center gap-2">
              <Icon icon="lucide:sun" className="h-4 w-4" style={{ color: 'var(--accent)' }} aria-hidden />
              Brightness
            </label>
            <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }} aria-hidden>
              {loading ? 'Loading…' : brightnessText}
            </span>
          </div>
          <RangeSlider
            id="hw-brightness"
            value={state.brightness.percent ?? 50}
            disabled={loading || !state.brightness.supported}
            ariaValueText={brightnessText}
            onCommit={(v) => void handleBrightness(v)}
          />
          {!loading && !state.brightness.supported && (
            <p className="pb-1 text-xs" style={{ color: 'var(--text-muted)' }}>
              No controllable backlight detected on this display.
            </p>
          )}
        </div>
        {state.brightness.supported && state.ambientLight.supported && (
          <SettingSwitchRow
            id="hw-auto-brightness"
            label="Auto-Brightness"
            description={
              state.ambientLight.lux !== null
                ? `Adjust screen brightness from the ambient light sensor (${state.ambientLight.lux} lux).`
                : 'Adjust screen brightness from the ambient light sensor.'
            }
            checked={autoBrightness}
            disabled={loading}
            onCheckedChange={(checked) => void handleAutoBrightnessToggle(checked)}
          />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            icon="lucide:sparkles"
            onClick={() => {
              closeAllDialogs()
              void startScreensaver()
            }}
          >
            Start Screensaver
          </Button>
          <Button
            icon="lucide:monitor-off"
            loading={blanking}
            disabled={!state.blankSupported}
            onClick={() => void handleBlankScreen()}
          >
            Blank Screen Now
          </Button>
        </div>
      </SettingsSection>

      <SettingsSection title="Audio">
        <div className="settings-card flex flex-col gap-1 px-4 pt-3 pb-2">
          <div className="flex items-center justify-between gap-2 text-sm font-medium">
            <label htmlFor="hw-volume" className="flex items-center gap-2">
              <Icon
                icon={state.volume.muted ? 'lucide:volume-x' : 'lucide:volume-2'}
                className="h-4 w-4"
                style={{ color: 'var(--accent)' }}
                aria-hidden
              />
              Audio Volume
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }} aria-hidden>
                {loading ? 'Loading…' : volumeText}
              </span>
              <Button
                disabled={loading || !state.volume.supported}
                onClick={() => void handleToggleMute()}
                aria-label={state.volume.muted ? 'Unmute audio' : 'Mute audio'}
                icon={state.volume.muted ? 'lucide:volume-2' : 'lucide:volume-x'}
              >
                {state.volume.muted ? 'Unmute' : 'Mute'}
              </Button>
            </div>
          </div>
          <RangeSlider
            id="hw-volume"
            value={state.volume.percent ?? 50}
            disabled={loading || !state.volume.supported}
            ariaValueText={volumeText}
            onCommit={(v) => void handleVolume(v)}
          />
        </div>
      </SettingsSection>
    </SettingsDialogShell>
  )
}
