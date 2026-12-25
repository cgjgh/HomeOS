import { useState } from 'react'
import type { RemotePublicDeviceInfo } from '@shared/remoteSchemas'

export function PairView({
  deviceInfo,
  initialCode,
  busy,
  error,
  onPair
}: {
  deviceInfo: RemotePublicDeviceInfo | null
  initialCode: string
  busy: boolean
  error: string | null
  onPair: (code: string, deviceName: string) => void
}): React.JSX.Element {
  const [code, setCode] = useState(initialCode)
  const [deviceName, setDeviceName] = useState(() => {
    if (typeof navigator === 'undefined') return 'Phone'
    if (/iPhone/i.test(navigator.userAgent)) return 'iPhone'
    if (/iPad/i.test(navigator.userAgent)) return 'iPad'
    if (/Android/i.test(navigator.userAgent)) return 'Android Phone'
    return 'Browser'
  })

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-5">
      <div className="c-card flex w-full max-w-md flex-col gap-5 p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <img src="./icon.svg" alt="" className="h-11 w-11 rounded-xl" />
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight">HomeOS Companion</h1>
            <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
              {deviceInfo ? `${deviceInfo.hostname} · v${deviceInfo.version}` : 'Pair with your kiosk'}
            </p>
          </div>
        </div>

        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Open <strong>Settings → Remote Access</strong> on your kiosk screen and generate a pairing QR code or 6-character code.
        </p>

        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            onPair(code.trim().toUpperCase(), deviceName.trim() || 'Phone')
          }}
        >
          <label className="flex flex-col gap-1 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Pairing Code
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ABC123"
              aria-label="Pairing code"
              autoComplete="off"
              autoCapitalize="characters"
              className="c-input font-mono text-lg tracking-[0.2em]"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Device Name
            <input
              type="text"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="My Phone"
              aria-label="Device name"
              className="c-input"
            />
          </label>

          {error && (
            <div
              role="alert"
              data-testid="companion-pair-error"
              className="rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs text-red-200"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || code.trim().length < 4}
            className="c-btn c-btn-primary mt-1 w-full"
          >
            {busy ? 'Pairing…' : 'Pair Device'}
          </button>
        </form>

        <div className="border-t pt-3 text-xs" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
          <a href="/api/v1/ca.crt" className="underline hover:text-white">
            Download device CA certificate
          </a>{' '}
          to trust this kiosk&apos;s HTTPS certificate on your phone for home-screen install.
        </div>
      </div>
    </div>
  )
}
