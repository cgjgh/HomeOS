import { useEffect, useState } from 'react'
import { Icon } from '@iconify/react'
import {
  buildGradientBackground,
  getWallpaperPreset,
  GRADIENT_PALETTE_PRESETS,
  WALLPAPER_PRESET_CATEGORIES,
  WALLPAPER_PRESETS,
  type WallpaperPreset,
  type WallpaperPresetCategory
} from '@shared/wallpaperPresets'
import {
  getEffectiveWallpaperSlot,
  validateCustomWallpaperUrl,
  type LocalWallpaperView,
  type OnlineWallpaperProvider,
  type WallpaperFit,
  type WallpaperGradientConfig,
  type WallpaperGradientStyle,
  type WallpaperMode,
  type WallpaperRefreshInterval,
  type WallpaperTarget
} from '@shared/wallpaperSchemas'
import { cn } from '@/lib/cn'
import { resolveTheme, useAppStore } from '@/stores/useAppStore'
import { useWallpaperStore } from '@/stores/useWallpaperStore'
import { WallpaperLayer } from '@/components/layout/WallpaperLayer'
import {
  Button,
  Field,
  RangeSlider,
  SegmentedControl,
  SettingSwitchRow,
  SettingsDialogShell,
  SettingsSection,
  StatusBanner,
  TabPanel,
  Tabs,
  fieldA11y,
  useConfirm,
  type SegmentOption,
  type StatusMessage
} from './SettingsUI'

// Instant-apply dialog: every control writes straight to the wallpaper store.

type Slot = ReturnType<typeof useWallpaperStore.getState>['homescreen']
type UpdateSlot = ReturnType<typeof useWallpaperStore.getState>['updateSlot']

const ID_PREFIX = 'wallpaper'

const TARGET_TABS: Array<{ id: WallpaperTarget; label: string; icon: string }> = [
  { id: 'homescreen', label: 'Homescreen', icon: 'lucide:layout-grid' },
  { id: 'lockscreen', label: 'Lockscreen', icon: 'lucide:lock' }
]

const MODE_OPTIONS: SegmentOption<WallpaperMode>[] = [
  { value: 'none', label: 'None', icon: 'lucide:ban' },
  { value: 'preset', label: 'Presets', icon: 'lucide:palette' },
  { value: 'gradient', label: 'Gradient', icon: 'lucide:blend' },
  { value: 'local', label: 'My Images', icon: 'lucide:image' },
  { value: 'online', label: 'Online', icon: 'lucide:globe' }
]

const GRADIENT_STYLE_OPTIONS: SegmentOption<WallpaperGradientStyle>[] = [
  { value: 'mesh', label: 'Mesh' },
  { value: 'linear', label: 'Linear' },
  { value: 'radial', label: 'Radial' }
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
  { value: 'nasa', label: 'NASA Space', description: 'Hubble & Webb space imagery', icon: 'lucide:orbit' },
  { value: 'custom-url', label: 'Custom URL', description: 'Image URL or JSON feed', icon: 'lucide:link' }
]

const REFRESH_OPTIONS: Array<{ value: WallpaperRefreshInterval; label: string }> = [
  { value: 'manual', label: 'Manual only' },
  { value: '15m', label: 'Every 15 minutes' },
  { value: '1h', label: 'Every hour' },
  { value: '6h', label: 'Every 6 hours' },
  { value: '24h', label: 'Daily (24 hours)' }
]

const FIT_OPTIONS: SegmentOption<WallpaperFit>[] = [
  { value: 'cover', label: 'Cover' },
  { value: 'contain', label: 'Contain' },
  { value: 'fill', label: 'Fill' }
]

const DEFAULT_EXTRA_STOPS = ['#0b132b', '#2563eb', '#38bdf8', '#c084fc'] as const

type PresetFilterCategory = 'all' | WallpaperPresetCategory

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

function describeActiveSlot(slot: Slot): string {
  if (slot.mode === 'preset') {
    const preset = getWallpaperPreset(slot.presetId)
    if (!preset) return 'Preset'
    return preset.category === 'live' ? `${preset.name} · Live` : preset.name
  }
  if (slot.mode === 'gradient') {
    const styleLabel =
      slot.gradient.style === 'linear'
        ? 'Linear'
        : slot.gradient.style === 'radial'
          ? 'Radial'
          : 'Mesh'
    return slot.gradient.animated ? `${styleLabel} Gradient · Live` : `${styleLabel} Gradient`
  }
  if (slot.mode === 'local') return 'Custom Image'
  if (slot.mode === 'online') {
    const found = ONLINE_PROVIDER_OPTIONS.find((p) => p.value === slot.onlineProvider)
    return found ? found.label : 'Online'
  }
  return 'Default Surface'
}

// ---------------------------------------------------------------------------
// Dialog
// ---------------------------------------------------------------------------

export function WallpaperDialog(): React.JSX.Element {
  const activeDialog = useAppStore((s) => s.activeDialog)
  const closeDialog = useAppStore((s) => s.closeDialog)
  const themeSetting = useAppStore((s) => s.settings.theme)

  const homescreen = useWallpaperStore((s) => s.homescreen)
  const lockscreen = useWallpaperStore((s) => s.lockscreen)
  const library = useWallpaperStore((s) => s.library)
  const wallpaperError = useWallpaperStore((s) => s.error)
  const clearWallpaperError = useWallpaperStore((s) => s.clearError)
  const updateSlot = useWallpaperStore((s) => s.updateSlot)
  const importImage = useWallpaperStore((s) => s.importImage)
  const deleteImage = useWallpaperStore((s) => s.deleteImage)
  const refreshOnline = useWallpaperStore((s) => s.refreshOnline)

  const { confirm, confirmDialog } = useConfirm()

  const [activeTab, setActiveTab] = useState<WallpaperTarget>('homescreen')
  const [customUrlDraft, setCustomUrlDraft] = useState('')
  const [urlError, setUrlError] = useState<string | null>(null)
  const [status, setStatus] = useState<StatusMessage>(null)
  const [uploading, setUploading] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const open = activeDialog === 'wallpaper-settings'
  const rawSlot = activeTab === 'homescreen' ? homescreen : lockscreen
  const effectiveSlot = getEffectiveWallpaperSlot({ homescreen, lockscreen }, activeTab)
  const isMirroredLockscreen = activeTab === 'lockscreen' && lockscreen.sameAsHomescreen
  const previewTheme = activeTab === 'homescreen' ? resolveTheme(themeSetting) : 'dark'

  // Reset transient UI when switching screens or (re)opening the dialog.
  useEffect(() => {
    setUrlError(null)
    setStatus(null)
  }, [activeTab, open])

  // Keep the URL draft in sync with the persisted value without wiping status messages.
  useEffect(() => {
    setCustomUrlDraft(rawSlot.customUrl)
  }, [activeTab, open, rawSlot.customUrl])

  /** Start of every user action: clear stale feedback so errors never linger. */
  const beginAction = (): void => {
    setStatus(null)
    if (wallpaperError) clearWallpaperError()
  }

  const handleSelectMode = async (mode: WallpaperMode): Promise<void> => {
    beginAction()
    setUrlError(null)
    if (mode === 'preset') {
      const nextPreset = rawSlot.presetId ?? WALLPAPER_PRESETS[0].id
      await updateSlot({ target: activeTab, mode: 'preset', presetId: nextPreset })
      return
    }
    if (mode === 'gradient') {
      await updateSlot({ target: activeTab, mode: 'gradient', gradient: rawSlot.gradient })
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
    beginAction()
    setUrlError(null)
    const changed = provider !== rawSlot.onlineProvider
    const ok = await updateSlot({ target: activeTab, mode: 'online', onlineProvider: provider })
    if (ok && provider !== 'custom-url' && (changed || !rawSlot.cachedFileName)) {
      await refreshOnline(activeTab)
    }
  }

  const handleApplyCustomUrl = async (): Promise<void> => {
    beginAction()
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
    if (ok && (await refreshOnline(activeTab))) {
      setStatus({ type: 'success', message: 'Online wallpaper updated.' })
    }
  }

  const handleUpdateNow = async (): Promise<void> => {
    if (rawSlot.onlineProvider === 'custom-url') {
      await handleApplyCustomUrl()
      return
    }
    beginAction()
    if (await refreshOnline(activeTab)) {
      setStatus({ type: 'success', message: 'Online wallpaper updated.' })
    }
  }

  const handleUpload = async (): Promise<void> => {
    beginAction()
    setUploading(true)
    try {
      if (await importImage(activeTab)) {
        setStatus({ type: 'success', message: 'Image added and applied.' })
      }
    } finally {
      setUploading(false)
    }
  }

  const handleDelete = async (item: LocalWallpaperView): Promise<void> => {
    beginAction()
    const inUse = homescreen.localId === item.id || lockscreen.localId === item.id
    const confirmed = await confirm({
      title: 'Delete image?',
      message: inUse
        ? `"${item.name}" is currently in use. Deleting it removes it from your library and the affected screen will fall back to no wallpaper.`
        : `"${item.name}" will be permanently removed from your library.`,
      confirmLabel: 'Delete Image',
      tone: 'danger'
    })
    if (!confirmed) return
    setDeletingId(item.id)
    try {
      if (await deleteImage(item.id)) {
        setStatus({ type: 'success', message: `Deleted "${item.name}".` })
      }
    } finally {
      setDeletingId(null)
    }
  }

  const handleApplyToBoth = async (): Promise<void> => {
    beginAction()
    const source = rawSlot
    const other: WallpaperTarget = activeTab === 'homescreen' ? 'lockscreen' : 'homescreen'
    const ok = await updateSlot({
      target: other,
      mode: source.mode,
      presetId: source.presetId,
      gradient: source.gradient,
      localId: source.localId,
      onlineProvider: source.onlineProvider,
      customUrl: source.customUrl,
      refreshInterval: source.refreshInterval,
      fit: source.fit,
      overlayOpacity: source.overlayOpacity,
      blurPx: source.blurPx,
      vignette: source.vignette,
      ...(other === 'lockscreen' ? { sameAsHomescreen: true } : {})
    })
    if (ok) {
      if (other === 'homescreen' && source.mode === 'online' && source.onlineProvider !== 'custom-url') {
        await refreshOnline('homescreen')
      }
      setStatus({
        type: 'success',
        message: `Applied ${activeTab === 'homescreen' ? 'Homescreen' : 'Lockscreen'} wallpaper to both screens.`
      })
    }
  }

  const banner: StatusMessage = wallpaperError ? { type: 'error', message: wallpaperError } : status
  const dismissBanner = (): void => {
    if (wallpaperError) clearWallpaperError()
    setStatus(null)
  }

  return (
    <SettingsDialogShell
      dialogId="wallpaper-settings"
      title="Wallpaper & Backgrounds"
      description="Changes apply instantly to the selected screen."
      icon="lucide:image"
      closeLabel="Close wallpaper settings"
      testId="wallpaper-dialog"
      size="lg"
      withKeyboard
      onBeforeClose={() => {
        clearWallpaperError()
        return true
      }}
      footer={
        <>
          <Button icon="lucide:copy" onClick={() => void handleApplyToBoth()} className="mr-auto">
            Apply to Both Screens
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              clearWallpaperError()
              closeDialog()
            }}
          >
            Done
          </Button>
        </>
      }
    >
      {/* 1. Target screen */}
      <Tabs
        tabs={TARGET_TABS}
        value={activeTab}
        onChange={setActiveTab}
        idPrefix={ID_PREFIX}
        ariaLabel="Wallpaper target screen"
        className="settings-card p-1 [&>[role=tab]]:flex-1 [&>[role=tab]]:justify-center"
      />

      <TabPanel idPrefix={ID_PREFIX} tabId={activeTab} className="flex flex-col gap-6">
        <WallpaperPreview
          target={activeTab}
          slot={effectiveSlot}
          effectiveTheme={previewTheme}
        />

        <StatusBanner status={banner} onDismiss={dismissBanner} testId="wallpaper-status" />

        {activeTab === 'lockscreen' && (
          <SettingSwitchRow
            id="wallpaper-same-as-homescreen"
            label="Use Same Wallpaper as Homescreen"
            description="Mirror the homescreen image while keeping independent dim, blur, and vignette controls."
            checked={lockscreen.sameAsHomescreen}
            onCheckedChange={(checked) => {
              beginAction()
              void updateSlot({ target: 'lockscreen', sameAsHomescreen: checked })
            }}
          />
        )}

        {/* 2. Source */}
        {!isMirroredLockscreen && (
          <SettingsSection title="Background Source">
            <SegmentedControl
              options={MODE_OPTIONS}
              value={rawSlot.mode}
              onChange={(mode) => void handleSelectMode(mode)}
              ariaLabel="Background source"
              className="grid-cols-2! sm:grid-cols-5!"
            />

            {rawSlot.mode === 'preset' && (
              <PresetGrid
                selectedId={rawSlot.presetId}
                onSelect={(presetId) => {
                  beginAction()
                  void updateSlot({ target: activeTab, mode: 'preset', presetId })
                }}
              />
            )}

            {rawSlot.mode === 'gradient' && (
              <GradientStudio
                gradient={rawSlot.gradient}
                onChange={(gradient) => {
                  beginAction()
                  void updateSlot({ target: activeTab, mode: 'gradient', gradient })
                }}
              />
            )}

            {rawSlot.mode === 'local' && (
              <LocalPicker
                library={library}
                selectedId={rawSlot.localId}
                uploading={uploading}
                onUpload={() => void handleUpload()}
                onSelect={(localId) => {
                  beginAction()
                  void updateSlot({ target: activeTab, mode: 'local', localId })
                }}
              />
            )}

            {rawSlot.mode === 'online' && (
              <OnlineSourcePanel
                slot={rawSlot}
                target={activeTab}
                customUrlDraft={customUrlDraft}
                urlError={urlError}
                onDraftChange={(value) => {
                  setCustomUrlDraft(value)
                  if (urlError) setUrlError(null)
                }}
                onSelectProvider={(p) => void handleSelectProvider(p)}
                onApplyCustomUrl={() => void handleApplyCustomUrl()}
                onUpdateNow={() => void handleUpdateNow()}
                updateSlot={updateSlot}
                beginAction={beginAction}
              />
            )}
          </SettingsSection>
        )}

        {/* 3. Appearance */}
        <AppearanceSection
          key={activeTab}
          slot={rawSlot}
          target={activeTab}
          showFit={!isMirroredLockscreen && rawSlot.mode !== 'gradient'}
          updateSlot={updateSlot}
        />

        {/* 4. Library management */}
        {library.length > 0 && (
          <LibraryManager
            library={library}
            inUseIds={[homescreen.localId, lockscreen.localId]}
            deletingId={deletingId}
            onDelete={(item) => void handleDelete(item)}
          />
        )}
      </TabPanel>

      {confirmDialog}
    </SettingsDialogShell>
  )
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function WallpaperPreview({
  target,
  slot,
  effectiveTheme
}: {
  target: WallpaperTarget
  slot: ReturnType<typeof getEffectiveWallpaperSlot>
  effectiveTheme: 'dark' | 'light'
}): React.JSX.Element {
  const isLight = effectiveTheme === 'light'
  const surfaceClass = isLight
    ? 'border-slate-900/12 bg-white/65 text-slate-900'
    : 'border-white/15 bg-zinc-900/55 text-white'

  return (
    <div
      className="relative h-44 w-full shrink-0 overflow-hidden rounded-2xl border shadow-inner"
      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-app)' }}
    >
      <WallpaperLayer
        slot={slot}
        effectiveTheme={effectiveTheme}
        testId="wallpaper-preview"
        showAttribution
      />

      {target === 'homescreen' ? (
        <div className="relative z-10 flex h-full flex-col justify-between p-3.5" aria-hidden>
          <div
            className={cn(
              'flex items-center justify-between rounded-xl border px-3 py-1.5 text-[11px] font-medium backdrop-blur-md',
              surfaceClass
            )}
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
              HomeOS
            </span>
            <span className={isLight ? 'text-slate-600' : 'text-zinc-200/80'}>
              {describeActiveSlot(slot)}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className={cn('h-14 rounded-xl border backdrop-blur-md', surfaceClass)}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex h-full items-center justify-center p-3" aria-hidden>
          <div className="flex flex-col items-center rounded-2xl border border-white/15 bg-zinc-900/60 px-7 py-3.5 text-white shadow-lg backdrop-blur-md">
            <div className="text-3xl font-bold tracking-tight tabular-nums">09:41</div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-200/85">
              <Icon icon="lucide:lock" className="h-3 w-3" />
              <span>{describeActiveSlot(slot)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SelectedCheck(): React.JSX.Element {
  return (
    <span
      className="absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full text-white shadow"
      style={{ backgroundColor: 'var(--accent)' }}
      aria-hidden
    >
      <Icon icon="lucide:check" className="h-3.5 w-3.5" />
    </span>
  )
}

function tileClass(selected: boolean, heightClass = 'h-24'): string {
  return cn(
    'relative cursor-pointer overflow-hidden rounded-xl border text-left transition-all',
    heightClass,
    selected
      ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]'
      : 'border-[var(--border-subtle)] hover:border-[var(--accent)]'
  )
}

function PresetGrid({
  selectedId,
  onSelect
}: {
  selectedId: string | null
  onSelect: (id: string) => void
}): React.JSX.Element {
  const [category, setCategory] = useState<PresetFilterCategory>('all')

  const filtered: readonly WallpaperPreset[] =
    category === 'all'
      ? WALLPAPER_PRESETS
      : WALLPAPER_PRESETS.filter((preset) => preset.category === category)

  const handleShuffle = (): void => {
    const pool = filtered.length > 1 ? filtered.filter((p) => p.id !== selectedId) : filtered
    const pick = pool[Math.floor(Math.random() * pool.length)]
    if (pick) onSelect(pick.id)
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="no-scrollbar flex flex-1 flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Preset category filter"
        >
          <button
            type="button"
            aria-pressed={category === 'all'}
            onClick={() => setCategory('all')}
            className={cn(
              'flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
              category === 'all'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]'
            )}
          >
            All
          </button>
          {WALLPAPER_PRESET_CATEGORIES.map((cat) => {
            const active = category === cat.id
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(cat.id)}
                className={cn(
                  'flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]'
                )}
              >
                <Icon icon={cat.icon} className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {cat.label}
              </button>
            )
          })}
        </div>

        <Button icon="lucide:shuffle" onClick={handleShuffle} className="min-h-9! px-3! text-xs!">
          Shuffle
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="wallpaper-presets-grid">
        {filtered.map((preset) => {
          const selected = selectedId === preset.id
          const isLive = Boolean(preset.animatedOrbs && preset.animatedOrbs.length > 0)
          return (
            <button
              key={preset.id}
              type="button"
              aria-label={preset.name}
              aria-pressed={selected}
              onClick={() => onSelect(preset.id)}
              className={tileClass(selected, 'h-28')}
            >
              <div
                className="absolute inset-0 bg-cover bg-center"
                style={{
                  backgroundColor: preset.baseColor,
                  backgroundImage: preset.backgroundImage
                }}
              />
              {isLive && (
                <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
                  {preset.animatedOrbs!.map((orb, idx) => (
                    <div
                      key={idx}
                      className="wallpaper-orb absolute rounded-full"
                      style={{
                        width: '120%',
                        height: '120%',
                        top: orb.top,
                        left: orb.left,
                        opacity: Math.min(0.65, orb.opacity + 0.12),
                        background: orb.midColor
                          ? `radial-gradient(circle, ${orb.color} 0%, ${orb.midColor} 42%, transparent 72%)`
                          : `radial-gradient(circle, ${orb.color} 0%, transparent 70%)`,
                        animation: `wallpaper-${orb.animation} ${Math.max(10, orb.durationSec * 0.6)}s ease-in-out infinite`
                      }}
                    />
                  ))}
                </div>
              )}

              <div className="absolute top-2 left-2 flex items-center gap-1" aria-hidden>
                {isLive && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                    <Icon icon="lucide:sparkles" className="h-2.5 w-2.5 text-emerald-300" />
                    Live
                  </span>
                )}
                {preset.tone === 'light' && !isLive && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/75 px-2 py-0.5 text-[10px] font-semibold text-slate-800 backdrop-blur-sm">
                    <Icon icon="lucide:sun" className="h-2.5 w-2.5 text-amber-500" />
                    Light
                  </span>
                )}
              </div>

              <div
                className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-2.5 pt-6 pb-2"
                aria-hidden
              >
                <div className="truncate text-xs font-semibold text-white">{preset.name}</div>
                <div className="truncate text-[10px] text-white/75">{preset.description}</div>
              </div>
              {selected && <SelectedCheck />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function GradientStudio({
  gradient,
  onChange
}: {
  gradient: WallpaperGradientConfig
  onChange: (next: WallpaperGradientConfig) => void
}): React.JSX.Element {
  const [angleDraft, setAngleDraft] = useState(gradient.angle)
  useEffect(() => setAngleDraft(gradient.angle), [gradient.angle])

  const handleColorChange = (index: number, value: string): void => {
    const nextColors = [...gradient.colors]
    nextColors[index] = value
    onChange({ ...gradient, colors: nextColors })
  }

  const handleAddStop = (): void => {
    if (gradient.colors.length >= 4) return
    const nextColor = DEFAULT_EXTRA_STOPS[gradient.colors.length] ?? '#6366f1'
    onChange({ ...gradient, colors: [...gradient.colors, nextColor] })
  }

  const handleRemoveStop = (index: number): void => {
    if (gradient.colors.length <= 2) return
    const nextColors = gradient.colors.filter((_, idx) => idx !== index)
    onChange({ ...gradient, colors: nextColors })
  }

  const handleReverse = (): void => {
    onChange({ ...gradient, colors: [...gradient.colors].reverse() })
  }

  return (
    <div className="settings-card flex flex-col gap-5 p-4" data-testid="wallpaper-gradient-studio">
      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          Curated Palettes
        </span>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {GRADIENT_PALETTE_PRESETS.map((palette) => {
            const visual = buildGradientBackground({
              colors: [...palette.colors],
              style: palette.style,
              angle: palette.angle,
              animated: false
            })
            const matches =
              gradient.style === palette.style &&
              gradient.colors.length === palette.colors.length &&
              gradient.colors.every((c, idx) => c.toLowerCase() === palette.colors[idx].toLowerCase())
            return (
              <button
                key={palette.id}
                type="button"
                aria-label={palette.name}
                aria-pressed={matches}
                onClick={() =>
                  onChange({
                    ...gradient,
                    colors: [...palette.colors],
                    style: palette.style,
                    angle: palette.angle
                  })
                }
                className={tileClass(matches, 'h-16')}
              >
                <div
                  className="absolute inset-0"
                  style={{
                    backgroundColor: visual.baseColor,
                    backgroundImage: visual.backgroundImage
                  }}
                />
                <div
                  className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-2 py-1"
                  aria-hidden
                >
                  <div className="truncate text-[10px] font-semibold text-white">
                    {palette.name}
                  </div>
                </div>
                {matches && <SelectedCheck />}
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          Gradient Style
        </span>
        <SegmentedControl
          options={GRADIENT_STYLE_OPTIONS}
          value={gradient.style}
          onChange={(style) => onChange({ ...gradient, style })}
          ariaLabel="Gradient style"
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Color Stops ({gradient.colors.length}/4)
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              icon="lucide:arrow-left-right"
              onClick={handleReverse}
              className="min-h-9! px-2.5! text-xs!"
            >
              Reverse
            </Button>
            <Button
              icon="lucide:plus"
              onClick={handleAddStop}
              disabled={gradient.colors.length >= 4}
              className="min-h-9! px-2.5! text-xs!"
            >
              Add Stop
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {gradient.colors.map((color, idx) => (
            <div
              key={idx}
              className="flex min-h-12 items-center gap-2 rounded-xl border px-2 py-1.5"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)'
              }}
            >
              <input
                type="color"
                aria-label={`Color stop ${idx + 1}`}
                value={color}
                onChange={(e) => handleColorChange(idx, e.target.value)}
                className="h-8 w-8 shrink-0 cursor-pointer overflow-hidden rounded-lg border-0 bg-transparent p-0"
              />
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] uppercase">
                {color}
              </span>
              {gradient.colors.length > 2 && (
                <button
                  type="button"
                  aria-label={`Remove color stop ${idx + 1}`}
                  onClick={() => handleRemoveStop(idx)}
                  className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
                >
                  <Icon icon="lucide:minus" className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {gradient.style !== 'radial' && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs font-medium">
            <label htmlFor="wallpaper-gradient-angle" style={{ color: 'var(--text-secondary)' }}>
              Angle
            </label>
            <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {angleDraft}°
            </span>
          </div>
          <RangeSlider
            id="wallpaper-gradient-angle"
            min={0}
            max={360}
            value={gradient.angle}
            ariaValueText={`${angleDraft} degrees`}
            onPreview={setAngleDraft}
            onCommit={(angle) => {
              setAngleDraft(angle)
              onChange({ ...gradient, angle })
            }}
          />
        </div>
      )}

      <SettingSwitchRow
        id="wallpaper-gradient-animated"
        label="Gentle Ambient Motion"
        description="Slowly drift soft light orbs across your gradient using GPU-composited motion."
        checked={gradient.animated}
        onCheckedChange={(animated) => onChange({ ...gradient, animated })}
      />
    </div>
  )
}

function LocalPicker({
  library,
  selectedId,
  uploading,
  onUpload,
  onSelect
}: {
  library: LocalWallpaperView[]
  selectedId: string | null
  uploading: boolean
  onUpload: () => void
  onSelect: (id: string) => void
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
          PNG, JPEG, WebP, GIF or AVIF · max 20 MB
        </span>
        <Button variant="primary" icon="lucide:upload" loading={uploading} onClick={onUpload}>
          {uploading ? 'Uploading…' : 'Upload Image'}
        </Button>
      </div>

      {library.length === 0 ? (
        <div
          className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-center text-xs"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          <Icon icon="lucide:image-plus" className="h-6 w-6" />
          No images yet. Tap Upload Image to add one.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="wallpaper-local-grid">
          {library.map((item) => {
            const selected = selectedId === item.id
            return (
              <button
                key={item.id}
                type="button"
                aria-label={`Select ${item.name}`}
                aria-pressed={selected}
                onClick={() => onSelect(item.id)}
                className={tileClass(selected)}
              >
                <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url("${item.url}")` }} />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-2.5 py-1.5">
                  <div className="truncate text-[11px] font-medium text-white">{item.name}</div>
                </div>
                {selected && <SelectedCheck />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function OnlineSourcePanel({
  slot,
  target,
  customUrlDraft,
  urlError,
  onDraftChange,
  onSelectProvider,
  onApplyCustomUrl,
  onUpdateNow,
  updateSlot,
  beginAction
}: {
  slot: Slot
  target: WallpaperTarget
  customUrlDraft: string
  urlError: string | null
  onDraftChange: (value: string) => void
  onSelectProvider: (provider: OnlineWallpaperProvider) => void
  onApplyCustomUrl: () => void
  onUpdateNow: () => void
  updateSlot: UpdateSlot
  beginAction: () => void
}): React.JSX.Element {
  const urlId = 'wallpaper-custom-url'
  const intervalId = 'wallpaper-refresh-interval'
  return (
    <div className="settings-card flex flex-col gap-4 p-4">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label="Online provider">
        {ONLINE_PROVIDER_OPTIONS.map((prov) => {
          const selected = slot.onlineProvider === prov.value
          return (
            <button
              key={prov.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelectProvider(prov.value)}
              className={cn(
                'flex min-h-14 cursor-pointer items-center gap-2.5 rounded-xl border p-3 text-left transition-colors',
                selected
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)]'
              )}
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

      {slot.onlineProvider === 'custom-url' && (
        <Field
          id={urlId}
          label="Image URL or JSON Feed URL"
          error={urlError}
          hint="Direct link to an image, or a JSON feed that returns one."
        >
          <div className="flex gap-2">
            <input
              {...fieldA11y(urlId, { error: urlError, hint: true })}
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={customUrlDraft}
              onChange={(e) => onDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onApplyCustomUrl()
              }}
              placeholder="https://example.com/wallpaper.jpg"
              className="settings-field min-w-0 flex-1"
            />
            <Button variant="primary" loading={slot.refreshing} onClick={onApplyCustomUrl} className="shrink-0">
              Apply &amp; Fetch
            </Button>
          </div>
        </Field>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <Field id={intervalId} label="Auto-update interval" className="min-w-48 flex-1 sm:flex-none">
          <select
            id={intervalId}
            value={slot.refreshInterval}
            onChange={(e) => {
              beginAction()
              void updateSlot({ target, refreshInterval: e.target.value as WallpaperRefreshInterval })
            }}
            className="settings-field"
          >
            {REFRESH_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </Field>
        <Button icon="lucide:refresh-cw" loading={slot.refreshing} onClick={onUpdateNow}>
          {slot.refreshing ? 'Updating…' : 'Update Now'}
        </Button>
      </div>

      <div className="flex flex-col gap-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
        <div>{formatLastUpdated(slot.lastUpdatedAt)}</div>
        {slot.attribution && (
          <div className="truncate" title={slot.attribution}>
            Source: {slot.attribution}
          </div>
        )}
      </div>
      {slot.lastError && <StatusBanner status={{ type: 'error', message: slot.lastError }} />}
    </div>
  )
}

function AppearanceSection({
  slot,
  target,
  showFit,
  updateSlot
}: {
  slot: Slot
  target: WallpaperTarget
  showFit: boolean
  updateSlot: UpdateSlot
}): React.JSX.Element {
  // Local mirrors so the value labels follow the thumb while commits are throttled.
  const [dim, setDim] = useState(slot.overlayOpacity)
  const [blur, setBlur] = useState(slot.blurPx)
  useEffect(() => setDim(slot.overlayOpacity), [slot.overlayOpacity])
  useEffect(() => setBlur(slot.blurPx), [slot.blurPx])

  return (
    <SettingsSection title="Appearance">
      <div className="settings-card flex flex-col gap-5 p-4">
        {showFit && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Fit Mode
            </span>
            <SegmentedControl
              options={FIT_OPTIONS}
              value={slot.fit}
              onChange={(fit) => void updateSlot({ target, fit })}
              ariaLabel="Fit mode"
            />
          </div>
        )}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs font-medium">
              <label htmlFor="wallpaper-overlay-opacity" style={{ color: 'var(--text-secondary)' }}>
                Overlay Dim
              </label>
              <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {dim}%
              </span>
            </div>
            <RangeSlider
              id="wallpaper-overlay-opacity"
              min={0}
              max={85}
              value={slot.overlayOpacity}
              ariaValueText={`${dim}%`}
              onPreview={setDim}
              onCommit={(value) => {
                setDim(value)
                void updateSlot({ target, overlayOpacity: value })
              }}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs font-medium">
              <label htmlFor="wallpaper-blur-px" style={{ color: 'var(--text-secondary)' }}>
                Background Blur
              </label>
              <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {blur}px
              </span>
            </div>
            <RangeSlider
              id="wallpaper-blur-px"
              min={0}
              max={24}
              value={slot.blurPx}
              ariaValueText={`${blur} pixels`}
              onPreview={setBlur}
              onCommit={(value) => {
                setBlur(value)
                void updateSlot({ target, blurPx: value })
              }}
            />
          </div>
        </div>
        <SettingSwitchRow
          id="wallpaper-vignette"
          label="Subtle Vignette"
          description="Softly frame the screen edges for deeper contrast and card readability."
          checked={slot.vignette}
          onCheckedChange={(vignette) => void updateSlot({ target, vignette })}
        />
      </div>
    </SettingsSection>
  )
}

function LibraryManager({
  library,
  inUseIds,
  deletingId,
  onDelete
}: {
  library: LocalWallpaperView[]
  inUseIds: Array<string | null>
  deletingId: string | null
  onDelete: (item: LocalWallpaperView) => void
}): React.JSX.Element {
  return (
    <SettingsSection title="Image Library" description="Uploaded images are shared by both screens.">
      <ul className="flex flex-col gap-2" data-testid="wallpaper-library-list">
        {library.map((item) => {
          const inUse = inUseIds.includes(item.id)
          return (
            <li key={item.id} className="settings-card flex min-h-16 items-center gap-3 px-3 py-2">
              <span
                className="h-11 w-16 shrink-0 rounded-lg border bg-cover bg-center"
                style={{ backgroundImage: `url("${item.url}")`, borderColor: 'var(--border-subtle)' }}
                aria-hidden
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{item.name}</span>
                {inUse && (
                  <span className="block text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    In use
                  </span>
                )}
              </span>
              <Button
                variant="danger"
                icon="lucide:trash-2"
                aria-label={`Delete ${item.name}`}
                loading={deletingId === item.id}
                disabled={deletingId !== null && deletingId !== item.id}
                onClick={() => onDelete(item)}
              >
                Delete
              </Button>
            </li>
          )
        })}
      </ul>
    </SettingsSection>
  )
}
