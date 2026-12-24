import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import * as crypto from 'node:crypto'
import {
  escapeXml,
  parseDnsList,
  type ApplyIpConfigInput,
  type ConnectWifiInput,
  type PowerAction,
  type PowerActionResult
} from '@shared/systemSchemas'
import {
  collectNetworkInterfaces,
  collectSystemStats,
  collectWifiNetworks
} from './statsCollector'
import { defaultCommandRunner, type CommandRunner, type SystemAdapter } from './types'

export function buildWindowsWlanProfileXml(input: {
  ssid: string
  password?: string
  isHidden?: boolean
}): string {
  const safeSsid = escapeXml(input.ssid)
  const safePassword = input.password ? escapeXml(input.password) : ''
  const authBlock = safePassword
    ? `<authEncryption>
                <authentication>WPA2PSK</authentication>
                <encryption>AES</encryption>
                <useOneX>false</useOneX>
            </authEncryption>
            <sharedKey>
                <keyType>passPhrase</keyType>
                <protected>false</protected>
                <keyMaterial>${safePassword}</keyMaterial>
            </sharedKey>`
    : `<authEncryption>
                <authentication>open</authentication>
                <encryption>none</encryption>
                <useOneX>false</useOneX>
            </authEncryption>`

  return `<?xml version="1.0"?>
<WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1">
    <name>${safeSsid}</name>
    <SSIDConfig>
        <SSID>
            <name>${safeSsid}</name>
        </SSID>
        ${input.isHidden ? '<nonBroadcast>true</nonBroadcast>' : ''}
    </SSIDConfig>
    <connectionType>ESS</connectionType>
    <connectionMode>auto</connectionMode>
    <MSM>
        <security>
            ${authBlock}
        </security>
    </MSM>
</WLANProfile>`
}

export interface WindowsAdapterOptions {
  runner?: CommandRunner
  dryRunPower?: boolean
  tempDir?: string
}

export class WindowsAdapter implements SystemAdapter {
  private readonly runner: CommandRunner
  private readonly dryRunPower: boolean
  private readonly tempDir: string

  constructor(options: WindowsAdapterOptions = {}) {
    this.runner = options.runner ?? defaultCommandRunner
    this.dryRunPower = options.dryRunPower ?? false
    this.tempDir = options.tempDir ?? os.tmpdir()
  }

  public getStats() {
    return collectSystemStats(this.runner, 'win32')
  }

  public listInterfaces() {
    return collectNetworkInterfaces()
  }

  public scanWifi(iface?: string) {
    return collectWifiNetworks(iface)
  }

  public async connectWifi(input: ConnectWifiInput): Promise<void> {
    const xml = buildWindowsWlanProfileXml({
      ssid: input.ssid,
      password: input.password,
      isHidden: input.isHidden
    })
    const profilePath = path.join(
      this.tempDir,
      `homeos-wlan-${crypto.randomBytes(6).toString('hex')}.xml`
    )

    fs.writeFileSync(profilePath, xml, { encoding: 'utf8', mode: 0o600 })
    try {
      await this.runner('netsh', ['wlan', 'add', 'profile', `filename=${profilePath}`])
      await this.runner('netsh', [
        'wlan',
        'connect',
        `name=${input.ssid}`,
        `interface=${input.iface}`
      ])
    } finally {
      if (fs.existsSync(profilePath)) {
        try {
          fs.unlinkSync(profilePath)
        } catch {
          // ignore temp cleanup failure
        }
      }
    }
  }

  public async disconnectWifi(iface: string): Promise<void> {
    await this.runner('netsh', ['wlan', 'disconnect', `interface=${iface}`])
  }

  public async applyIpConfig(input: ApplyIpConfigInput): Promise<void> {
    if (input.mode === 'dhcp') {
      await this.runner('netsh', ['interface', 'ip', 'set', 'address', `name=${input.iface}`, 'dhcp'])
      await this.runner('netsh', ['interface', 'ip', 'set', 'dns', `name=${input.iface}`, 'dhcp'])
      return
    }

    const addressArgs = [
      'interface',
      'ip',
      'set',
      'address',
      `name=${input.iface}`,
      'static',
      input.ipAddress,
      input.subnetMask
    ]
    if (input.gateway) {
      addressArgs.push(input.gateway)
    }
    await this.runner('netsh', addressArgs)

    const dnsServers = parseDnsList(input.dns) ?? []
    if (dnsServers.length > 0) {
      await this.runner('netsh', [
        'interface',
        'ip',
        'set',
        'dns',
        `name=${input.iface}`,
        'static',
        dnsServers[0]
      ])
      for (let i = 1; i < dnsServers.length; i++) {
        await this.runner('netsh', [
          'interface',
          'ip',
          'add',
          'dns',
          `name=${input.iface}`,
          dnsServers[i],
          `index=${i + 1}`
        ])
      }
    }
  }

  public async powerAction(action: PowerAction): Promise<PowerActionResult> {
    if (this.dryRunPower) {
      return {
        action,
        dryRun: true,
        message: `Simulated ${action} (dry-run test mode).`
      }
    }

    await this.runner('shutdown', [action === 'reboot' ? '/r' : '/s', '/t', '0'])
    return {
      action,
      dryRun: false,
      message: `${action === 'reboot' ? 'Reboot' : 'Shutdown'} command sent.`
    }
  }
}
