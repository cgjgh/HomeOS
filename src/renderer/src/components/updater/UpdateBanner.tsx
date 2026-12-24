import { Icon } from '@iconify/react'
import { useAppStore } from '@/stores/useAppStore'
import { useUpdaterStore } from '@/stores/useUpdaterStore'

export function UpdateBanner(): React.JSX.Element | null {
  const requestProtectedAction = useAppStore((s) => s.requestProtectedAction)
  const status = useUpdaterStore((s) => s.status)
  const availableVersion = useUpdaterStore((s) => s.availableVersion)
  const canAutoInstall = useUpdaterStore((s) => s.canAutoInstall)
  const downloadPercent = useUpdaterStore((s) => s.downloadPercent)
  const dismissed = useUpdaterStore((s) => s.dismissed)
  const downloadUpdate = useUpdaterStore((s) => s.downloadUpdate)
  const installUpdate = useUpdaterStore((s) => s.installUpdate)
  const dismiss = useUpdaterStore((s) => s.dismiss)

  if (dismissed) return null
  if (status !== 'available' && status !== 'downloading' && status !== 'downloaded') {
    return null
  }

  return (
    <div
      data-testid="update-banner"
      role="status"
      className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-blue-500/40 bg-blue-500/15 px-4 py-2 text-xs text-blue-100"
    >
      <div className="flex items-center gap-2">
        <Icon
          icon={
            status === 'downloading'
              ? 'lucide:loader-circle'
              : status === 'downloaded'
                ? 'lucide:check-circle-2'
                : 'lucide:download'
          }
          className={status === 'downloading' ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
        />
        <span>
          {status === 'available' &&
            (canAutoInstall
              ? `HomeOS ${availableVersion ?? ''} is available to download.`
              : `HomeOS ${availableVersion ?? ''} is available on GitHub Releases (.deb manual install).`)}
          {status === 'downloading' &&
            `Downloading update${availableVersion ? ` ${availableVersion}` : ''} (${downloadPercent ?? 0}%)...`}
          {status === 'downloaded' &&
            `Update ${availableVersion ?? ''} is ready to install.`}
        </span>
      </div>

      <div className="flex items-center gap-2">
        {status === 'available' && canAutoInstall && (
          <button
            type="button"
            onClick={() =>
              requestProtectedAction('download an application update', () => downloadUpdate())
            }
            className="h-8 cursor-pointer rounded-lg bg-blue-500 px-3 text-xs font-semibold text-white hover:bg-blue-400"
          >
            Download
          </button>
        )}
        {status === 'downloaded' && canAutoInstall && (
          <button
            type="button"
            onClick={() =>
              requestProtectedAction('restart and install the update', () => installUpdate())
            }
            className="h-8 cursor-pointer rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            Restart & Install
          </button>
        )}
        {status !== 'downloading' && (
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss update banner"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded hover:bg-blue-500/20"
          >
            <Icon icon="lucide:x" className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  )
}
