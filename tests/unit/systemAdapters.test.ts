import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LinuxAdapter } from '@main/system/linuxAdapter'
import { buildWindowsWlanProfileXml, WindowsAdapter } from '@main/system/windowsAdapter'
import type { CommandRunner } from '@main/system/types'

describe('LinuxAdapter', () => {
  it('passes argument arrays to nmcli for Wi-Fi connect and disconnect', async () => {
    const runner = vi.fn<CommandRunner>(async () => ({ stdout: '', stderr: '' }))
    const adapter = new LinuxAdapter({ runner })

    await adapter.connectWifi({
      iface: 'wlan0',
      ssid: 'Plant "AP" & Co',
      password: 'pw$(test)',
      isHidden: true
    })

    expect(runner).toHaveBeenCalledWith('nmcli', [
      'dev',
      'wifi',
      'connect',
      'Plant "AP" & Co',
      'password',
      'pw$(test)',
      'hidden',
      'yes',
      'ifname',
      'wlan0'
    ])

    await adapter.disconnectWifi('wlan0')
    expect(runner).toHaveBeenCalledWith('nmcli', ['dev', 'disconnect', 'wlan0'])
  })

  it('resolves nmcli connection name and applies static CIDR IPv4 config', async () => {
    const runner = vi.fn<CommandRunner>(async (_file, args) => {
      if (args.includes('--active')) {
        return { stdout: 'Home\\:WiFi:wlan0\nWired:eth0\n', stderr: '' }
      }
      return { stdout: '', stderr: '' }
    })
    const adapter = new LinuxAdapter({ runner })

    await adapter.applyIpConfig({
      mode: 'static',
      iface: 'wlan0',
      ipAddress: '10.0.10.50',
      subnetMask: '255.255.255.0',
      gateway: '10.0.10.1',
      dns: '1.1.1.1, 8.8.8.8'
    })

    expect(runner).toHaveBeenCalledWith('nmcli', [
      'con',
      'mod',
      'Home:WiFi',
      'ipv4.method',
      'manual',
      'ipv4.addresses',
      '10.0.10.50/24',
      'ipv4.gateway',
      '10.0.10.1',
      'ipv4.dns',
      '1.1.1.1 8.8.8.8'
    ])
    expect(runner).toHaveBeenCalledWith('nmcli', ['con', 'up', 'Home:WiFi'])
  })

  it('supports dry-run power actions without calling systemctl', async () => {
    const runner = vi.fn<CommandRunner>(async () => ({ stdout: '', stderr: '' }))
    const dryAdapter = new LinuxAdapter({ runner, dryRunPower: true })
    const res = await dryAdapter.powerAction('reboot')
    expect(res.dryRun).toBe(true)
    expect(runner).not.toHaveBeenCalled()

    const liveAdapter = new LinuxAdapter({ runner, dryRunPower: false })
    await liveAdapter.powerAction('shutdown')
    expect(runner).toHaveBeenCalledWith('systemctl', ['poweroff'])
  })
})

describe('WindowsAdapter', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-win-adapter-'))
  })

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })

  it('escapes XML special characters in WLAN profile and cleans up temp XML file', async () => {
    const xml = buildWindowsWlanProfileXml({
      ssid: 'Lab <A&B>',
      password: 'p"w\'&<>',
      isHidden: true
    })
    expect(xml).toContain('Lab &lt;A&amp;B&gt;')
    expect(xml).toContain('p&quot;w&apos;&amp;&lt;&gt;')
    expect(xml).toContain('<nonBroadcast>true</nonBroadcast>')

    const openXml = buildWindowsWlanProfileXml({ ssid: 'Guest' })
    expect(openXml).toContain('<authentication>open</authentication>')

    const runner = vi.fn<CommandRunner>(async () => ({ stdout: '', stderr: '' }))
    const adapter = new WindowsAdapter({ runner, tempDir })

    await adapter.connectWifi({
      iface: 'Wi-Fi',
      ssid: 'Lab <A&B>',
      password: 'secret',
      isHidden: false
    })

    expect(runner).toHaveBeenCalledTimes(2)
    expect(runner.mock.calls[0][0]).toBe('netsh')
    expect(runner.mock.calls[1]).toEqual([
      'netsh',
      ['wlan', 'connect', 'name=Lab <A&B>', 'interface=Wi-Fi']
    ])
    // Temp XML profile must be deleted after connect
    expect(fs.readdirSync(tempDir)).toEqual([])
  })

  it('applies static IP + primary/secondary DNS via netsh arg arrays', async () => {
    const runner = vi.fn<CommandRunner>(async () => ({ stdout: '', stderr: '' }))
    const adapter = new WindowsAdapter({ runner, tempDir })

    await adapter.applyIpConfig({
      mode: 'static',
      iface: 'Ethernet',
      ipAddress: '10.0.10.50',
      subnetMask: '255.255.255.0',
      gateway: '10.0.10.1',
      dns: '1.1.1.1, 8.8.8.8'
    })

    expect(runner).toHaveBeenNthCalledWith(1, 'netsh', [
      'interface',
      'ip',
      'set',
      'address',
      'name=Ethernet',
      'static',
      '10.0.10.50',
      '255.255.255.0',
      '10.0.10.1'
    ])
    expect(runner).toHaveBeenNthCalledWith(2, 'netsh', [
      'interface',
      'ip',
      'set',
      'dns',
      'name=Ethernet',
      'static',
      '1.1.1.1'
    ])
    expect(runner).toHaveBeenNthCalledWith(3, 'netsh', [
      'interface',
      'ip',
      'add',
      'dns',
      'name=Ethernet',
      '8.8.8.8',
      'index=2'
    ])
  })

  it('executes dry-run and live shutdown commands safely', async () => {
    const runner = vi.fn<CommandRunner>(async () => ({ stdout: '', stderr: '' }))
    const dryAdapter = new WindowsAdapter({ runner, dryRunPower: true })
    const dryRes = await dryAdapter.powerAction('reboot')
    expect(dryRes.dryRun).toBe(true)
    expect(runner).not.toHaveBeenCalled()

    const liveAdapter = new WindowsAdapter({ runner, dryRunPower: false })
    await liveAdapter.powerAction('reboot')
    expect(runner).toHaveBeenCalledWith('shutdown', ['/r', '/t', '0'])
  })
})
