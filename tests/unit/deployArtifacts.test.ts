import * as fs from 'node:fs'
import * as path from 'node:path'
import yaml from 'js-yaml'
import { describe, expect, it } from 'vitest'

const ROOT = path.resolve(__dirname, '../..')

describe('packaging & Raspberry Pi deployment artifacts', () => {
  it('defines valid electron-builder.yml with ARM64 Linux and x64 Windows targets and icons', () => {
    const raw = fs.readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf8')
    const parsed = yaml.load(raw) as {
      appId: string
      linux: { icon?: string; target: Array<{ target: string; arch: string[] }> }
      win: { icon?: string; target: Array<{ target: string; arch: string[] }> }
      nsis?: { artifactName?: string }
      portable?: { artifactName?: string }
    }

    expect(parsed.appId).toBe('com.homeos.kiosk')
    expect(parsed.linux.icon).toBe('build/icon.png')
    expect(parsed.win.icon).toBe('build/icon.ico')
    expect(parsed.linux.target.some((t) => t.target === 'deb' && t.arch.includes('arm64'))).toBe(true)
    expect(parsed.win.target.some((t) => t.target === 'nsis' && t.arch.includes('x64'))).toBe(true)
    expect(parsed.nsis?.artifactName).toBeTruthy()
    expect(parsed.nsis?.artifactName).not.toMatch(/\s/)
    expect(parsed.portable?.artifactName).toBeTruthy()
    expect(parsed.portable?.artifactName).not.toMatch(/\s/)

    for (const file of ['build/icon.svg', 'build/icon.png', 'build/icon.ico']) {
      const stat = fs.statSync(path.join(ROOT, file))
      expect(stat.size).toBeGreaterThan(100)
    }
  })

  it('defines valid GitHub Actions CI and Release workflows', () => {
    const rawCi = fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8')
    const ci = yaml.load(rawCi) as {
      jobs: Record<string, unknown>
    }
    const rawRelease = fs.readFileSync(path.join(ROOT, '.github/workflows/release.yml'), 'utf8')
    const release = yaml.load(rawRelease) as {
      jobs: {
        'build-linux-arm64': { 'runs-on': string }
        'build-windows-x64': { 'runs-on': string }
      }
    }

    expect(ci.jobs.test).toBeTruthy()
    expect(release.jobs['build-linux-arm64']['runs-on']).toBe('ubuntu-24.04-arm')
    expect(release.jobs['build-windows-x64']['runs-on']).toBe('windows-latest')
    expect(rawRelease).toContain('verify:')
    expect(rawRelease).toContain('publish-release:')
    expect(rawRelease).toContain('Verify update metadata matches artifact filenames')
    expect(rawRelease).toContain('softprops/action-gh-release@v3')
    expect(rawRelease).toContain('actions/checkout@v7')
    expect(rawRelease).toContain('actions/setup-node@v7')
    expect(rawRelease).toContain('actions/upload-artifact@v7')
    expect(rawRelease).toContain('actions/download-artifact@v8')
    expect(rawRelease).toContain('workflow_dispatch:')

    expect(rawCi).toContain('actions/checkout@v7')
    expect(rawCi).toContain('actions/setup-node@v7')
    for (const content of [rawCi, rawRelease]) {
      expect(content).not.toMatch(/actions\/(?:checkout|setup-node|upload-artifact|download-artifact)@v4\b/)
      expect(content).not.toContain('softprops/action-gh-release@v2')
    }
  })

  it('includes Raspberry Pi Wayland kiosk systemd services, reTerminal DM profile, rules, and installer', () => {
    const service = fs.readFileSync(
      path.join(ROOT, 'deploy/raspberry-pi/homeos-kiosk.service'),
      'utf8'
    )
    const labwcService = fs.readFileSync(
      path.join(ROOT, 'deploy/raspberry-pi/homeos-kiosk-labwc.service'),
      'utf8'
    )
    const sessionScript = fs.readFileSync(
      path.join(ROOT, 'deploy/raspberry-pi/homeos-kiosk-session.sh'),
      'utf8'
    )
    const kioskEnv = fs.readFileSync(
      path.join(ROOT, 'deploy/raspberry-pi/kiosk.env'),
      'utf8'
    )
    const journaldConf = fs.readFileSync(
      path.join(ROOT, 'deploy/raspberry-pi/journald-homeos.conf'),
      'utf8'
    )
    const rules = fs.readFileSync(
      path.join(ROOT, 'deploy/raspberry-pi/50-homeos-kiosk.rules'),
      'utf8'
    )
    const backlightRules = fs.readFileSync(
      path.join(ROOT, 'deploy/raspberry-pi/99-homeos-backlight.rules'),
      'utf8'
    )
    const install = fs.readFileSync(path.join(ROOT, 'deploy/raspberry-pi/install.sh'), 'utf8')

    expect(service).toContain('--ozone-platform=wayland')
    expect(service).toContain('cage')
    expect(service).toContain('EnvironmentFile=-/etc/homeos/kiosk.env')
    expect(labwcService).toContain('/usr/local/bin/homeos-kiosk-session')
    expect(labwcService).toContain('EnvironmentFile=-/etc/homeos/kiosk.env')
    expect(sessionScript).toContain('wlr-randr')
    expect(sessionScript).toContain('mapToOutput')
    expect(sessionScript).toContain('set -a')
    expect(kioskEnv).toContain('HOMEOS_ROTATION=auto')
    expect(kioskEnv).toContain('HOMEOS_LOW_MEMORY=auto')
    expect(journaldConf).toContain('Storage=volatile')
    expect(rules).toContain('org.freedesktop.NetworkManager.')
    expect(rules).toContain('org.freedesktop.login1.reboot')
    expect(rules).toContain('org.freedesktop.login1.power-off')
    expect(backlightRules).toContain('SUBSYSTEM=="backlight"')
    expect(install).toContain('99-homeos-backlight.rules')
    expect(install).toContain('set -euo pipefail')
    expect(install).toContain('systemctl enable "${SERVICE_NAME}"')
    expect(install).toContain('reterminal-dm')
    expect(install).toContain('--install-drivers')
    expect(install).toContain('--reduce-writes')
    expect(install).toContain('seeed-linux-dtoverlays')
    expect(install).toContain('reTerminal-DM')
  })
})
