import type { PowerAction, PowerActionResult } from '@shared/systemSchemas'
import { LinuxAdapter } from './linuxAdapter'
import {
  collectNetworkInterfaces,
  collectSystemStats,
  collectWifiNetworks
} from './statsCollector'
import { defaultCommandRunner, type SystemAdapter } from './types'
import { WindowsAdapter } from './windowsAdapter'

class UnsupportedSystemAdapter implements SystemAdapter {
  public getStats() {
    return collectSystemStats(defaultCommandRunner, process.platform)
  }
  public listInterfaces() {
    return collectNetworkInterfaces()
  }
  public scanWifi(iface?: string) {
    return collectWifiNetworks(iface)
  }
  public async connectWifi(): Promise<void> {
    throw new Error(`Wi-Fi management is not supported on platform "${process.platform}".`)
  }
  public async disconnectWifi(): Promise<void> {
    throw new Error(`Wi-Fi management is not supported on platform "${process.platform}".`)
  }
  public async applyIpConfig(): Promise<void> {
    throw new Error(`Network configuration is not supported on platform "${process.platform}".`)
  }
  public async powerAction(action: PowerAction): Promise<PowerActionResult> {
    throw new Error(`System ${action} is not supported on platform "${process.platform}".`)
  }
}

export function createSystemAdapter(options: { dryRunPower?: boolean } = {}): SystemAdapter {
  if (process.platform === 'linux') {
    return new LinuxAdapter({ dryRunPower: options.dryRunPower })
  }
  if (process.platform === 'win32') {
    return new WindowsAdapter({ dryRunPower: options.dryRunPower })
  }
  return new UnsupportedSystemAdapter()
}
