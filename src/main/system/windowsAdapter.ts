import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import * as crypto from 'node:crypto'
import {
  escapeXml,
  parseDnsList,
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

export type WindowsWlanAuth = 'open' | 'WPA2PSK' | 'WPA3SAE'

export function resolveWindowsWlanAuth(password?: string, security?: string): WindowsWlanAuth {
  if (!password) return 'open'
  if (security && /wpa3|sae/i.test(security)) return 'WPA3SAE'
  return 'WPA2PSK'
}

export function buildWindowsWlanProfileXml(input: {
  ssid: string
  password?: string
  isHidden?: boolean
  security?: string
}): string {
  const safeSsid = escapeXml(input.ssid)
  const safePassword = input.password ? escapeXml(input.password) : ''
  const auth = resolveWindowsWlanAuth(safePassword || undefined, input.security)
  const authBlock =
    auth === 'open'
      ? `<authEncryption>
                <authentication>open</authentication>
                <encryption>none</encryption>
                <useOneX>false</useOneX>
            </authEncryption>`
      : `<authEncryption>
                <authentication>${auth}</authentication>
                <encryption>AES</encryption>
                <useOneX>false</useOneX>
            </authEncryption>
            <sharedKey>
                <keyType>passPhrase</keyType>
                <protected>false</protected>
                <keyMaterial>${safePassword}</keyMaterial>
            </sharedKey>`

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

export type WindowsAudioAction =
  | { kind: 'get' }
  | { kind: 'set-volume'; percent: number }
  | { kind: 'set-muted'; muted: boolean }

export function buildWindowsAudioScript(action: WindowsAudioAction): string {
  let body: string
  if (action.kind === 'set-volume') {
    const clamped = Math.max(0, Math.min(100, Math.round(action.percent)))
    body = `[HomeOsAudio]::SetVolume(${(clamped / 100).toFixed(2)}f)`
  } else if (action.kind === 'set-muted') {
    body = `[HomeOsAudio]::SetMuted(${action.muted ? '$true' : '$false'})`
  } else {
    body = '[HomeOsAudio]::GetState()'
  }

  return `$ProgressPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator {}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int NotImpl1();
  [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  [PreserveSig] int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
}
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int _0(); int _1(); int _2(); int _3();
  [PreserveSig] int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
  int _4();
  [PreserveSig] int GetMasterVolumeLevelScalar(out float pfLevel);
  int _5(); int _6(); int _7(); int _8();
  [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
  [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
}
public static class HomeOsAudio {
  private static IAudioEndpointVolume GetVol() {
    var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
    IMMDevice dev;
    Marshal.ThrowExceptionForHR(enumerator.GetDefaultAudioEndpoint(0, 1, out dev));
    var iid = typeof(IAudioEndpointVolume).GUID;
    object o;
    Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out o));
    return (IAudioEndpointVolume)o;
  }
  public static string GetState() {
    var v = GetVol();
    float level; bool muted;
    Marshal.ThrowExceptionForHR(v.GetMasterVolumeLevelScalar(out level));
    Marshal.ThrowExceptionForHR(v.GetMute(out muted));
    return Math.Round(level * 100) + "|" + (muted ? "1" : "0");
  }
  public static string SetVolume(float level) {
    var v = GetVol();
    var ctx = Guid.Empty;
    Marshal.ThrowExceptionForHR(v.SetMasterVolumeLevelScalar(Math.Max(0f, Math.Min(1f, level)), ref ctx));
    return GetState();
  }
  public static string SetMuted(bool muted) {
    var v = GetVol();
    var ctx = Guid.Empty;
    Marshal.ThrowExceptionForHR(v.SetMute(muted, ref ctx));
    return GetState();
  }
}
"@
${body}`
}

export function encodePowerShellCommand(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64')
}

export function parseWindowsAudioOutput(stdout: string): HardwareControlsState['volume'] {
  const match = stdout.match(/(\d{1,3})\|([01])/)
  if (!match) {
    return { supported: false, percent: null, muted: false }
  }
  const percent = Math.max(0, Math.min(100, parseInt(match[1], 10)))
  return {
    supported: true,
    percent,
    muted: match[2] === '1'
  }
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
  private simulatedBrightness = 75
  private simulatedVolume = 60
  private simulatedMuted = false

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
      isHidden: input.isHidden,
      security: input.security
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

  public async getHardwareState(): Promise<HardwareControlsState> {
    if (this.dryRunPower) {
      return {
        brightness: { supported: true, percent: this.simulatedBrightness },
        ambientLight: { supported: false, lux: null },
        volume: { supported: true, percent: this.simulatedVolume, muted: this.simulatedMuted },
        blankSupported: true
      }
    }

    const [brightness, volume] = await Promise.all([
      this.readBrightnessState(),
      this.runAudioAction({ kind: 'get' })
    ])

    return {
      brightness,
      ambientLight: { supported: false, lux: null },
      volume,
      blankSupported: true
    }
  }

  private async readBrightnessState(): Promise<HardwareControlsState['brightness']> {
    try {
      const { stdout } = await this.runner('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness'
      ])
      const val = parseInt(stdout.trim(), 10)
      if (Number.isFinite(val)) {
        return { supported: true, percent: Math.max(0, Math.min(100, val)) }
      }
    } catch {
      // Desktop monitors without internal backlight report unsupported
    }
    return { supported: false, percent: null }
  }

  private async runAudioAction(action: WindowsAudioAction): Promise<HardwareControlsState['volume']> {
    try {
      const encoded = encodePowerShellCommand(buildWindowsAudioScript(action))
      const { stdout } = await this.runner('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
        encoded
      ])
      return parseWindowsAudioOutput(stdout)
    } catch {
      return { supported: false, percent: null, muted: false }
    }
  }

  public async readAmbientLight(): Promise<AmbientLightState> {
    return { supported: false, lux: null }
  }

  public async setBrightness(percent: number): Promise<HardwareControlsState> {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)))
    if (this.dryRunPower) {
      this.simulatedBrightness = clamped
      return this.getHardwareState()
    }
    try {
      await this.runner('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `$m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Select-Object -First 1; Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = ${clamped} } | Out-Null`
      ])
    } catch {
      // Ignore if monitor doesn't expose WMI backlight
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
    await this.runner('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Add-Type -TypeDefinition "using System; using System.Runtime.InteropServices; public class Disp { [DllImport(\\"user32.dll\\")] public static extern int SendMessage(int hWnd, int hMsg, int wParam, int lParam); }"; [Disp]::SendMessage(0xffff, 0x0112, 0xf170, 2) | Out-Null'
    ])
    return { dryRun: false, message: 'Display blank signal sent.' }
  }

  public async wakeScreen(): Promise<BlankScreenResult> {
    if (this.dryRunPower) {
      return {
        dryRun: true,
        message: 'Simulated screen wake (dry-run test mode).'
      }
    }
    await this.runner('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Add-Type -TypeDefinition "using System; using System.Runtime.InteropServices; public class Disp { [DllImport(\\"user32.dll\\")] public static extern int SendMessage(int hWnd, int hMsg, int wParam, int lParam); }"; [Disp]::SendMessage(0xffff, 0x0112, 0xf170, -1) | Out-Null'
    ])
    return { dryRun: false, message: 'Display wake signal sent.' }
  }

  public async setVolume(percent: number): Promise<HardwareControlsState> {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)))
    if (this.dryRunPower) {
      this.simulatedVolume = clamped
      return this.getHardwareState()
    }
    const [brightness, volume] = await Promise.all([
      this.readBrightnessState(),
      this.runAudioAction({ kind: 'set-volume', percent: clamped })
    ])
    return {
      brightness,
      ambientLight: { supported: false, lux: null },
      volume,
      blankSupported: true
    }
  }

  public async setMuted(muted: boolean): Promise<HardwareControlsState> {
    if (this.dryRunPower) {
      this.simulatedMuted = muted
      return this.getHardwareState()
    }
    const [brightness, volume] = await Promise.all([
      this.readBrightnessState(),
      this.runAudioAction({ kind: 'set-muted', muted })
    ])
    return {
      brightness,
      ambientLight: { supported: false, lux: null },
      volume,
      blankSupported: true
    }
  }
}
