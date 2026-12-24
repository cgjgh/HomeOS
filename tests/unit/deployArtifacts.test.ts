import * as fs from 'node:fs'
import * as path from 'node:path'
import yaml from 'js-yaml'
import { describe, expect, it } from 'vitest'

const ROOT = path.resolve(__dirname, '../..')

describe('packaging & Raspberry Pi deployment artifacts', () => {
  it('defines valid electron-builder.yml with ARM64 Linux and x64 Windows targets', () => {
    const raw = fs.readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf8')
    const parsed = yaml.load(raw) as {
      appId: string
      linux: { target: Array<{ target: string; arch: string[] }> }
      win: { target: Array<{ target: string; arch: string[] }> }
    }

    expect(parsed.appId).toBe('com.homeos.kiosk')
    expect(parsed.linux.target.some((t) => t.target === 'deb' && t.arch.includes('arm64'))).toBe(true)
    expect(parsed.win.target.some((t) => t.target === 'nsis' && t.arch.includes('x64'))).toBe(true)
  })

  it('defines valid GitHub Actions CI and Release workflows', () => {
    const ci = yaml.load(fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8')) as {
      jobs: Record<string, unknown>
    }
    const release = yaml.load(
      fs.readFileSync(path.join(ROOT, '.github/workflows/release.yml'), 'utf8')
    ) as {
      jobs: {
        'build-linux-arm64': { 'runs-on': string }
        'build-windows-x64': { 'runs-on': string }
      }
    }

    expect(ci.jobs.test).toBeTruthy()
    expect(release.jobs['build-linux-arm64']['runs-on']).toBe('ubuntu-24.04-arm')
    expect(release.jobs['build-windows-x64']['runs-on']).toBe('windows-latest')
  })

  it('includes Raspberry Pi Wayland kiosk systemd service, Polkit rules, and installer', () => {
    const service = fs.readFileSync(
      path.join(ROOT, 'deploy/raspberry-pi/homeos-kiosk.service'),
      'utf8'
    )
    const rules = fs.readFileSync(
      path.join(ROOT, 'deploy/raspberry-pi/50-homeos-kiosk.rules'),
      'utf8'
    )
    const install = fs.readFileSync(path.join(ROOT, 'deploy/raspberry-pi/install.sh'), 'utf8')

    expect(service).toContain('--ozone-platform=wayland')
    expect(service).toContain('cage')
    expect(rules).toContain('org.freedesktop.NetworkManager.')
    expect(rules).toContain('org.freedesktop.login1.reboot')
    expect(rules).toContain('org.freedesktop.login1.power-off')
    expect(install).toContain('set -euo pipefail')
    expect(install).toContain('systemctl enable homeos-kiosk.service')
  })
})
