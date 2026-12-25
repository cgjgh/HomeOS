import { useEffect, useState } from 'react'
import type { NetworkInterfaceInfo, WifiNetworkInfo } from '@shared/systemSchemas'
import type { CompanionApi } from '../api'

export function NetworkTab({
  api,
  onMessage
}: {
  api: CompanionApi
  onMessage: (tone: 'ok' | 'err', text: string) => void
}): React.JSX.Element {
  const [interfaces, setInterfaces] = useState<NetworkInterfaceInfo[]>([])
  const [networks, setNetworks] = useState<WifiNetworkInfo[]>([])
  const [ssid, setSsid] = useState('')
  const [password, setPassword] = useState('')
  const [security, setSecurity] = useState<string | undefined>(undefined)
  const [isHidden, setIsHidden] = useState(false)
  const [mode, setMode] = useState<'dhcp' | 'static'>('dhcp')
  const [ipAddress, setIpAddress] = useState('')
  const [subnetMask, setSubnetMask] = useState('255.255.255.0')
  const [gateway, setGateway] = useState('')
  const [dns, setDns] = useState('')
  const [selectedIface, setSelectedIface] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async (): Promise<void> => {
    setBusy(true)
    try {
      const list = await api.listInterfaces()
      setInterfaces(list)
      if (!selectedIface && list[0]) {
        setSelectedIface(list[0].name)
        setMode(list[0].ipConfig.mode)
        setIpAddress(list[0].ipConfig.ipAddress)
        setSubnetMask(list[0].ipConfig.subnetMask || '255.255.255.0')
        setGateway(list[0].ipConfig.gateway)
        setDns(list[0].ipConfig.dns)
      }
    } catch (err) {
      onMessage('err', err instanceof Error ? err.message : 'Failed to load interfaces.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const wifiIface = interfaces.find((i) => i.type === 'wifi') ?? null

  const handleScan = async (): Promise<void> => {
    if (!wifiIface) return
    setBusy(true)
    try {
      setNetworks(await api.scanWifi(wifiIface.name))
    } catch (err) {
      onMessage('err', err instanceof Error ? err.message : 'Wi-Fi scan failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleConnect = async (): Promise<void> => {
    if (!wifiIface || !ssid.trim()) return
    if (!window.confirm(`Switch "${wifiIface.name}" to "${ssid.trim()}"? Connection may briefly drop.`)) return
    setBusy(true)
    try {
      await api.connectWifi({
        iface: wifiIface.name,
        ssid: ssid.trim(),
        password: password || undefined,
        isHidden,
        security
      })
      setPassword('')
      onMessage('ok', `Connected to "${ssid.trim()}".`)
      await load()
    } catch (err) {
      onMessage('err', err instanceof Error ? err.message : 'Failed to connect.')
    } finally {
      setBusy(false)
    }
  }

  const handleApplyIp = async (): Promise<void> => {
    if (!selectedIface) return
    if (!window.confirm(`Apply ${mode.toUpperCase()} settings to ${selectedIface}? The IP address may change.`)) return
    setBusy(true)
    try {
      await api.applyIpConfig(
        mode === 'dhcp'
          ? { mode: 'dhcp', iface: selectedIface }
          : { mode: 'static', iface: selectedIface, ipAddress, subnetMask, gateway, dns }
      )
      onMessage('ok', `Applied ${mode.toUpperCase()} to ${selectedIface}.`)
      await load()
    } catch (err) {
      onMessage('err', err instanceof Error ? err.message : 'Failed to apply IP settings.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="c-card flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Interfaces</h2>
          <button type="button" className="c-btn min-h-9 py-1 text-xs" disabled={busy} onClick={() => void load()}>
            Refresh
          </button>
        </div>
        {interfaces.map((iface) => (
          <div key={iface.name} className="rounded-xl border p-3 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">{iface.name}</span>
              <span className={iface.status === 'connected' ? 'text-emerald-400' : 'text-zinc-400'}>{iface.status}</span>
            </div>
            <div className="mt-1" style={{ color: 'var(--text-secondary)' }}>
              {iface.connectedSsid ? `${iface.connectedSsid} · ` : ''}
              {iface.ipConfig.ipAddress || 'No IP'} ({iface.ipConfig.mode.toUpperCase()})
            </div>
          </div>
        ))}
      </section>

      {wifiIface && (
        <section className="c-card flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Wi-Fi ({wifiIface.name})</h2>
            <button type="button" className="c-btn min-h-9 py-1 text-xs" disabled={busy} onClick={() => void handleScan()}>
              Scan
            </button>
          </div>
          {networks.length > 0 && (
            <div className="flex max-h-52 flex-col gap-1.5 overflow-y-auto">
              {networks.map((net) => (
                <button
                  key={`${net.ssid}-${net.bssid}`}
                  type="button"
                  onClick={() => {
                    setSsid(net.ssid)
                    setSecurity(net.security || undefined)
                    setIsHidden(false)
                  }}
                  className="c-btn justify-between text-xs"
                  style={ssid === net.ssid ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' } : undefined}
                >
                  <span className="truncate font-medium">{net.ssid}</span>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {net.signalPercent}% · {net.security || 'Open'}
                  </span>
                </button>
              ))}
            </div>
          )}
          <input
            type="text"
            value={ssid}
            onChange={(e) => {
              setSsid(e.target.value)
              setSecurity(undefined)
            }}
            placeholder="SSID"
            aria-label="Wi-Fi SSID"
            className="c-input"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (blank for open)"
            aria-label="Wi-Fi password"
            className="c-input"
          />
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={isHidden} onChange={(e) => setIsHidden(e.target.checked)} />
            Hidden network
          </label>
          <button type="button" className="c-btn c-btn-primary" disabled={busy || !ssid.trim()} onClick={() => void handleConnect()}>
            Connect Wi-Fi
          </button>
        </section>
      )}

      {interfaces.length > 0 && (
        <section className="c-card flex flex-col gap-3 p-4">
          <h2 className="text-sm font-semibold">IP Configuration</h2>
          <select value={selectedIface} onChange={(e) => setSelectedIface(e.target.value)} className="c-input">
            {interfaces.map((i) => (
              <option key={i.name} value={i.name}>{i.name}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <button
              type="button"
              className={`c-btn flex-1 ${mode === 'dhcp' ? 'c-btn-primary' : ''}`}
              onClick={() => setMode('dhcp')}
            >
              DHCP
            </button>
            <button
              type="button"
              className={`c-btn flex-1 ${mode === 'static' ? 'c-btn-primary' : ''}`}
              onClick={() => setMode('static')}
            >
              Static
            </button>
          </div>
          {mode === 'static' && (
            <div className="grid gap-2 sm:grid-cols-2">
              <input value={ipAddress} onChange={(e) => setIpAddress(e.target.value)} placeholder="IP Address" className="c-input font-mono" />
              <input value={subnetMask} onChange={(e) => setSubnetMask(e.target.value)} placeholder="Subnet Mask" className="c-input font-mono" />
              <input value={gateway} onChange={(e) => setGateway(e.target.value)} placeholder="Gateway" className="c-input font-mono" />
              <input value={dns} onChange={(e) => setDns(e.target.value)} placeholder="DNS (comma-separated)" className="c-input font-mono" />
            </div>
          )}
          <button type="button" className="c-btn c-btn-primary" disabled={busy} onClick={() => void handleApplyIp()}>
            Apply IP Settings
          </button>
        </section>
      )}
    </div>
  )
}
