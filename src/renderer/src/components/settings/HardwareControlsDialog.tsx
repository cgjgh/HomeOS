import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Icon } from '@iconify/react'
import type { HardwareControlsState } from '@shared/systemSchemas'
import { useAppStore } from '@/stores/useAppStore'

const DEFAULT_STATE: HardwareControlsState = {
  brightness: { supported: false, percent: null },
  volume: { supported: false, percent: null, muted: false },
  blankSupported: true
}

export function HardwareControlsDialog(): React.JSX.Element {
  const activeDialog = useAppStore((s) => s.activeDialog)
  const closeDialog = useAppStore((s) => s.closeDialog)
  const open = activeDialog === 'hardware-controls'

  const [state, setState] = useState<HardwareControlsState>(DEFAULT_STATE)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    setStatusMessage(null)
    setLoading(true)
    void window.homeos
      ?.getHardwareState()
      .then((res) => {
        if (res.ok) setState(res.data)
      })
      .finally(() => setLoading(false))
  }, [open])

  const handleBrightnessChange = async (percent: number): Promise<void> => {
    setState((prev) => ({
      ...prev,
      brightness: { ...prev.brightness, percent }
    }))
    const res = await window.homeos?.setBrightness(percent)
    if (res?.ok) setState(res.data)
  }

  const handleVolumeChange = async (percent: number): Promise<void> => {
    setState((prev) => ({
      ...prev,
      volume: { ...prev.volume, percent }
    }))
    const res = await window.homeos?.setVolume(percent)
    if (res?.ok) setState(res.data)
  }

  const handleToggleMute = async (): Promise<void> => {
    const nextMuted = !state.volume.muted
    const res = await window.homeos?.setMuted(nextMuted)
    if (res?.ok) setState(res.data)
  }

  const handleBlankScreen = async (): Promise<void> => {
    setStatusMessage(null)
    const res = await window.homeos?.blankScreen()
    if (!res) return
    setStatusMessage(res.ok ? res.data.message : res.error.message)
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && closeDialog()}>
      <Dialog.Portal>
        <Dialog.Overlay className="app-no-drag fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
        <Dialog.Content
          data-testid="hardware-controls-dialog"
          className="app-no-drag fixed top-1/2 left-1/2 z-50 flex w-[min(92vw,460px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-5 rounded-2xl border p-6 shadow-2xl outline-none"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)'
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Icon icon="lucide:sliders-horizontal" className="h-5 w-5" style={{ color: 'var(--accent)' }} />
              <Dialog.Title className="text-lg font-semibold">Display & Audio</Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close hardware controls"
                className="touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
              >
                <Icon icon="lucide:x" className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>

          <section
            className="flex flex-col gap-3 rounded-xl border p-4"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)'
            }}
          >
            <div className="flex items-center justify-between text-sm font-medium">
              <label htmlFor="hw-brightness" className="flex items-center gap-2">
                <Icon icon="lucide:sun" className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                Brightness
              </label>
              <span className="tabular-nums text-xs" style={{ color: 'var(--text-muted)' }}>
                {state.brightness.supported && state.brightness.percent !== null
                  ? `${state.brightness.percent}%`
                  : 'Unsupported'}
              </span>
            </div>
            <input
              id="hw-brightness"
              type="range"
              min={0}
              max={100}
              value={state.brightness.percent ?? 50}
              disabled={loading || !state.brightness.supported}
              onChange={(e) => void handleBrightnessChange(Number(e.target.value))}
              className="h-2 w-full cursor-pointer accent-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
            />
            {!loading && !state.brightness.supported && (
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                No controllable backlight detected on this display.
              </p>
            )}
          </section>

          <section
            className="flex flex-col gap-3 rounded-xl border p-4"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)'
            }}
          >
            <div className="flex items-center justify-between text-sm font-medium">
              <label htmlFor="hw-volume" className="flex items-center gap-2">
                <Icon
                  icon={state.volume.muted ? 'lucide:volume-x' : 'lucide:volume-2'}
                  className="h-4 w-4"
                  style={{ color: 'var(--accent)' }}
                />
                Audio Volume
              </label>
              <div className="flex items-center gap-2">
                <span className="tabular-nums text-xs" style={{ color: 'var(--text-muted)' }}>
                  {state.volume.supported && state.volume.percent !== null
                    ? state.volume.muted
                      ? 'Muted'
                      : `${state.volume.percent}%`
                    : 'Unsupported'}
                </span>
                <button
                  type="button"
                  disabled={loading || !state.volume.supported}
                  onClick={() => void handleToggleMute()}
                  aria-label={state.volume.muted ? 'Unmute audio' : 'Mute audio'}
                  className="flex h-8 cursor-pointer items-center rounded-lg border px-2.5 text-xs font-medium hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  {state.volume.muted ? 'Unmute' : 'Mute'}
                </button>
              </div>
            </div>
            <input
              id="hw-volume"
              type="range"
              min={0}
              max={100}
              value={state.volume.percent ?? 50}
              disabled={loading || !state.volume.supported}
              onChange={(e) => void handleVolumeChange(Number(e.target.value))}
              className="h-2 w-full cursor-pointer accent-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
            />
          </section>

          {statusMessage && (
            <div
              role="status"
              data-testid="hardware-status"
              className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300"
            >
              {statusMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => void handleBlankScreen()}
              className="touch-target flex cursor-pointer items-center gap-2 rounded-xl border px-4 text-xs font-medium hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Icon icon="lucide:monitor-off" className="h-4 w-4" />
              Blank Screen Now
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
