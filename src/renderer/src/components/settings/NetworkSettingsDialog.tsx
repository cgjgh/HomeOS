import { useEffect, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import {
  isValidDnsList,
  isValidIpv4,
  isValidSubnetMask,
  type IpConfig,
  type NetworkInterfaceInfo,
  type WifiNetworkInfo
} from '@shared/systemSchemas'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/stores/useAppStore'
import { useSystemStore } from '@/stores/useSystemStore'
import {
  Button,
  Field,
  RowBadge,
  SegmentedControl,
  SettingSwitchRow,
  SettingsDialogShell,
  SettingsSection,
  StatusBanner,
  UnsavedChip,
  fieldA11y,
  useConfirm,
  useDiscardChangesGuard,
  type StatusMessage
} from './SettingsUI'

/*
 * Layout: Status (interface summaries) → Wi-Fi (scan, networks, connect) → IP configuration.
 * Wi-Fi actions apply immediately (disruptive ones ask first). The IP form is a draft:
 * it tracks dirty state, can be reverted, and closing / switching interface asks before
 * discarding edits.
 */

type IpMode = IpConfig['mode']

interface IpForm {
  mode: IpMode
  ipAddress: string
  subnetMask: string
  gateway: string
  dns: string
}

type IpField = Exclude<keyof IpForm, 'mode'>
type IpErrors = Partial<Record<IpField, string>>

const IP_FIELDS: Array<{ key: IpField; label: string; placeholder: string; inputMode: 'decimal' | 'text' }> = [
  { key: 'ipAddress', label: 'IP Address', placeholder: '10.0.10.50', inputMode: 'decimal' },
  { key: 'subnetMask', label: 'Subnet Mask', placeholder: '255.255.255.0', inputMode: 'decimal' },
  { key: 'gateway', label: 'Gateway', placeholder: '10.0.10.1', inputMode: 'decimal' },
  { key: 'dns', label: 'DNS Servers', placeholder: '1.1.1.1, 8.8.8.8', inputMode: 'text' }
]

const MODE_OPTIONS: Array<{ value: IpMode; label: string }> = [
  { value: 'dhcp', label: 'DHCP' },
  { value: 'static', label: 'Static' }
]

const ipFieldId = (key: IpField): string => `network-ip-${key}`

function formFromConfig(config: IpConfig): IpForm {
  return {
    mode: config.mode,
    ipAddress: config.ipAddress,
    subnetMask: config.subnetMask || '255.255.255.0',
    gateway: config.gateway,
    dns: config.dns
  }
}

function isFormDirty(form: IpForm, base: IpForm): boolean {
  if (form.mode !== base.mode) return true
  if (form.mode === 'dhcp') return false
  return IP_FIELDS.some(({ key }) => form[key].trim() !== base[key].trim())
}

function validateStatic(form: IpForm): IpErrors {
  const errors: IpErrors = {}
  if (!isValidIpv4(form.ipAddress)) errors.ipAddress = 'Enter a valid IPv4 address, e.g. 10.0.10.50.'
  if (!isValidSubnetMask(form.subnetMask)) errors.subnetMask = 'Enter a valid contiguous subnet mask.'
  if (form.gateway.trim() && !isValidIpv4(form.gateway)) errors.gateway = 'Enter a valid IPv4 gateway address.'
  if (!isValidDnsList(form.dns)) errors.dns = 'Use comma-separated IPv4 addresses.'
  return errors
}

function signalIcon(percent: number): string {
  if (percent >= 70) return 'lucide:wifi'
  if (percent >= 45) return 'lucide:wifi-high'
  if (percent >= 20) return 'lucide:wifi-low'
  return 'lucide:wifi-zero'
}

// ---------------------------------------------------------------------------
// Status section
// ---------------------------------------------------------------------------

function InterfaceSummary({ iface }: { iface: NetworkInterfaceInfo }): React.JSX.Element {
  const connected = iface.status === 'connected'
  return (
    <div data-testid={`network-iface-${iface.name}`} className="settings-card flex min-h-16 items-start gap-3 px-4 py-3">
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
      >
        <Icon icon={iface.type === 'wifi' ? 'lucide:wifi' : 'lucide:cable'} className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{iface.name}</span>
          <RowBadge tone={connected ? 'accent' : 'muted'}>{iface.status}</RowBadge>
          {iface.isDefault && <RowBadge>Default route</RowBadge>}
        </div>
        <div className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
          {iface.connectedSsid ? `${iface.connectedSsid} · ` : ''}
          {iface.ipConfig.ipAddress || 'No IP address'} · {iface.ipConfig.mode.toUpperCase()}
        </div>
        {iface.mac && (
          <div className="mt-0.5 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
            MAC: {iface.mac}
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Wi-Fi network list
// ---------------------------------------------------------------------------

function WifiNetworkRow({
  net,
  selected,
  connected,
  onSelect
}: {
  net: WifiNetworkInfo
  selected: boolean
  connected: boolean
  onSelect: () => void
}): React.JSX.Element {
  const secured = Boolean(net.security) && !/^(open|none|--)?$/i.test(net.security)
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'settings-card settings-row-button flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left',
        selected && 'border-[var(--accent)] bg-[var(--accent-soft)]'
      )}
    >
      <Icon icon={signalIcon(net.signalPercent)} className="h-5 w-5 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-medium">{net.ssid}</span>
          {connected && <RowBadge tone="accent">Connected</RowBadge>}
        </span>
        <span className="block text-xs" style={{ color: 'var(--text-muted)' }}>
          {net.signalPercent}% · {net.security || 'Open'}
        </span>
      </span>
      {secured && <Icon icon="lucide:lock" className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden />}
    </button>
  )
}

// ---------------------------------------------------------------------------
// Dialog
// ---------------------------------------------------------------------------

export function NetworkSettingsDialog(): React.JSX.Element {
  const open = useAppStore((s) => s.activeDialog === 'network-settings')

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

  const { confirm, confirmDialog } = useConfirm()

  // Interface selection (drives the IP form; the Wi-Fi section follows it when it is a Wi-Fi interface).
  const [ipIfaceName, setIpIfaceName] = useState<string | null>(null)
  const ipIface = interfaces.find((i) => i.name === ipIfaceName) ?? interfaces[0] ?? null
  const wifiIface = ipIface?.type === 'wifi' ? ipIface : (interfaces.find((i) => i.type === 'wifi') ?? null)

  // Status feedback, shown next to the action that produced it.
  const [loadStatus, setLoadStatus] = useState<StatusMessage>(null)
  const [wifiStatus, setWifiStatus] = useState<StatusMessage>(null)
  const [ipStatus, setIpStatus] = useState<StatusMessage>(null)

  // Wi-Fi connect form.
  const [ssid, setSsid] = useState('')
  const [selectedSecurity, setSelectedSecurity] = useState<string | undefined>(undefined)
  const [ssidError, setSsidError] = useState<string | null>(null)
  const [wifiPassword, setWifiPassword] = useState('')
  const [showWifiPassword, setShowWifiPassword] = useState(false)
  const [isHidden, setIsHidden] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const autoScannedRef = useRef(false)

  // IP configuration draft.
  const [baseline, setBaseline] = useState<IpForm | null>(null)
  const [form, setForm] = useState<IpForm | null>(null)
  const [ipErrors, setIpErrors] = useState<IpErrors>({})
  const [applying, setApplying] = useState(false)
  const ipDirty = Boolean(form && baseline && isFormDirty(form, baseline))

  const guardClose = useDiscardChangesGuard(ipDirty, confirm)

  const reloadInterfaces = async (): Promise<void> => {
    setLoadStatus(null)
    await loadInterfaces()
    const error = useSystemStore.getState().error
    if (error) setLoadStatus({ type: 'error', message: `Couldn't load network interfaces: ${error}` })
  }

  const runScan = async (iface: string): Promise<void> => {
    setWifiStatus(null)
    await scanWifi(iface)
    const error = useSystemStore.getState().error
    if (error) setWifiStatus({ type: 'error', message: `Wi-Fi scan failed: ${error}` })
  }

  // Reset transient state on open; load interfaces.
  useEffect(() => {
    if (!open) {
      autoScannedRef.current = false
      setShowWifiPassword(false)
      setWifiPassword('')
      setSelectedSecurity(undefined)
      setForm(null)
      setBaseline(null)
      return
    }
    setLoadStatus(null)
    setWifiStatus(null)
    setIpStatus(null)
    setSsidError(null)
    setIpErrors({})
    void reloadInterfaces()
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-scan once per open when a Wi-Fi interface is available.
  useEffect(() => {
    if (!open || autoScannedRef.current || !wifiIface) return
    autoScannedRef.current = true
    void runScan(wifiIface.name)
  }, [open, wifiIface?.name]) // eslint-disable-line react-hooks/exhaustive-deps

  // Sync the IP draft with the interface: refresh the baseline whenever the host reports new
  // values, but never overwrite edits the user hasn't applied yet.
  const ipConfigKey = ipIface ? `${ipIface.name}|${JSON.stringify(ipIface.ipConfig)}` : ''
  useEffect(() => {
    if (!open) return
    if (!ipIface) {
      setBaseline(null)
      setForm(null)
      return
    }
    const next = formFromConfig(ipIface.ipConfig)
    setBaseline(next)
    if (!ipDirty) setForm(next)
  }, [open, ipConfigKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const updateField = (key: IpField, value: string): void => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev))
    if (ipErrors[key]) setIpErrors((prev) => ({ ...prev, [key]: undefined }))
    setIpStatus(null)
  }

  const handleSelectIpIface = async (name: string): Promise<void> => {
    if (name === ipIface?.name) return
    const next = interfaces.find((i) => i.name === name)
    if (!next) return
    if (
      ipDirty &&
      !(await confirm({
        title: 'Discard IP changes?',
        message: `Your unapplied IP settings for ${ipIface?.name} will be lost if you switch to ${name}.`,
        confirmLabel: 'Discard Changes',
        cancelLabel: 'Keep Editing',
        tone: 'warning'
      }))
    ) {
      return
    }
    const nextForm = formFromConfig(next.ipConfig)
    setIpIfaceName(name)
    setBaseline(nextForm)
    setForm(nextForm)
    setIpErrors({})
    setIpStatus(null)
  }

  const handleRevert = (): void => {
    if (!baseline) return
    setForm(baseline)
    setIpErrors({})
    setIpStatus(null)
  }

  const handleConnectWifi = async (): Promise<void> => {
    if (!wifiIface) return
    const target = ssid.trim()
    setWifiStatus(null)
    if (!target) {
      setSsidError('Enter or select a Wi-Fi network name.')
      document.getElementById('wifi-ssid')?.focus()
      return
    }
    setSsidError(null)
    if (
      wifiIface.connectedSsid &&
      wifiIface.connectedSsid !== target &&
      !(await confirm({
        title: 'Switch Wi-Fi network?',
        message: `${wifiIface.name} will leave "${wifiIface.connectedSsid}" and join "${target}". If the new network fails, this device may go offline and remote sessions will drop.`,
        confirmLabel: 'Switch Network',
        tone: 'warning'
      }))
    ) {
      return
    }
    setConnecting(true)
    const res = await connectWifi({
      iface: wifiIface.name,
      ssid: target,
      password: wifiPassword || undefined,
      isHidden,
      security: selectedSecurity
    })
    setConnecting(false)
    if (res.ok) {
      setWifiPassword('')
      setWifiStatus({ type: 'success', message: `Connected to "${target}".` })
    } else {
      setWifiStatus({ type: 'error', message: res.error ?? 'Failed to connect to Wi-Fi.' })
    }
  }

  const handleDisconnectWifi = async (): Promise<void> => {
    if (!wifiIface?.connectedSsid) return
    setWifiStatus(null)
    const ok = await confirm({
      title: 'Disconnect from Wi-Fi?',
      message: `${wifiIface.name} will disconnect from "${wifiIface.connectedSsid}". If this is the only network connection, this device goes offline and remote sessions and online services stop until you reconnect.`,
      confirmLabel: 'Disconnect',
      tone: 'warning'
    })
    if (!ok) return
    setDisconnecting(true)
    const res = await disconnectWifi(wifiIface.name)
    setDisconnecting(false)
    setWifiStatus(
      res.ok
        ? { type: 'success', message: `Disconnected ${wifiIface.name}.` }
        : { type: 'error', message: res.error ?? 'Failed to disconnect Wi-Fi.' }
    )
  }

  const handleApplyIp = async (): Promise<void> => {
    if (!ipIface || !form) return
    setIpStatus(null)

    if (form.mode === 'static') {
      const errors = validateStatic(form)
      setIpErrors(errors)
      const firstInvalid = IP_FIELDS.find(({ key }) => errors[key])
      if (firstInvalid) {
        setIpStatus({ type: 'error', message: 'Fix the highlighted fields before applying.' })
        document.getElementById(ipFieldId(firstInvalid.key))?.focus()
        return
      }
    } else {
      setIpErrors({})
    }

    const ok = await confirm({
      title: 'Apply IP settings?',
      message:
        form.mode === 'dhcp'
          ? `${ipIface.name} will request an address from your router. The device's IP address may change and active remote sessions may drop.`
          : `${ipIface.name} will switch to the static address ${form.ipAddress.trim()}. If the address, gateway or DNS is wrong, this device can lose network access and remote sessions will drop.`,
      confirmLabel: 'Apply Settings',
      tone: 'warning'
    })
    if (!ok) return

    const applied: IpForm = {
      mode: form.mode,
      ipAddress: form.ipAddress.trim(),
      subnetMask: form.subnetMask.trim(),
      gateway: form.gateway.trim(),
      dns: form.dns.trim()
    }
    setApplying(true)
    const res = await applyIpConfig(
      applied.mode === 'dhcp'
        ? { mode: 'dhcp', iface: ipIface.name }
        : { iface: ipIface.name, ...applied, mode: 'static' }
    )
    setApplying(false)
    if (res.ok) {
      // Treat the applied values as the new baseline until the host reports back.
      setBaseline(applied)
      setForm(applied)
      setIpStatus({
        type: 'success',
        message: `Applied ${applied.mode === 'dhcp' ? 'DHCP' : 'static IP'} settings to ${ipIface.name}.`
      })
    } else {
      setIpStatus({
        type: 'error',
        message: res.error ?? `Failed to apply ${applied.mode === 'dhcp' ? 'DHCP' : 'static IP'}.`
      })
    }
  }

  const actionBusy = busy || connecting || disconnecting || applying

  return (
    <SettingsDialogShell
      dialogId="network-settings"
      title="Network Settings"
      description="Connection status, Wi-Fi and IP addressing"
      icon="lucide:network"
      closeLabel="Close network settings"
      testId="network-settings-dialog"
      size="lg"
      withKeyboard
      onBeforeClose={guardClose}
      headerExtra={
        <>
          <UnsavedChip show={ipDirty} />
          <Button
            variant="ghost"
            aria-label="Refresh interfaces"
            title="Refresh interfaces"
            icon="lucide:refresh-cw"
            loading={loadingInterfaces}
            onClick={() => void reloadInterfaces()}
          />
        </>
      }
    >
      {/* Status */}
      <SettingsSection title="Status">
        <StatusBanner status={loadStatus} testId="network-load-status" />
        {interfaces.length === 0 ? (
          <div
            className="settings-card border-dashed p-4 text-center text-xs"
            style={{ color: 'var(--text-muted)' }}
          >
            {loadingInterfaces ? 'Loading interfaces…' : 'No active external network interfaces detected.'}
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {interfaces.map((iface) => (
              <InterfaceSummary key={iface.name} iface={iface} />
            ))}
          </div>
        )}
      </SettingsSection>

      {/* Wi-Fi */}
      {wifiIface && (
        <SettingsSection
          title={`Wi-Fi (${wifiIface.name})`}
          action={
            <Button icon="lucide:radar" loading={scanningWifi} onClick={() => void runScan(wifiIface.name)}>
              {scanningWifi ? 'Scanning…' : 'Scan Wi-Fi'}
            </Button>
          }
        >
          {wifiIface.connectedSsid && (
            <div className="settings-card flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <div className="text-sm font-medium">Connected to {wifiIface.connectedSsid}</div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Signal {wifiIface.signalPercent}% · {wifiIface.ipConfig.ipAddress || 'No IP address'}
                </div>
              </div>
              <Button
                variant="danger"
                icon="lucide:wifi-off"
                loading={disconnecting}
                disabled={actionBusy}
                onClick={() => void handleDisconnectWifi()}
              >
                {disconnecting ? 'Disconnecting…' : 'Disconnect'}
              </Button>
            </div>
          )}

          {wifiNetworks.length > 0 && (
            <div
              role="group"
              aria-label="Available networks"
              data-testid="wifi-networks-list"
              className="flex max-h-64 flex-col gap-1.5 overflow-y-auto"
            >
              {wifiNetworks.map((net) => (
                <WifiNetworkRow
                  key={`${net.ssid}-${net.bssid}`}
                  net={net}
                  selected={ssid === net.ssid}
                  connected={wifiIface.connectedSsid === net.ssid}
                  onSelect={() => {
                    setSsid(net.ssid)
                    setSelectedSecurity(net.security || undefined)
                    setSsidError(null)
                    setIsHidden(false)
                  }}
                />
              ))}
            </div>
          )}

          <div className="settings-card flex flex-col gap-3 p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="wifi-ssid" label="SSID" error={ssidError}>
                <input
                  type="text"
                  {...fieldA11y('wifi-ssid', { error: ssidError })}
                  value={ssid}
                  onChange={(e) => {
                    setSsid(e.target.value)
                    setSelectedSecurity(undefined)
                    if (ssidError) setSsidError(null)
                  }}
                  placeholder="Network name"
                  autoComplete="off"
                  className="settings-field"
                />
              </Field>
              <Field id="wifi-password" label="Wi-Fi Password">
                <div className="flex items-center gap-1.5">
                  <input
                    id="wifi-password"
                    type={showWifiPassword ? 'text' : 'password'}
                    value={wifiPassword}
                    onChange={(e) => setWifiPassword(e.target.value)}
                    placeholder="Optional for open networks"
                    autoComplete="off"
                    className="settings-field min-w-0 flex-1"
                  />
                  <Button
                    aria-label={showWifiPassword ? 'Hide Wi-Fi password' : 'Show Wi-Fi password'}
                    icon={showWifiPassword ? 'lucide:eye-off' : 'lucide:eye'}
                    onClick={() => setShowWifiPassword((prev) => !prev)}
                  />
                </div>
              </Field>
            </div>
            <SettingSwitchRow
              id="wifi-hidden"
              label="Hidden network"
              description="The network doesn't broadcast its name."
              checked={isHidden}
              onCheckedChange={setIsHidden}
            />
            <StatusBanner status={wifiStatus} testId="network-wifi-status" onDismiss={() => setWifiStatus(null)} />
            <div className="flex justify-end">
              <Button
                variant="primary"
                icon="lucide:wifi"
                loading={connecting}
                disabled={actionBusy}
                onClick={() => void handleConnectWifi()}
              >
                {connecting ? 'Connecting…' : 'Connect Wi-Fi'}
              </Button>
            </div>
          </div>
        </SettingsSection>
      )}

      {/* IP configuration */}
      {ipIface && form && (
        <SettingsSection title="IP Configuration" description="IPv4 addressing for the selected interface.">
          <div className="settings-card flex flex-col gap-4 p-4">
            {interfaces.length > 1 ? (
              <Field id="network-ip-iface" label="Interface">
                <select
                  id="network-ip-iface"
                  value={ipIface.name}
                  onChange={(e) => void handleSelectIpIface(e.target.value)}
                  className="settings-field"
                >
                  {interfaces.map((iface) => (
                    <option key={iface.name} value={iface.name}>
                      {iface.name} ({iface.type === 'wifi' ? 'Wi-Fi' : 'Ethernet'})
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <div className="text-sm">
                Interface: <span className="font-semibold">{ipIface.name}</span>
              </div>
            )}

            <SegmentedControl
              options={MODE_OPTIONS}
              value={form.mode}
              onChange={(mode) => {
                setForm((prev) => (prev ? { ...prev, mode } : prev))
                setIpErrors({})
                setIpStatus(null)
              }}
              ariaLabel="Addressing mode"
            />

            {form.mode === 'static' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {IP_FIELDS.map(({ key, label, placeholder, inputMode }) => (
                  <Field key={key} id={ipFieldId(key)} label={label} error={ipErrors[key]}>
                    <input
                      type="text"
                      inputMode={inputMode}
                      {...fieldA11y(ipFieldId(key), { error: ipErrors[key] })}
                      value={form[key]}
                      onChange={(e) => updateField(key, e.target.value)}
                      placeholder={placeholder}
                      autoComplete="off"
                      spellCheck={false}
                      className="settings-field font-mono"
                    />
                  </Field>
                ))}
              </div>
            ) : (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                The address, gateway and DNS are assigned automatically by your router.
              </p>
            )}

            <StatusBanner status={ipStatus} testId="network-ip-status" onDismiss={() => setIpStatus(null)} />

            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" icon="lucide:undo-2" disabled={!ipDirty || applying} onClick={handleRevert}>
                Revert
              </Button>
              <Button
                variant="primary"
                icon="lucide:check"
                loading={applying}
                disabled={!ipDirty || actionBusy}
                onClick={() => void handleApplyIp()}
              >
                {applying ? 'Applying…' : 'Apply IP Settings'}
              </Button>
            </div>
          </div>
        </SettingsSection>
      )}

      {confirmDialog}
    </SettingsDialogShell>
  )
}
