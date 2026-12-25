import type {
  AmbientLightState,
  BlankScreenResult,
  HardwareControlsState,
  PowerAction,
  PowerActionResult
} from '@shared/systemSchemas'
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
  public async getHardwareState(): Promise<HardwareControlsState> {
    return {
      brightness: { supported: false, percent: null },
      ambientLight: { supported: false, lux: null },
      volume: { supported: false, percent: null, muted: false },
      blankSupported: false
    }
  }
  public async readAmbientLight(): Promise<AmbientLightState> {
    return { supported: false, lux: null }
  }
  public async setBrightness(): Promise<HardwareControlsState> {
    return this.getHardwareState()
  }
  public async blankScreen(): Promise<BlankScreenResult> {
    throw new Error(`Screen blanking is not supported on platform "${process.platform}".`)
  }
  public async wakeScreen(): Promise<BlankScreenResult> {
    throw new Error(`Screen wake is not supported on platform "${process.platform}".`)
  }
  public async setVolume(): Promise<HardwareControlsState> {
    return this.getHardwareState()
  }
  public async setMuted(): Promise<HardwareControlsState> {
    return this.getHardwareState()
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
