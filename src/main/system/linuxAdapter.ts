import {
  parseDnsList,
  subnetMaskToCidr,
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

export interface LinuxAdapterOptions {
  runner?: CommandRunner
  dryRunPower?: boolean
}

export class LinuxAdapter implements SystemAdapter {
  private readonly runner: CommandRunner
  private readonly dryRunPower: boolean

  constructor(options: LinuxAdapterOptions = {}) {
    this.runner = options.runner ?? defaultCommandRunner
    this.dryRunPower = options.dryRunPower ?? false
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
