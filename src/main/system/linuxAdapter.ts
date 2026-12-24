import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  parseDnsList,
  subnetMaskToCidr,
  type ApplyIpConfigInput,
  type BlankScreenResult,
  type ConnectWifiInput,
  type HardwareControlsState,
  type PowerAction,
  type PowerActionResult
} from '@shared/systemSchemas'
import {
  collectNetworkInterfaces,
  collectSystemStats,
  collectWifiNetworks
} from './statsCollector'
import { defaultCommandRunner, type CommandRunner, type SystemAdapter } from './types'

export interface LinuxAdapterOptions {
  runner?: CommandRunner
  dryRunPower?: boolean
  backlightBaseDir?: string
}

export class LinuxAdapter implements SystemAdapter {
  private readonly runner: CommandRunner
  private readonly dryRunPower: boolean
  private readonly backlightBaseDir: string

  constructor(options: LinuxAdapterOptions = {}) {
    this.runner = options.runner ?? defaultCommandRunner
    this.dryRunPower = options.dryRunPower ?? false
    this.backlightBaseDir = options.backlightBaseDir ?? '/sys/class/backlight'
  }

  public getStats() {
    return collectSystemStats(this.runner, 'linux')
  }

  public listInterfaces() {
    return collectNetworkInterfaces()
  }

  public scanWifi(iface?: string) {
    return collectWifiNetworks(iface)
  }

  public async connectWifi(input: ConnectWifiInput): Promise<void> {
    const args: string[] = ['dev', 'wifi', 'connect', input.ssid]
    if (input.password) {
      args.push('password', input.password)
    }
    if (input.isHidden) {
      args.push('hidden', 'yes')
    }
    args.push('ifname', input.iface)
    await this.runner('nmcli', args)
  }

  public async disconnectWifi(iface: string): Promise<void> {
    await this.runner('nmcli', ['dev', 'disconnect', iface])
  }

  public async applyIpConfig(input: ApplyIpConfigInput): Promise<void> {
    const connectionName = await this.resolveConnectionName(input.iface)
    if (!connectionName) {
      throw new Error(`No NetworkManager connection found for interface "${input.iface}".`)
    }

    if (input.mode === 'dhcp') {
      await this.runner('nmcli', [
        'con',
        'mod',
        connectionName,
        'ipv4.method',
        'auto',
        'ipv4.addresses',
        '',
        'ipv4.gateway',
        '',
        'ipv4.dns',
        ''
      ])
    } else {
      const cidr = subnetMaskToCidr(input.subnetMask)
      const dnsServers = parseDnsList(input.dns) ?? []
      await this.runner('nmcli', [
        'con',
        'mod',
        connectionName,
        'ipv4.method',
        'manual',
        'ipv4.addresses',
        `${input.ipAddress}/${cidr}`,
        'ipv4.gateway',
        input.gateway || '',
        'ipv4.dns',
        dnsServers.join(' ')
      ])
    }

    await this.runner('nmcli', ['con', 'up', connectionName])
  }

  public async powerAction(action: PowerAction): Promise<PowerActionResult> {
    if (this.dryRunPower) {
      return {
        action,
        dryRun: true,
        message: `Simulated ${action} (dry-run test mode).`
      }
    }

    await this.runner('systemctl', [action === 'reboot' ? 'reboot' : 'poweroff'])
    return {
      action,
      dryRun: false,
      message: `${action === 'reboot' ? 'Reboot' : 'Shutdown'} command sent.`
    }
  }

  public async getHardwareState(): Promise<HardwareControlsState> {
    const brightness = this.readBacklightPercent()
    const volume = await this.readAudioState()
    return {
      brightness,
      volume,
      blankSupported: true
    }
  }

  public async setBrightness(percent: number): Promise<HardwareControlsState> {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)))
    const device = this.findBacklightDevice()
    if (device) {
      const rawValue = Math.max(0, Math.min(device.maxBrightness, Math.round((clamped / 100) * device.maxBrightness)))
      try {
        fs.writeFileSync(device.brightnessPath, String(rawValue), 'utf8')
      } catch {
        // Ignore permission errors if backlight udev rule is not installed
      }
    }
    return this.getHardwareState()
  }

  public async blankScreen(): Promise<BlankScreenResult> {
    if (this.dryRunPower) {
      return {
        dryRun: true,
        message: 'Simulated screen blank (dry-run test mode).'
      }
    }
    try {
      await this.runner('wlopm', ['--off', '*'])
      return { dryRun: false, message: 'Display blanked via wlopm.' }
    } catch {
      await this.runner('xset', ['dpms', 'force', 'off'])
      return { dryRun: false, message: 'Display blanked via DPMS.' }
    }
  }

  public async setVolume(percent: number): Promise<HardwareControlsState> {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)))
    if (!this.dryRunPower) {
      try {
        await this.runner('wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', `${(clamped / 100).toFixed(2)}`])
      } catch {
        await this.runner('pactl', ['set-sink-volume', '@DEFAULT_SINK@', `${clamped}%`]).catch(() => undefined)
      }
    }
    return this.getHardwareState()
  }

  public async setMuted(muted: boolean): Promise<HardwareControlsState> {
    if (!this.dryRunPower) {
      try {
        await this.runner('wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', muted ? '1' : '0'])
      } catch {
        await this.runner('pactl', ['set-sink-mute', '@DEFAULT_SINK@', muted ? '1' : '0']).catch(() => undefined)
      }
    }
    return this.getHardwareState()
  }

  private findBacklightDevice(): { brightnessPath: string; maxBrightness: number } | null {
    try {
      if (!fs.existsSync(this.backlightBaseDir)) return null
      const entries = fs.readdirSync(this.backlightBaseDir)
      for (const entry of entries) {
        const dir = path.join(this.backlightBaseDir, entry)
        const brightnessPath = path.join(dir, 'brightness')
        const maxPath = path.join(dir, 'max_brightness')
        if (fs.existsSync(brightnessPath) && fs.existsSync(maxPath)) {
          const maxBrightness = parseInt(fs.readFileSync(maxPath, 'utf8').trim(), 10)
          if (Number.isFinite(maxBrightness) && maxBrightness > 0) {
            return { brightnessPath, maxBrightness }
          }
        }
      }
      return null
    } catch {
      return null
    }
  }

  private readBacklightPercent(): HardwareControlsState['brightness'] {
    const device = this.findBacklightDevice()
    if (!device) return { supported: false, percent: null }
    try {
      const current = parseInt(fs.readFileSync(device.brightnessPath, 'utf8').trim(), 10)
      if (!Number.isFinite(current)) return { supported: false, percent: null }
      return {
        supported: true,
        percent: Math.max(0, Math.min(100, Math.round((current / device.maxBrightness) * 100)))
      }
    } catch {
      return { supported: false, percent: null }
    }
  }

  private async readAudioState(): Promise<HardwareControlsState['volume']> {
    try {
      const { stdout } = await this.runner('wpctl', ['get-volume', '@DEFAULT_AUDIO_SINK@'])
      const match = stdout.match(/Volume:\s*([0-9.]+)/i)
      if (match && match[1]) {
        const percent = Math.max(0, Math.min(100, Math.round(parseFloat(match[1]) * 100)))
        const muted = /\[MUTED\]/i.test(stdout)
        return { supported: true, percent, muted }
      }
    } catch {
      // Fallback to pactl
    }

    try {
      const volOut = await this.runner('pactl', ['get-sink-volume', '@DEFAULT_SINK@'])
      const muteOut = await this.runner('pactl', ['get-sink-mute', '@DEFAULT_SINK@'])
      const pctMatch = volOut.stdout.match(/(\d+)%/)
      if (pctMatch && pctMatch[1]) {
        return {
          supported: true,
          percent: Math.max(0, Math.min(100, parseInt(pctMatch[1], 10))),
          muted: /yes/i.test(muteOut.stdout)
        }
      }
    } catch {
      // Audio tooling unavailable
    }

    return { supported: false, percent: null, muted: false }
  }

  private async resolveConnectionName(iface: string): Promise<string | null> {
    const active = await this.runner('nmcli', ['-t', '-f', 'NAME,DEVICE', 'con', 'show', '--active'])
    const foundActive = parseNmcliDeviceConnection(active.stdout, iface)
    if (foundActive) return foundActive

    const all = await this.runner('nmcli', ['-t', '-f', 'NAME,DEVICE', 'con', 'show'])
    return parseNmcliDeviceConnection(all.stdout, iface)
  }
}

function parseNmcliDeviceConnection(stdout: string, targetDevice: string): string | null {
  for (const line of stdout.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const sepIndex = trimmed.lastIndexOf(':')
    if (sepIndex <= 0) continue
    const name = trimmed.slice(0, sepIndex).replace(/\\:/g, ':')
    const device = trimmed.slice(sepIndex + 1)
    if (device === targetDevice) return name
  }
  return null
}
