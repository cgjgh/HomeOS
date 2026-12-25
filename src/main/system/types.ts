import { execFile } from 'node:child_process'
import type {
  AmbientLightState,
  ApplyIpConfigInput,
  BlankScreenResult,
  ConnectWifiInput,
  HardwareControlsState,
  NetworkInterfaceInfo,
  PowerAction,
  PowerActionResult,
  SystemStats,
  WifiNetworkInfo
} from '@shared/systemSchemas'

export type CommandRunner = (
  file: string,
  args: readonly string[]
) => Promise<{ stdout: string; stderr: string }>

export const defaultCommandRunner: CommandRunner = (file, args) =>
  new Promise((resolve, reject) => {
    execFile(file, [...args], { windowsHide: true, timeout: 15_000 }, (error, stdout, stderr) => {
      if (error) {
        const message = (stderr && stderr.trim()) || error.message
        reject(new Error(message))
        return
      }
      resolve({ stdout: stdout ?? '', stderr: stderr ?? '' })
    })
  })

export interface SystemAdapter {
  getStats(): Promise<SystemStats>
  listInterfaces(): Promise<NetworkInterfaceInfo[]>
  scanWifi(iface?: string): Promise<WifiNetworkInfo[]>
  connectWifi(input: ConnectWifiInput): Promise<void>
  disconnectWifi(iface: string): Promise<void>
  applyIpConfig(input: ApplyIpConfigInput): Promise<void>
  powerAction(action: PowerAction): Promise<PowerActionResult>
  getHardwareState(): Promise<HardwareControlsState>
  readAmbientLight(): Promise<AmbientLightState>
  setBrightness(percent: number): Promise<HardwareControlsState>
  blankScreen(): Promise<BlankScreenResult>
  wakeScreen(): Promise<BlankScreenResult>
  setVolume(percent: number): Promise<HardwareControlsState>
  setMuted(muted: boolean): Promise<HardwareControlsState>
}
