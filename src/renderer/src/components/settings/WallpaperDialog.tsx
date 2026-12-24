import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Switch from '@radix-ui/react-switch'
import { Icon } from '@iconify/react'
import { WALLPAPER_PRESETS } from '@shared/wallpaperPresets'
import {
  getEffectiveWallpaperSlot,
  validateCustomWallpaperUrl,
  type OnlineWallpaperProvider,
  type WallpaperFit,
  type WallpaperMode,
  type WallpaperRefreshInterval,
  type WallpaperTarget
} from '@shared/wallpaperSchemas'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/stores/useAppStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { useWallpaperStore } from '@/stores/useWallpaperStore'
import { WallpaperLayer } from '@/components/layout/WallpaperLayer'
import { VirtualKeyboard } from '@/components/keyboard/VirtualKeyboard'

const MODE_OPTIONS: Array<{ value: WallpaperMode; label: string; icon: string }> = [
  { value: 'none', label: 'None', icon: 'lucide:ban' },
  { value: 'preset', label: 'Presets', icon: 'lucide:palette' },
  { value: 'local', label: 'My Images', icon: 'lucide:image' },
  { value: 'online', label: 'Online', icon: 'lucide:globe' }
]

const ONLINE_PROVIDER_OPTIONS: Array<{
  value: OnlineWallpaperProvider
  label: string
  description: string
  icon: string
}> = [
  { value: 'bing', label: 'Bing Daily', description: 'Featured daily photography', icon: 'lucide:sunrise' },
  { value: 'picsum', label: 'Picsum Curated', description: 'Random landscape photos', icon: 'lucide:camera' },
  { value: 'wikimedia', label: 'Wikimedia POTD', description: 'Commons Picture of the Day', icon: 'lucide:landmark' },
  { value: 'custom-url', label: 'Custom URL', description: 'Image URL or JSON feed', icon: 'lucide:link' }
]

const REFRESH_OPTIONS: Array<{ value: WallpaperRefreshInterval; label: string }> = [
  { value: 'manual', label: 'Manual only' },
  { value: '15m', label: 'Every 15 minutes' },
  { value: '1h', label: 'Every hour' },
  { value: '6h', label: 'Every 6 hours' },
  { value: '24h', label: 'Daily (24 hours)' }
]

const FIT_OPTIONS: Array<{ value: WallpaperFit; label: string }> = [
  { value: 'cover', label: 'Cover' },
  { value: 'contain', label: 'Contain' },
  { value: 'fill', label: 'Fill' }
]

function formatLastUpdated(iso: string | null): string {
  if (!iso) return 'Never updated'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Never updated'
  return `Updated ${date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  })}`
}

export function WallpaperDialog(): React.JSX.Element {
  const activeDialog = useAppStore((s) => s.activeDialog)
  const closeDialog = useAppStore((s) => s.closeDialog)
  const kbVisible = useKeyboardStore((s) => s.visible)

  const homescreen = useWallpaperStore((s) => s.homescreen)
  const lockscreen = useWallpaperStore((s) => s.lockscreen)
  const library = useWallpaperStore((s) => s.library)
  const wallpaperError = useWallpaperStore((s) => s.error)
  const clearWallpaperError = useWallpaperStore((s) => s.clearError)
  const updateSlot = useWallpaperStore((s) => s.updateSlot)
  const importImage = useWallpaperStore((s) => s.importImage)
  const deleteImage = useWallpaperStore((s) => s.deleteImage)
  const refreshOnline = useWallpaperStore((s) => s.refreshOnline)

  const [activeTab, setActiveTab] = useState<WallpaperTarget>('homescreen')
  const [customUrlDraft, setCustomUrlDraft] = useState('')
  const [urlError, setUrlError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const open = activeDialog === 'wallpaper-settings'
  const rawSlot = activeTab === 'homescreen' ? homescreen : lockscreen
  const effectiveSlot = getEffectiveWallpaperSlot({ homescreen, lockscreen }, activeTab)
  const isMirroredLockscreen = activeTab === 'lockscreen' && lockscreen.sameAsHomescreen

  useEffect(() => {
    setCustomUrlDraft(rawSlot.customUrl)
    setUrlError(null)
    setStatusMessage(null)
  }, [activeTab, open, rawSlot.customUrl])

  const handleSelectMode = async (mode: WallpaperMode): Promise<void> => {
    setUrlError(null)
    setStatusMessage(null)
    if (mode === 'preset') {
      const nextPreset = rawSlot.presetId ?? WALLPAPER_PRESETS[0].id
      await updateSlot({ target: activeTab, mode: 'preset', presetId: nextPreset })
      return
    }
    if (mode === 'local') {
      const nextLocal = rawSlot.localId ?? library[0]?.id ?? null
      await updateSlot({ target: activeTab, mode: 'local', localId: nextLocal })
      return
    }
    if (mode === 'online') {
      const ok = await updateSlot({ target: activeTab, mode: 'online' })
      if (ok && rawSlot.onlineProvider !== 'custom-url' && !rawSlot.cachedFileName) {
        await refreshOnline(activeTab)
      }
      return
    }
    await updateSlot({ target: activeTab, mode: 'none' })
  }

  const handleSelectProvider = async (provider: OnlineWallpaperProvider): Promise<void> => {
    setUrlError(null)
    setStatusMessage(null)
    const changed = provider !== rawSlot.onlineProvider
    const ok = await updateSlot({
      target: activeTab,
      mode: 'online',
      onlineProvider: provider
    })
    if (ok && provider !== 'custom-url' && (changed || !rawSlot.cachedFileName)) {
      await refreshOnline(activeTab)
    }
  }

  const handleApplyCustomUrl = async (): Promise<void> => {
    setStatusMessage(null)
    const validation = validateCustomWallpaperUrl(customUrlDraft)
    if (!validation.valid || !validation.normalizedUrl) {
      setUrlError(validation.error ?? 'Invalid URL.')
      return
    }
    setUrlError(null)
    const ok = await updateSlot({
      target: activeTab,
      mode: 'online',
      onlineProvider: 'custom-url',
      customUrl: validation.normalizedUrl
    })
    if (ok) {
      const fetched = await refreshOnline(activeTab)
      if (fetched) {
        setStatusMessage('Online wallpaper updated.')
      }
    }
  }

  const handleUpdateNow = async (): Promise<void> => {
    setStatusMessage(null)
    if (rawSlot.onlineProvider === 'custom-url') {
      await handleApplyCustomUrl()
      return
    }
    const ok = await refreshOnline(activeTab)
    if (ok) {
      setStatusMessage('Online wallpaper updated.')
    }
  }

  const handleApplyToBoth = async (): Promise<void> => {
    const source = activeTab === 'homescreen' ? homescreen : lockscreen
    const other: WallpaperTarget = activeTab === 'homescreen' ? 'lockscreen' : 'homescreen'
    const ok = await updateSlot({
      target: other,
      mode: source.mode,
      presetId: source.presetId,
      localId: source.localId,
      onlineProvider: source.onlineProvider,
      customUrl: source.customUrl,
      refreshInterval: source.refreshInterval,
      fit: source.fit,
      overlayOpacity: source.overlayOpacity,
      blurPx: source.blurPx,
      ...(other === 'lockscreen' ? { sameAsHomescreen: true } : {})
    })
    if (ok) {
      if (other === 'homescreen' && source.mode === 'online' && source.onlineProvider !== 'custom-url') {
        await refreshOnline('homescreen')
      }
      setStatusMessage(`Applied ${activeTab} wallpaper to both screens.`)
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          clearWallpaperError()
          closeDialog()
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="app-no-drag fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
        <Dialog.Content
          data-testid="wallpaper-dialog"
          onPointerDownOutside={(e) => {
            if (e.target instanceof Element && e.target.closest('[data-testid="virtual-keyboard"]')) {
              e.preventDefault()
            }
          }}
          onInteractOutside={(e) => {
            if (e.target instanceof Element && e.target.closest('[data-testid="virtual-keyboard"]')) {
              e.preventDefault()
            }
          }}
          className={cn(
            'app-no-drag fixed left-1/2 z-50 flex w-[min(94vw,760px)] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border shadow-2xl outline-none',
            kbVisible
              ? 'top-3 max-h-[calc(100vh-300px)]'
              : 'top-1/2 max-h-[90vh] -translate-y-1/2'
          )}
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
              <Icon icon="lucide:image" className="h-5 w-5" style={{ color: 'var(--accent)' }} />
              <Dialog.Title className="text-lg font-semibold">Wallpaper & Backgrounds</Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close wallpaper settings"
                className="touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
              >
                <Icon icon="lucide:x" className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>

          <div className="flex flex-col gap-5 overflow-y-auto p-6">
            {/* Target tabs */}
            <div
              role="tablist"
              aria-label="Wallpaper target screen"
              className="grid grid-cols-2 gap-2 rounded-xl border p-1"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)'
              }}
            >
              {(['homescreen', 'lockscreen'] as const).map((tab) => {
                const selected = activeTab === tab
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab)}
                    className={cn(
                      'touch-target flex cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors',
                      selected
                        ? 'bg-[var(--accent)] text-white'
                        : 'hover:bg-[var(--bg-hover)]'
                    )}
                  >
                    <Icon
                      icon={tab === 'homescreen' ? 'lucide:layout-grid' : 'lucide:lock'}
                      className="h-4 w-4"
                    />
                    {tab === 'homescreen' ? 'Homescreen' : 'Lockscreen'}
                  </button>
                )
              })}
            </div>

            {/* Live mini preview */}
            <div
              className="relative h-36 w-full overflow-hidden rounded-2xl border"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-app)'
              }}
            >
              <WallpaperLayer
                slot={effectiveSlot}
                effectiveTheme="dark"
                testId="wallpaper-preview"
                showAttribution
              />
              {activeTab === 'homescreen' ? (
                <div className="relative z-10 flex h-full flex-col justify-between p-3">
                  <div className="flex items-center justify-between rounded-lg bg-zinc-900/55 px-3 py-1.5 text-[11px] font-medium text-white backdrop-blur-md">
                    <span>HomeOS</span>
                    <span>Dashboard Preview</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="h-12 rounded-xl border border-white/15 bg-zinc-900/55 backdrop-blur-md" />
                    <div className="h-12 rounded-xl border border-white/15 bg-zinc-900/55 backdrop-blur-md" />
                    <div className="h-12 rounded-xl border border-white/15 bg-zinc-900/55 backdrop-blur-md" />
                  </div>
                </div>
              ) : (
                <div className="relative z-10 flex h-full items-center justify-center">
                  <div className="flex flex-col items-center rounded-2xl border border-white/15 bg-zinc-900/60 px-6 py-3 text-white backdrop-blur-md">
                    <div className="text-2xl font-bold tabular-nums">09:41</div>
                    <div className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-200/80">
                      <Icon icon="lucide:lock" className="h-3 w-3" />
                      Lockscreen Preview
                    </div>
                  </div>
                </div>
              )}
            </div>

            {activeTab === 'lockscreen' && (
              <div
                className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <div>
                  <label
                    htmlFor="wallpaper-same-as-homescreen"
                    className="block cursor-pointer text-sm font-medium"
                  >
                    Use Same Wallpaper as Homescreen
                  </label>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Mirror the homescreen image while keeping independent dim and blur controls.
                  </p>
                </div>
                <Switch.Root
                  id="wallpaper-same-as-homescreen"
                  checked={lockscreen.sameAsHomescreen}
                  onCheckedChange={(checked) =>
                    void updateSlot({ target: 'lockscreen', sameAsHomescreen: checked })
                  }
                  className="relative h-7 w-12 shrink-0 cursor-pointer rounded-full border border-transparent transition-colors data-[state=checked]:bg-[var(--accent)] data-[state=unchecked]:bg-zinc-600"
                >
                  <Switch.Thumb className="block h-5.5 w-5.5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[22px]" />
                </Switch.Root>
              </div>
            )}

            {!isMirroredLockscreen && (
              <>
                {/* Source mode selector */}
                <section className="flex flex-col gap-2.5">
                  <h3
                    className="text-xs font-semibold tracking-wider uppercase"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Background Source
                  </h3>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {MODE_OPTIONS.map((opt) => {
                      const active = rawSlot.mode === opt.value
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => void handleSelectMode(opt.value)}
                          className={cn(
                            'touch-target flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors',
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'hover:bg-[var(--bg-hover)]'
                          )}
                          style={!active ? { borderColor: 'var(--border-subtle)' } : undefined}
                        >
                          <Icon icon={opt.icon} className="h-4 w-4" />
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </section>

                {/* Presets gallery */}
                {rawSlot.mode === 'preset' && (
                  <section className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="wallpaper-presets-grid">
                    {WALLPAPER_PRESETS.map((preset) => {
                      const selected = rawSlot.presetId === preset.id
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            void updateSlot({
                              target: activeTab,
                              mode: 'preset',
                              presetId: preset.id
                            })
                          }
                          className={cn(
                            'group relative h-24 cursor-pointer overflow-hidden rounded-xl border text-left transition-all',
                            selected
                              ? 'ring-2 ring-[var(--accent)] border-[var(--accent)]'
                              : 'hover:border-[var(--accent)]'
                          )}
                          style={!selected ? { borderColor: 'var(--border-subtle)' } : undefined}
                        >
                          <div
                            className="absolute inset-0 bg-cover bg-center"
                            style={{ backgroundImage: preset.backgroundImage }}
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-2.5 py-2">
                            <div className="truncate text-xs font-semibold text-white">
                              {preset.name}
                            </div>
                          </div>
                          {selected && (
                            <span
                              className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full text-white"
                              style={{ backgroundColor: 'var(--accent)' }}
                            >
                              <Icon icon="lucide:check" className="h-3 w-3" />
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </section>
                )}

                {/* Local library */}
                {rawSlot.mode === 'local' && (
                  <section className="flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        Supported: PNG, JPEG, WebP, GIF, AVIF (max 20 MB)
                      </span>
                      <button
                        type="button"
                        onClick={() => void importImage(activeTab)}
                        className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold text-white"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        <Icon icon="lucide:upload" className="h-3.5 w-3.5" />
                        Upload Image
                      </button>
                    </div>

                    {library.length === 0 ? (
                      <div
                        className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-center text-xs"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-muted)'
                        }}
                      >
                        <Icon icon="lucide:image-plus" className="h-6 w-6" />
                        No local wallpapers uploaded yet. Click Upload Image to add one.
                      </div>
                    ) : (
                      <div
                        className="grid grid-cols-2 gap-3 sm:grid-cols-3"
                        data-testid="wallpaper-local-grid"
                      >
                        {library.map((item) => {
                          const selected = rawSlot.localId === item.id
                          return (
                            <div
                              key={item.id}
                              className={cn(
                                'relative h-24 overflow-hidden rounded-xl border',
                                selected && 'ring-2 ring-[var(--accent)] border-[var(--accent)]'
                              )}
                              style={!selected ? { borderColor: 'var(--border-subtle)' } : undefined}
                            >
                              <button
                                type="button"
                                aria-label={`Select ${item.name}`}
                                aria-pressed={selected}
                                onClick={() =>
                                  void updateSlot({
                                    target: activeTab,
                                    mode: 'local',
                                    localId: item.id
                                  })
                                }
                                className="h-full w-full cursor-pointer bg-cover bg-center"
                                style={{ backgroundImage: `url("${item.url}")` }}
                              />
                              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-2.5 py-1.5">
                                <div className="truncate text-[11px] font-medium text-white">
                                  {item.name}
                                </div>
                              </div>
                              <button
                                type="button"
                                aria-label={`Delete ${item.name}`}
                                onClick={() => void deleteImage(item.id)}
                                className="absolute top-1.5 right-1.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-black/60 text-white hover:bg-red-500/80"
                              >
                                <Icon icon="lucide:trash-2" className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </section>
                )}

                {/* Online auto-updating sources */}
                {rawSlot.mode === 'online' && (
                  <section className="flex flex-col gap-3 rounded-xl border p-4" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {ONLINE_PROVIDER_OPTIONS.map((prov) => {
                        const selected = rawSlot.onlineProvider === prov.value
                        return (
                          <button
                            key={prov.value}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => void handleSelectProvider(prov.value)}
                            className={cn(
                              'flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 text-left transition-colors',
                              selected
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                : 'hover:bg-[var(--bg-hover)]'
                            )}
                            style={
                              !selected
                                ? {
                                    borderColor: 'var(--border-subtle)',
                                    backgroundColor: 'var(--bg-surface)'
                                  }
                                : undefined
                            }
                          >
                            <Icon
                              icon={prov.icon}
                              className="h-4 w-4 shrink-0"
                              style={{ color: selected ? 'var(--accent)' : 'var(--text-secondary)' }}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold">{prov.label}</div>
                              <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                {prov.description}
                              </div>
                            </div>
                          </button>
                        )
                      })}
                    </div>

                    {rawSlot.onlineProvider === 'custom-url' && (
                      <div className="flex flex-col gap-2">
                        <label htmlFor="wallpaper-custom-url" className="text-xs font-medium">
                          Image URL or JSON Feed URL
                        </label>
                        <div className="flex gap-2">
                          <input
                            id="wallpaper-custom-url"
                            type="url"
                            value={customUrlDraft}
                            onChange={(e) => {
                              setCustomUrlDraft(e.target.value)
                              if (urlError) setUrlError(null)
                            }}
                            placeholder="https://example.com/wallpaper.jpg"
                            className="h-11 min-w-0 flex-1 rounded-xl border px-3 text-xs outline-none focus:border-[var(--accent)]"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: urlError ? 'var(--danger)' : 'var(--border-subtle)'
                            }}
                          />
                          <button
                            type="button"
                            disabled={rawSlot.refreshing}
                            onClick={() => void handleApplyCustomUrl()}
                            className="touch-target shrink-0 cursor-pointer rounded-xl px-4 text-xs font-semibold text-white disabled:opacity-50"
                            style={{ backgroundColor: 'var(--accent)' }}
                          >
                            Apply & Fetch
                          </button>
                        </div>
                        {urlError && (
                          <p role="alert" className="text-xs text-red-400">
                            {urlError}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <label className="flex items-center gap-2 text-xs font-medium">
                        <span style={{ color: 'var(--text-secondary)' }}>Auto-Update</span>
                        <select
                          aria-label="Auto-update interval"
                          value={rawSlot.refreshInterval}
                          onChange={(e) =>
                            void updateSlot({
                              target: activeTab,
                              refreshInterval: e.target.value as WallpaperRefreshInterval
                            })
                          }
                          className="h-10 rounded-lg border px-2.5 text-xs outline-none focus:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)'
                          }}
                        >
                          {REFRESH_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <button
                        type="button"
                        disabled={rawSlot.refreshing}
                        onClick={() => void handleUpdateNow()}
                        className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold hover:bg-[var(--bg-hover)] disabled:opacity-50"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)'
                        }}
                      >
                        <Icon
                          icon="lucide:refresh-cw"
                          className={cn('h-3.5 w-3.5', rawSlot.refreshing && 'animate-spin')}
                        />
                        {rawSlot.refreshing ? 'Updating...' : 'Update Now'}
                      </button>
                    </div>

                    <div className="flex flex-col gap-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      <div>{formatLastUpdated(rawSlot.lastUpdatedAt)}</div>
                      {rawSlot.attribution && (
                        <div className="truncate" title={rawSlot.attribution}>
                          Source: {rawSlot.attribution}
                        </div>
                      )}
                      {rawSlot.lastError && (
                        <div role="alert" className="text-red-400">
                          {rawSlot.lastError}
                        </div>
                      )}
                    </div>
                  </section>
                )}
              </>
            )}

            {/* Appearance controls */}
            <section
              className="flex flex-col gap-3 rounded-xl border p-4"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)'
              }}
            >
              <h3
                className="text-xs font-semibold tracking-wider uppercase"
                style={{ color: 'var(--text-muted)' }}
              >
                Appearance
              </h3>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <label htmlFor="wallpaper-overlay-opacity">Overlay Dim</label>
                    <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {rawSlot.overlayOpacity}%
                    </span>
                  </div>
                  <input
                    id="wallpaper-overlay-opacity"
                    type="range"
                    min={0}
                    max={85}
                    value={rawSlot.overlayOpacity}
                    onChange={(e) =>
                      void updateSlot({
                        target: activeTab,
                        overlayOpacity: Number(e.target.value)
                      })
                    }
                    className="h-2 w-full cursor-pointer accent-[var(--accent)]"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <label htmlFor="wallpaper-blur-px">Background Blur</label>
                    <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {rawSlot.blurPx}px
                    </span>
                  </div>
                  <input
                    id="wallpaper-blur-px"
                    type="range"
                    min={0}
                    max={24}
                    value={rawSlot.blurPx}
                    onChange={(e) =>
                      void updateSlot({
                        target: activeTab,
                        blurPx: Number(e.target.value)
                      })
                    }
                    className="h-2 w-full cursor-pointer accent-[var(--accent)]"
                  />
                </div>
              </div>

              {!isMirroredLockscreen && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-xs font-medium">Fit Mode</span>
                  <div className="flex gap-1.5">
                    {FIT_OPTIONS.map((fitOpt) => {
                      const active = rawSlot.fit === fitOpt.value
                      return (
                        <button
                          key={fitOpt.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            void updateSlot({ target: activeTab, fit: fitOpt.value })
                          }
                          className={cn(
                            'h-9 cursor-pointer rounded-lg border px-3 text-xs font-medium transition-colors',
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'hover:bg-[var(--bg-hover)]'
                          )}
                          style={!active ? { borderColor: 'var(--border-subtle)' } : undefined}
                        >
                          {fitOpt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </section>

            {(wallpaperError || statusMessage) && (
              <div
                role="alert"
                className={cn(
                  'rounded-xl border px-3.5 py-2.5 text-xs font-medium',
                  wallpaperError
                    ? 'border-red-500/40 bg-red-500/10 text-red-300'
                    : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                )}
              >
                {wallpaperError ?? statusMessage}
              </div>
            )}
          </div>

          <div
            className="flex flex-wrap items-center justify-between gap-2 border-t px-6 py-3.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => void handleApplyToBoth()}
              className="touch-target flex cursor-pointer items-center gap-1.5 rounded-xl border px-4 text-xs font-semibold hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Icon icon="lucide:copy" className="h-3.5 w-3.5" />
              Apply to Both Screens
            </button>
            <button
              type="button"
              onClick={() => closeDialog()}
              className="touch-target cursor-pointer rounded-xl px-5 text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Done
            </button>
          </div>
        </Dialog.Content>
        <VirtualKeyboard floating />
      </Dialog.Portal>
    </Dialog.Root>
  )
}
