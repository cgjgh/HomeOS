import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LinuxAdapter } from '@main/system/linuxAdapter'
import {
  buildWindowsWlanProfileXml,
  parseWindowsAudioOutput,
  resolveWindowsWlanAuth,
  WindowsAdapter
} from '@main/system/windowsAdapter'
import type { CommandRunner } from '@main/system/types'

const virtualIio = vi.hoisted(() => ({
  baseDir: '',
  entries: [] as string[],
  files: new Map<string, string>()
}))

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  const existsSync: typeof actual.existsSync = (p) => {
    const key = String(p)
    if (virtualIio.baseDir && (key === virtualIio.baseDir || virtualIio.files.has(key))) {
      return true
    }
    return actual.existsSync(p)
  }
  const readdirSync = ((p: Parameters<typeof actual.readdirSync>[0], options?: unknown) => {
    if (virtualIio.baseDir && String(p) === virtualIio.baseDir) {
      return [...virtualIio.entries]
    }
    return actual.readdirSync(p, options as never)
  }) as typeof actual.readdirSync
  const readFileSync = ((p: Parameters<typeof actual.readFileSync>[0], options?: unknown) => {
    if (virtualIio.baseDir && virtualIio.files.has(String(p))) {
      return virtualIio.files.get(String(p))!
    }
    return actual.readFileSync(p, options as never)
  }) as typeof actual.readFileSync
  return {
    ...actual,
    default: { ...actual, existsSync, readdirSync, readFileSync },
    existsSync,
    readdirSync,
    readFileSync
  }
})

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

  it('controls backlight brightness, wpctl audio volume/mute, and wlopm screen blank', async () => {
    const tempBacklight = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-bl-'))
    const devDir = path.join(tempBacklight, 'rpi_backlight')
    fs.mkdirSync(devDir, { recursive: true })
    fs.writeFileSync(path.join(devDir, 'max_brightness'), '255', 'utf8')
    fs.writeFileSync(path.join(devDir, 'brightness'), '128', 'utf8')

    try {
      const runner = vi.fn<CommandRunner>(async (file, args) => {
        if (file === 'wpctl' && args[0] === 'get-volume') {
          return { stdout: 'Volume: 0.65 [MUTED]\n', stderr: '' }
        }
        return { stdout: '', stderr: '' }
      })
      const adapter = new LinuxAdapter({ runner, dryRunPower: false, backlightBaseDir: tempBacklight })

      const initial = await adapter.getHardwareState()
      expect(initial.brightness).toEqual({ supported: true, percent: 50 })
      expect(initial.volume).toEqual({ supported: true, percent: 65, muted: true })

      await adapter.setBrightness(100)
      expect(fs.readFileSync(path.join(devDir, 'brightness'), 'utf8')).toBe('255')

      await adapter.setVolume(80)
      expect(runner).toHaveBeenCalledWith('wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', '0.80'])

      await adapter.setMuted(false)
      expect(runner).toHaveBeenCalledWith('wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', '0'])

      const blankRes = await adapter.blankScreen()
      expect(blankRes.dryRun).toBe(false)
      expect(runner).toHaveBeenCalledWith('wlopm', ['--off', '*'])

      const wakeRes = await adapter.wakeScreen()
      expect(wakeRes.dryRun).toBe(false)
      expect(runner).toHaveBeenCalledWith('wlopm', ['--on', '*'])

      const dryAdapter = new LinuxAdapter({ runner: vi.fn<CommandRunner>(async () => ({ stdout: '', stderr: '' })), dryRunPower: true })
      expect((await dryAdapter.wakeScreen()).dryRun).toBe(true)

      const dpmsRunner = vi.fn<CommandRunner>(async (file) => {
        if (file === 'wlopm') throw new Error('wlopm missing')
        return { stdout: '', stderr: '' }
      })
      const dpmsAdapter = new LinuxAdapter({ runner: dpmsRunner, dryRunPower: false })
      await dpmsAdapter.wakeScreen()
      expect(dpmsRunner).toHaveBeenCalledWith('xset', ['dpms', 'force', 'on'])
    } finally {
      fs.rmSync(tempBacklight, { recursive: true, force: true })
    }
  })

  it('prefers lcd_backlight and keeps low non-zero brightness at step 1 for discrete backlights', async () => {
    const tempBacklight = fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-dm-bl-'))
    const rpiDir = path.join(tempBacklight, 'rpi_backlight')
    const lcdDir = path.join(tempBacklight, 'lcd_backlight')
    fs.mkdirSync(rpiDir, { recursive: true })
    fs.mkdirSync(lcdDir, { recursive: true })
    fs.writeFileSync(path.join(rpiDir, 'max_brightness'), '255', 'utf8')
    fs.writeFileSync(path.join(rpiDir, 'brightness'), '255', 'utf8')
    fs.writeFileSync(path.join(lcdDir, 'max_brightness'), '5', 'utf8')
    fs.writeFileSync(path.join(lcdDir, 'brightness'), '3', 'utf8')

    try {
      const runner = vi.fn<CommandRunner>(async () => ({ stdout: '', stderr: '' }))
      const adapter = new LinuxAdapter({ runner, dryRunPower: false, backlightBaseDir: tempBacklight })

      await adapter.setBrightness(5)
      expect(fs.readFileSync(path.join(lcdDir, 'brightness'), 'utf8')).toBe('1')
      expect(fs.readFileSync(path.join(rpiDir, 'brightness'), 'utf8')).toBe('255')

      await adapter.setBrightness(0)
      expect(fs.readFileSync(path.join(lcdDir, 'brightness'), 'utf8')).toBe('0')

      await adapter.setBrightness(100)
      expect(fs.readFileSync(path.join(lcdDir, 'brightness'), 'utf8')).toBe('5')
    } finally {
      fs.rmSync(tempBacklight, { recursive: true, force: true })
    }
  })

  it('reads ambient light sensor from IIO input, raw+scale, or falls back to unsupported', async () => {
    const runner = vi.fn<CommandRunner>(async () => ({ stdout: '', stderr: '' }))
    const missingAdapter = new LinuxAdapter({
      runner,
      iioBaseDir: path.join(os.tmpdir(), 'homeos-iio-does-not-exist')
    })
    expect(await missingAdapter.readAmbientLight()).toEqual({ supported: false, lux: null })

    const fakeIioDir = '/fake/sys/bus/iio/devices'
    virtualIio.baseDir = fakeIioDir
    virtualIio.entries = ['iio:device0']
    virtualIio.files.set(path.join(fakeIioDir, 'iio:device0', 'in_illuminance_input'), '142.6\n')

    try {
      const inputAdapter = new LinuxAdapter({ runner, iioBaseDir: fakeIioDir })
      expect(await inputAdapter.readAmbientLight()).toEqual({ supported: true, lux: 143 })

      virtualIio.files.clear()
      virtualIio.files.set(path.join(fakeIioDir, 'iio:device0', 'in_illuminance_raw'), '200\n')
      virtualIio.files.set(path.join(fakeIioDir, 'iio:device0', 'in_illuminance_scale'), '0.25\n')
      expect(await inputAdapter.readAmbientLight()).toEqual({ supported: true, lux: 50 })

      const hwState = await inputAdapter.getHardwareState()
      expect(hwState.ambientLight).toEqual({ supported: true, lux: 50 })
    } finally {
      virtualIio.baseDir = ''
      virtualIio.entries = []
      virtualIio.files.clear()
    }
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

    expect(resolveWindowsWlanAuth('secret', 'WPA3-Personal')).toBe('WPA3SAE')
    expect(resolveWindowsWlanAuth('secret', 'WPA2')).toBe('WPA2PSK')
    expect(resolveWindowsWlanAuth(undefined, 'WPA3')).toBe('open')

    const wpa3Xml = buildWindowsWlanProfileXml({
      ssid: 'ModernNet',
      password: 'secret',
      security: 'WPA3-Personal (SAE)'
    })
    expect(wpa3Xml).toContain('<authentication>WPA3SAE</authentication>')
    expect(wpa3Xml).toContain('<encryption>AES</encryption>')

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

  it('supports dry-run hardware controls without invoking PowerShell', async () => {
    const runner = vi.fn<CommandRunner>(async () => ({ stdout: '', stderr: '' }))
    const dryAdapter = new WindowsAdapter({ runner, dryRunPower: true })

    await dryAdapter.setBrightness(40)
    await dryAdapter.setVolume(55)
    await dryAdapter.setMuted(true)
    const state = await dryAdapter.getHardwareState()
    expect(state.brightness.percent).toBe(40)
    expect(state.volume).toEqual({ supported: true, percent: 55, muted: true })
    expect((await dryAdapter.blankScreen()).dryRun).toBe(true)
    expect((await dryAdapter.wakeScreen()).dryRun).toBe(true)
    expect(runner).not.toHaveBeenCalled()
  })

  it('parses Windows Core Audio output and controls live volume/mute via EncodedCommand', async () => {
    expect(parseWindowsAudioOutput('48|0\n')).toEqual({ supported: true, percent: 48, muted: false })
    expect(parseWindowsAudioOutput('CLIXML\n100|1\r\n')).toEqual({
      supported: true,
      percent: 100,
      muted: true
    })
    expect(parseWindowsAudioOutput('nope')).toEqual({
      supported: false,
      percent: null,
      muted: false
    })

    const runner = vi.fn<CommandRunner>(async (_file, args) => {
      if (args.includes('-EncodedCommand')) {
        return { stdout: '62|1\r\n', stderr: '' }
      }
      return { stdout: '75\r\n', stderr: '' }
    })
    const liveAdapter = new WindowsAdapter({ runner, dryRunPower: false })
    const state = await liveAdapter.getHardwareState()
    expect(state.brightness).toEqual({ supported: true, percent: 75 })
    expect(state.volume).toEqual({ supported: true, percent: 62, muted: true })

    await liveAdapter.setVolume(40)
    await liveAdapter.setMuted(false)
    await liveAdapter.wakeScreen()
    expect(
      runner.mock.calls.some((call) => call[0] === 'powershell.exe' && call[1].includes('-EncodedCommand'))
    ).toBe(true)
    expect(
      runner.mock.calls.some((call) => call[0] === 'powershell.exe' && call[1].some((a) => a.includes('0xf170, -1')))
    ).toBe(true)

    const failingRunner = vi.fn<CommandRunner>(async () => {
      throw new Error('COM unavailable')
    })
    const fallbackAdapter = new WindowsAdapter({ runner: failingRunner, dryRunPower: false })
    const fallbackState = await fallbackAdapter.getHardwareState()
    expect(fallbackState.volume).toEqual({ supported: false, percent: null, muted: false })
  })
})
