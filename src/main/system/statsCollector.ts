import * as dns from 'node:dns'
import * as fs from 'node:fs'
import * as os from 'node:os'
import si from 'systeminformation'
import {
  dbmToSignalPercent,
  type NetworkInterfaceInfo,
  type SystemStats,
  type WifiNetworkInfo
} from '@shared/systemSchemas'
import type { CommandRunner } from './types'

function normalizeWifiSignal(net: {
  signalLevel?: number | null
  quality?: number | null
}): number {
  if (typeof net.quality === 'number' && Number.isFinite(net.quality) && net.quality > 0) {
    return Math.max(0, Math.min(100, Math.round(net.quality)))
  }
  if (typeof net.signalLevel === 'number' && Number.isFinite(net.signalLevel)) {
    return net.signalLevel < 0
      ? dbmToSignalPercent(net.signalLevel)
      : Math.max(0, Math.min(100, Math.round(net.signalLevel)))
  }
  return 0
}

function getWifiIface(conn: { id?: string; iface?: string }): string | undefined {
  return conn.iface || conn.id || undefined
}

let prevCpuTimes: { idle: number; total: number } | null = null

function readCpuUsagePercent(): number {
  const cpus = os.cpus()
  let idle = 0
  let total = 0
  for (const cpu of cpus) {
    idle += cpu.times.idle
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq
  }

  if (!prevCpuTimes) {
    prevCpuTimes = { idle, total }
    return total > 0 ? Math.max(0, Math.min(100, Math.round(((total - idle) / total) * 100))) : 0
  }

  const idleDelta = idle - prevCpuTimes.idle
  const totalDelta = total - prevCpuTimes.total
  prevCpuTimes = { idle, total }
  if (totalDelta <= 0) return 0
  return Math.max(0, Math.min(100, Math.round(((totalDelta - idleDelta) / totalDelta) * 100)))
}

function getPrimaryOsNetwork(): { iface: string; ip4: string } | null {
  const all = os.networkInterfaces()
  for (const [iface, addrs] of Object.entries(all)) {
    if (!addrs) continue
    for (const addr of addrs) {
      if (!addr.internal && addr.family === 'IPv4' && addr.address) {
        return { iface, ip4: addr.address }
      }
    }
  }
  return null
}

export function parseProcNetDev(content: string): Map<string, { rxBytes: number; txBytes: number }> {
  const map = new Map<string, { rxBytes: number; txBytes: number }>()
  for (const rawLine of content.split(/\r?\n/)) {
    const sepIdx = rawLine.indexOf(':')
    if (sepIdx <= 0) continue
    const iface = rawLine.slice(0, sepIdx).trim()
    if (!iface) continue
    const cols = rawLine.slice(sepIdx + 1).trim().split(/\s+/)
    if (cols.length < 9) continue
    const rxBytes = Number(cols[0])
    const txBytes = Number(cols[8])
    if (Number.isFinite(rxBytes) && Number.isFinite(txBytes)) {
      map.set(iface, { rxBytes, txBytes })
    }
  }
  return map
}

let prevNetSample: { iface: string; rxBytes: number; txBytes: number; at: number } | null = null

function readLinuxNetworkThroughput(
  iface: string,
  nowMs: number = Date.now()
): { rxBytesPerSec: number; txBytesPerSec: number } | null {
  try {
    const raw = fs.readFileSync('/proc/net/dev', 'utf8')
    const parsed = parseProcNetDev(raw)
    const entry = parsed.get(iface)
    if (!entry) return null

    if (!prevNetSample || prevNetSample.iface !== iface) {
      prevNetSample = { iface, rxBytes: entry.rxBytes, txBytes: entry.txBytes, at: nowMs }
      return { rxBytesPerSec: 0, txBytesPerSec: 0 }
    }

    const dtSec = (nowMs - prevNetSample.at) / 1000
    const rxDelta = entry.rxBytes - prevNetSample.rxBytes
    const txDelta = entry.txBytes - prevNetSample.txBytes
    prevNetSample = { iface, rxBytes: entry.rxBytes, txBytes: entry.txBytes, at: nowMs }

    if (dtSec <= 0 || rxDelta < 0 || txDelta < 0) {
      return { rxBytesPerSec: 0, txBytesPerSec: 0 }
    }
    return {
      rxBytesPerSec: Math.round(rxDelta / dtSec),
      txBytesPerSec: Math.round(txDelta / dtSec)
    }
  } catch {
    return null
  }
}

let cachedSlowStats: {
  at: number
  storage: SystemStats['storage']
  temperatureC: number | null
  wifiSsid: string | null
  wifiSignalPercent: number | null
  rxBytesPerSec: number
  txBytesPerSec: number
} | null = null

let slowRefreshInFlight: Promise<void> | null = null

async function refreshSlowStats(
  runner: CommandRunner,
  platform: NodeJS.Platform,
  primaryIface: string | null
): Promise<void> {
  // Run sequentially to avoid spawning a storm of concurrent PowerShell/WMI
  // processes on Windows (which stalls Promise.allSettled to ~20s).
  let storage: SystemStats['storage'] = cachedSlowStats?.storage ?? null
  let temperatureC: number | null = cachedSlowStats?.temperatureC ?? null
  let wifiSsid: string | null = null
  let wifiSignalPercent: number | null = null
  let rxBytesPerSec = cachedSlowStats?.rxBytesPerSec ?? 0
  let txBytesPerSec = cachedSlowStats?.txBytesPerSec ?? 0

  try {
    const fsData = await si.fsSize()
    if (fsData.length > 0) {
      const chosen =
        fsData.find((d) => d.mount === '/') ??
        fsData.find((d) => d.mount.toUpperCase().startsWith('C:')) ??
        fsData.reduce((best, curr) => (curr.size > best.size ? curr : best), fsData[0])
      storage = {
        mount: chosen.mount,
        sizeBytes: chosen.size,
        usedBytes: chosen.used,
        freeBytes: chosen.available,
        usagePercent: Math.round(chosen.use || 0)
      }
    }
  } catch {
    // Keep previous cached storage value
  }

  try {
    const temp = await si.cpuTemperature()
    temperatureC =
      typeof temp.main === 'number' && Number.isFinite(temp.main) && temp.main > 0
        ? Number(temp.main.toFixed(1))
        : null
  } catch {
    temperatureC = null
  }

  try {
    const wifi = await si.wifiConnections()
    const match =
      (primaryIface ? wifi.find((w) => getWifiIface(w) === primaryIface && w.ssid) : undefined) ??
      wifi.find((w) => w.ssid && w.bssid)
    if (match) {
      wifiSsid = match.ssid || null
      wifiSignalPercent = normalizeWifiSignal(match)
    }
  } catch {
    // Wi-Fi may be unavailable on wired-only hosts
  }

  if (wifiSignalPercent === null && platform === 'linux' && wifiSsid && primaryIface) {
    try {
      const { stdout } = await runner('iw', ['dev', primaryIface, 'link'])
      const match = stdout.match(/signal:\s*(-?\d+)\s*dBm/)
      if (match && match[1]) {
        wifiSignalPercent = dbmToSignalPercent(parseInt(match[1], 10))
      }
    } catch {
      // `iw` may be absent on some systems
    }
  }

  if (platform !== 'linux' && primaryIface) {
    try {
      const netStats = await si.networkStats(primaryIface)
      const entry = netStats.find((n) => n.iface === primaryIface) ?? netStats[0]
      if (entry) {
        rxBytesPerSec = Math.max(0, Math.round(entry.rx_sec || 0))
        txBytesPerSec = Math.max(0, Math.round(entry.tx_sec || 0))
      }
    } catch {
      // Keep previous cached throughput value
    }
  }

  cachedSlowStats = {
    at: Date.now(),
    storage,
    temperatureC,
    wifiSsid,
    wifiSignalPercent,
    rxBytesPerSec,
    txBytesPerSec
  }
}

export async function collectSystemStats(
  runner: CommandRunner,
  platform: NodeJS.Platform = process.platform
): Promise<SystemStats> {
  const totalMem = os.totalmem()
  const freeMem = os.freemem()
  const usedMem = Math.max(0, totalMem - freeMem)
  const primaryNet = getPrimaryOsNetwork()

  // Refresh slow WMI/sys calls (disk, temp, Wi-Fi) in the background so the
  // Dashboard telemetry strip paints instant node:os metrics in <5ms.
  const cacheAge = cachedSlowStats ? Date.now() - cachedSlowStats.at : Infinity
  if (cacheAge > 10_000 && !slowRefreshInFlight) {
    slowRefreshInFlight = refreshSlowStats(runner, platform, primaryNet?.iface ?? null).finally(
      () => {
        slowRefreshInFlight = null
      }
    )
  }

  const loadAvg1m = Number((os.loadavg()[0] ?? 0).toFixed(2))
  const cpuUsage = readCpuUsagePercent()
  const linuxNetRates =
    platform === 'linux' && primaryNet ? readLinuxNetworkThroughput(primaryNet.iface) : null

  return {
    cpu: {
      usagePercent: cpuUsage,
      loadAvg1m,
      temperatureC: cachedSlowStats?.temperatureC ?? null
    },
    memory:
      totalMem > 0
        ? {
            totalBytes: totalMem,
            usedBytes: usedMem,
            freeBytes: freeMem,
            usagePercent: Math.round((usedMem / totalMem) * 100)
          }
        : null,
    storage: cachedSlowStats?.storage ?? null,
    network: primaryNet
      ? {
          iface: primaryNet.iface,
          ip4: primaryNet.ip4,
          ssid: cachedSlowStats?.wifiSsid ?? null,
          signalPercent: cachedSlowStats?.wifiSignalPercent ?? null,
          rxBytesPerSec: linuxNetRates?.rxBytesPerSec ?? cachedSlowStats?.rxBytesPerSec ?? 0,
          txBytesPerSec: linuxNetRates?.txBytesPerSec ?? cachedSlowStats?.txBytesPerSec ?? 0
        }
      : null,
    uptimeSeconds: Math.round(os.uptime()),
    timestamp: Date.now()
  }
}

export async function collectNetworkInterfaces(): Promise<NetworkInterfaceInfo[]> {
  const interfaces = await si.networkInterfaces()
  const wifiConnections = await si.wifiConnections().catch(() => [])
  const defaultIfaceName = await si.networkInterfaceDefault().catch(() => '')
  const defaultGateway = await si.networkGatewayDefault().catch(() => '')

  const dnsServers = dns.getServers()
  const ifaceList = Array.isArray(interfaces) ? interfaces : [interfaces]

  return ifaceList
    .filter((iface) => !iface.internal)
    .map((iface) => {
      const isDefault = iface.iface === defaultIfaceName
      const isWireless = (iface.type || '').toLowerCase() === 'wireless'
      const activeWifi = isWireless
        ? wifiConnections.find((conn) => getWifiIface(conn) === iface.iface && conn.ssid)
        : undefined

      let status: NetworkInterfaceInfo['status'] = 'disconnected'
      if (iface.operstate === 'up') {
        status = 'connected'
      } else if (iface.operstate === 'down' && !isWireless) {
        status = 'unplugged'
      }
      if (isWireless && !activeWifi) {
        status = 'disconnected'
      }

      return {
        name: iface.iface,
        type: isWireless ? 'wifi' : 'ethernet',
        mac: iface.mac || '',
        status,
        isDefault,
        connectedSsid: activeWifi?.ssid || null,
        signalPercent: activeWifi ? normalizeWifiSignal(activeWifi) : 0,
        ipConfig: {
          mode: iface.dhcp ? 'dhcp' : 'static',
          ipAddress: iface.ip4 || '',
          subnetMask: iface.ip4subnet || '',
          gateway: isDefault ? defaultGateway || '' : '',
          dns: dnsServers.join(', ')
        }
      }
    })
}

export async function collectWifiNetworks(_iface?: string): Promise<WifiNetworkInfo[]> {
  const networks = await si.wifiNetworks()
  const bestBySsid = new Map<string, WifiNetworkInfo>()

  for (const net of networks) {
    const ssid = (net.ssid || '').trim()
    if (!ssid) continue
    const entry: WifiNetworkInfo = {
      ssid,
      bssid: net.bssid || '',
      security: Array.isArray(net.security) ? net.security.join(', ') : String(net.security || 'Open'),
      channel: net.channel || 0,
      signalPercent: normalizeWifiSignal(net)
    }

    const existing = bestBySsid.get(ssid)
    if (!existing || entry.signalPercent > existing.signalPercent) {
      bestBySsid.set(ssid, entry)
    }
  }

  return Array.from(bestBySsid.values()).sort((a, b) => b.signalPercent - a.signalPercent)
}
