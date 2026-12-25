import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  parseDnsList,
  subnetMaskToCidr,
  type AmbientLightState,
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

const PREFERRED_BACKLIGHT_NAMES = ['lcd_backlight', 'rpi_backlight']

export interface LinuxAdapterOptions {
  runner?: CommandRunner
  dryRunPower?: boolean
  backlightBaseDir?: string
  iioBaseDir?: string
}

export class LinuxAdapter implements SystemAdapter {
  private readonly runner: CommandRunner
  private readonly dryRunPower: boolean
  private readonly backlightBaseDir: string
  private readonly iioBaseDir: string

  constructor(options: LinuxAdapterOptions = {}) {
    this.runner = options.runner ?? defaultCommandRunner
    this.dryRunPower = options.dryRunPower ?? false
    this.backlightBaseDir = options.backlightBaseDir ?? '/sys/class/backlight'
    this.iioBaseDir = options.iioBaseDir ?? '/sys/bus/iio/devices'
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
    const ambientLight = this.readAmbientLightSync()
    const volume = await this.readAudioState()
    return {
      brightness,
      ambientLight,
      volume,
      blankSupported: true
    }
  }

  public async readAmbientLight(): Promise<AmbientLightState> {
    return this.readAmbientLightSync()
  }

  public async setBrightness(percent: number): Promise<HardwareControlsState> {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)))
    const device = this.findBacklightDevice()
    if (device) {
      let rawValue = Math.max(
        0,
        Math.min(device.maxBrightness, Math.round((clamped / 100) * device.maxBrightness))
      )
      // Preserve coarse-step backlight usability (e.g. reTerminal DM max_brightness = 5):
      // low non-zero brightness should map to at least step 1 instead of turning the display off.
      if (clamped > 0 && rawValue === 0) {
        rawValue = 1
      }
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

  public async wakeScreen(): Promise<BlankScreenResult> {
    if (this.dryRunPower) {
      return {
        dryRun: true,
        message: 'Simulated screen wake (dry-run test mode).'
      }
    }
    try {
      await this.runner('wlopm', ['--on', '*'])
      return { dryRun: false, message: 'Display woken via wlopm.' }
    } catch {
      await this.runner('xset', ['dpms', 'force', 'on'])
      return { dryRun: false, message: 'Display woken via DPMS.' }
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
      const entries = fs.readdirSync(this.backlightBaseDir).sort()
      const ordered = [
        ...PREFERRED_BACKLIGHT_NAMES.filter((name) => entries.includes(name)),
        ...entries.filter((name) => !PREFERRED_BACKLIGHT_NAMES.includes(name))
      ]
      for (const entry of ordered) {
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

  private readAmbientLightSync(): AmbientLightState {
    try {
      if (!fs.existsSync(this.iioBaseDir)) return { supported: false, lux: null }
      const entries = fs
        .readdirSync(this.iioBaseDir)
        .filter((name) => name.startsWith('iio:device'))
        .sort()

      for (const entry of entries) {
        const dir = path.join(this.iioBaseDir, entry)
        const lux = readIioIlluminance(dir)
        if (lux !== null) {
          return { supported: true, lux }
        }
      }
      return { supported: false, lux: null }
    } catch {
      return { supported: false, lux: null }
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

function readIioNumber(filePath: string): number | null {
  try {
    if (!fs.existsSync(filePath)) return null
    const parsed = parseFloat(fs.readFileSync(filePath, 'utf8').trim())
    return Number.isFinite(parsed) ? parsed : null
  } catch {
    return null
  }
}

function readIioIlluminance(deviceDir: string): number | null {
  const candidates: Array<{ valueFile: string; scaleFile?: string }> = [
    { valueFile: 'in_illuminance_input' },
    { valueFile: 'in_illuminance0_input' },
    { valueFile: 'in_illuminance_raw', scaleFile: 'in_illuminance_scale' },
    { valueFile: 'in_intensity_both_raw', scaleFile: 'in_intensity_scale' }
  ]

  for (const candidate of candidates) {
    const raw = readIioNumber(path.join(deviceDir, candidate.valueFile))
    if (raw === null || raw < 0) continue
    let scale = 1
    if (candidate.scaleFile) {
      const parsedScale = readIioNumber(path.join(deviceDir, candidate.scaleFile))
      if (parsedScale !== null && parsedScale > 0) {
        scale = parsedScale
      }
    }
    const lux = raw * scale
    if (Number.isFinite(lux) && lux >= 0) {
      return Math.round(lux)
    }
  }

  return null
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
