import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Switch from '@radix-ui/react-switch'
import { Icon } from '@iconify/react'
import {
  isValidDnsList,
  isValidIpv4,
  isValidSubnetMask
} from '@shared/systemSchemas'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/stores/useAppStore'
import { useKeyboardStore } from '@/stores/useKeyboardStore'
import { useSystemStore } from '@/stores/useSystemStore'
import { VirtualKeyboard } from '@/components/keyboard/VirtualKeyboard'

export function NetworkSettingsDialog(): React.JSX.Element {
  const activeDialog = useAppStore((s) => s.activeDialog)
  const closeDialog = useAppStore((s) => s.closeDialog)
  const kbVisible = useKeyboardStore((s) => s.visible)

  const interfaces = useSystemStore((s) => s.interfaces)
  const wifiNetworks = useSystemStore((s) => s.wifiNetworks)
  const loadingInterfaces = useSystemStore((s) => s.loadingInterfaces)
  const scanningWifi = useSystemStore((s) => s.scanningWifi)
  const busy = useSystemStore((s) => s.busy)
  const loadInterfaces = useSystemStore((s) => s.loadInterfaces)
  const scanWifi = useSystemStore((s) => s.scanWifi)
  const connectWifi = useSystemStore((s) => s.connectWifi)
  const disconnectWifi = useSystemStore((s) => s.disconnectWifi)
  const applyIpConfig = useSystemStore((s) => s.applyIpConfig)

  const open = activeDialog === 'network-settings'

  const [selectedName, setSelectedName] = useState<string | null>(null)
  const [ssid, setSsid] = useState('')
  const [wifiPassword, setWifiPassword] = useState('')
  const [showWifiPassword, setShowWifiPassword] = useState(false)
  const [isHidden, setIsHidden] = useState(false)
  const autoScannedRef = useRef(false)

  const [ipMode, setIpMode] = useState<'dhcp' | 'static'>('dhcp')
  const [ipAddress, setIpAddress] = useState('')
  const [subnetMask, setSubnetMask] = useState('255.255.255.0')
  const [gateway, setGateway] = useState('')
  const [dns, setDns] = useState('')
  const [status, setStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  useEffect(() => {
    if (!open) {
      autoScannedRef.current = false
      setShowWifiPassword(false)
      return
    }
    setStatus(null)
    void loadInterfaces()
  }, [open, loadInterfaces])

  const selectedInterface =
    interfaces.find((i) => i.name === selectedName) ?? interfaces[0] ?? null

  useEffect(() => {
    if (!open || autoScannedRef.current) return
    const wifiIface = interfaces.find((i) => i.type === 'wifi')
    if (wifiIface) {
      autoScannedRef.current = true
      void scanWifi(wifiIface.name)
    }
  }, [open, interfaces, scanWifi])

  useEffect(() => {
    if (!selectedInterface) return
    setSelectedName(selectedInterface.name)
    setIpMode(selectedInterface.ipConfig.mode)
    setIpAddress(selectedInterface.ipConfig.ipAddress)
    setSubnetMask(selectedInterface.ipConfig.subnetMask || '255.255.255.0')
    setGateway(selectedInterface.ipConfig.gateway)
    setDns(selectedInterface.ipConfig.dns)
  }, [selectedInterface?.name]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleConnectWifi = async (): Promise<void> => {
    if (!selectedInterface) return
    if (!ssid.trim()) {
      setStatus({ type: 'error', message: 'Enter or select a Wi-Fi SSID first.' })
      return
    }
    setStatus(null)
    const res = await connectWifi({
      iface: selectedInterface.name,
      ssid: ssid.trim(),
      password: wifiPassword || undefined,
      isHidden
    })
    if (res.ok) {
      setWifiPassword('')
      setStatus({ type: 'success', message: `Connected to "${ssid.trim()}".` })
    } else {
      setStatus({ type: 'error', message: res.error ?? 'Failed to connect to Wi-Fi.' })
    }
  }

  const handleDisconnectWifi = async (): Promise<void> => {
    if (!selectedInterface) return
    setStatus(null)
    const res = await disconnectWifi(selectedInterface.name)
    if (res.ok) {
      setStatus({ type: 'success', message: `Disconnected ${selectedInterface.name}.` })
    } else {
      setStatus({ type: 'error', message: res.error ?? 'Failed to disconnect Wi-Fi.' })
    }
  }

  const handleApplyIp = async (): Promise<void> => {
    if (!selectedInterface) return
    setStatus(null)

    if (ipMode === 'dhcp') {
      const res = await applyIpConfig({ mode: 'dhcp', iface: selectedInterface.name })
      setStatus(
        res.ok
          ? { type: 'success', message: `Applied DHCP settings to ${selectedInterface.name}.` }
          : { type: 'error', message: res.error ?? 'Failed to apply DHCP.' }
      )
      return
    }

    if (!isValidIpv4(ipAddress)) {
      setStatus({ type: 'error', message: 'Enter a valid IPv4 address.' })
      return
    }
    if (!isValidSubnetMask(subnetMask)) {
      setStatus({ type: 'error', message: 'Enter a valid contiguous IPv4 subnet mask.' })
      return
    }
    if (gateway.trim() && !isValidIpv4(gateway)) {
      setStatus({ type: 'error', message: 'Enter a valid IPv4 gateway address.' })
      return
    }
    if (!isValidDnsList(dns)) {
      setStatus({ type: 'error', message: 'DNS must be comma-separated IPv4 addresses.' })
      return
    }

    const res = await applyIpConfig({
      mode: 'static',
      iface: selectedInterface.name,
      ipAddress: ipAddress.trim(),
      subnetMask: subnetMask.trim(),
      gateway: gateway.trim(),
      dns: dns.trim()
    })
    setStatus(
      res.ok
        ? { type: 'success', message: `Applied static IP settings to ${selectedInterface.name}.` }
        : { type: 'error', message: res.error ?? 'Failed to apply static IP.' }
    )
  }

  return (
    <Dialog.Root open={open} onOpenChange={(nextOpen) => !nextOpen && closeDialog()}>
      <Dialog.Portal>
        <Dialog.Overlay className="app-no-drag fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
        <Dialog.Content
          data-testid="network-settings-dialog"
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
              : 'top-1/2 max-h-[88vh] -translate-y-1/2'
          )}
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)'
          }}
        >
          <div
            className="flex shrink-0 items-center justify-between border-b px-6 py-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2.5">
              <Icon icon="lucide:network" className="h-5 w-5" style={{ color: 'var(--accent)' }} />
              <Dialog.Title className="text-lg font-semibold">Network Settings</Dialog.Title>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Refresh interfaces"
                onClick={() => void loadInterfaces()}
                className="touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
              >
                <Icon
                  icon="lucide:refresh-cw"
                  className={loadingInterfaces ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
                />
              </button>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close network settings"
                  className="touch-target flex cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
                >
                  <Icon icon="lucide:x" className="h-5 w-5" />
                </button>
              </Dialog.Close>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-6">
            {status && (
              <div
                role="alert"
                data-testid="network-status"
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

            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                Interfaces
              </h3>
              {interfaces.length === 0 ? (
                <div
                  className="rounded-xl border border-dashed p-4 text-center text-xs"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                >
                  {loadingInterfaces ? 'Loading interfaces...' : 'No active external network interfaces detected.'}
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {interfaces.map((iface) => {
                    const active = selectedInterface?.name === iface.name
                    return (
                      <button
                        key={iface.name}
                        type="button"
                        onClick={() => setSelectedName(iface.name)}
                        className={cn(
                          'flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-left transition-colors',
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'hover:bg-[var(--bg-hover)]'
                        )}
                        style={!active ? { borderColor: 'var(--border-subtle)' } : undefined}
                      >
                        <Icon
                          icon={iface.type === 'wifi' ? 'lucide:wifi' : 'lucide:cable'}
                          className="h-5 w-5 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold">{iface.name}</div>
                          <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {iface.status} · {iface.ipConfig.ipAddress || 'No IP'}
                            {iface.connectedSsid ? ` · ${iface.connectedSsid}` : ''}
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </section>

            {selectedInterface?.type === 'wifi' && (
              <section
                className="flex flex-col gap-3 rounded-xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                    Wi-Fi ({selectedInterface.name})
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={scanningWifi}
                      onClick={() => void scanWifi(selectedInterface.name)}
                      className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:bg-[var(--bg-hover)] disabled:opacity-50"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <Icon
                        icon={scanningWifi ? 'lucide:loader-circle' : 'lucide:radar'}
                        className={scanningWifi ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'}
                      />
                      Scan Wi-Fi
                    </button>
                    {selectedInterface.connectedSsid && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDisconnectWifi()}
                        className="flex h-9 cursor-pointer items-center rounded-lg border border-red-500/40 bg-red-500/10 px-3 text-xs font-medium text-red-400 hover:bg-red-500/20 disabled:opacity-50"
                      >
                        Disconnect
                      </button>
                    )}
                  </div>
                </div>

                {wifiNetworks.length > 0 && (
                  <div className="flex max-h-36 flex-col gap-1 overflow-y-auto" data-testid="wifi-networks-list">
                    {wifiNetworks.map((net) => (
                      <button
                        key={`${net.ssid}-${net.bssid}`}
                        type="button"
                        onClick={() => setSsid(net.ssid)}
                        className={cn(
                          'flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs hover:bg-[var(--bg-hover)]',
                          ssid === net.ssid && 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        )}
                        style={ssid !== net.ssid ? { borderColor: 'var(--border-subtle)' } : undefined}
                      >
                        <span className="truncate font-medium">{net.ssid}</span>
                        <span style={{ color: 'var(--text-muted)' }}>
                          {net.signalPercent}% · {net.security}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs font-medium">
                    SSID
                    <input
                      type="text"
                      value={ssid}
                      onChange={(e) => setSsid(e.target.value)}
                      placeholder="Network name"
                      className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)'
                      }}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium">
                    Wi-Fi Password
                    <div className="flex items-center gap-1.5">
                      <input
                        type={showWifiPassword ? 'text' : 'password'}
                        value={wifiPassword}
                        onChange={(e) => setWifiPassword(e.target.value)}
                        placeholder="Optional for open networks"
                        className="h-10 min-w-0 flex-1 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)'
                        }}
                      />
                      <button
                        type="button"
                        aria-label={showWifiPassword ? 'Hide Wi-Fi password' : 'Show Wi-Fi password'}
                        onClick={() => setShowWifiPassword((prev) => !prev)}
                        className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <Icon icon={showWifiPassword ? 'lucide:eye-off' : 'lucide:eye'} className="h-4 w-4" />
                      </button>
                    </div>
                  </label>
                </div>

                <div className="flex items-center justify-between">
                  <label htmlFor="wifi-hidden" className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                    <Switch.Root
                      id="wifi-hidden"
                      checked={isHidden}
                      onCheckedChange={setIsHidden}
                      className="relative h-6 w-10 cursor-pointer rounded-full border border-transparent transition-colors data-[state=checked]:bg-[var(--accent)] data-[state=unchecked]:bg-zinc-600"
                    >
                      <Switch.Thumb className="block h-4.5 w-4.5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
                    </Switch.Root>
                    Hidden network
                  </label>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConnectWifi()}
                    className="touch-target cursor-pointer rounded-xl px-4 text-xs font-semibold text-white disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    Connect Wi-Fi
                  </button>
                </div>
              </section>
            )}

            {selectedInterface && (
              <section
                className="flex flex-col gap-3 rounded-xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)'
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                      IPv4 Configuration ({selectedInterface.name})
                    </h3>
                    {selectedInterface.mac && (
                      <div className="mt-0.5 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        MAC: {selectedInterface.mac}
                      </div>
                    )}
                  </div>
                  <div className="flex rounded-lg border p-0.5" style={{ borderColor: 'var(--border-subtle)' }}>
                    {(['dhcp', 'static'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={ipMode === mode}
                        onClick={() => setIpMode(mode)}
                        className={cn(
                          'h-8 cursor-pointer rounded-md px-3 text-xs font-medium uppercase',
                          ipMode === mode ? 'bg-[var(--accent)] text-white' : 'hover:bg-[var(--bg-hover)]'
                        )}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                {ipMode === 'static' && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      IP Address
                      <input
                        type="text"
                        value={ipAddress}
                        onChange={(e) => setIpAddress(e.target.value)}
                        placeholder="10.0.10.50"
                        className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)'
                        }}
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      Subnet Mask
                      <input
                        type="text"
                        value={subnetMask}
                        onChange={(e) => setSubnetMask(e.target.value)}
                        placeholder="255.255.255.0"
                        className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)'
                        }}
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      Gateway
                      <input
                        type="text"
                        value={gateway}
                        onChange={(e) => setGateway(e.target.value)}
                        placeholder="10.0.10.1"
                        className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)'
                        }}
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      DNS Servers
                      <input
                        type="text"
                        value={dns}
                        onChange={(e) => setDns(e.target.value)}
                        placeholder="1.1.1.1, 8.8.8.8"
                        className="h-10 rounded-lg border px-3 text-sm outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)'
                        }}
                      />
                    </label>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApplyIp()}
                    className="touch-target cursor-pointer rounded-xl px-4 text-xs font-semibold text-white disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    Apply IP Settings
                  </button>
                </div>
              </section>
            )}
          </div>
        </Dialog.Content>
        <VirtualKeyboard floating />
      </Dialog.Portal>
    </Dialog.Root>
  )
}
