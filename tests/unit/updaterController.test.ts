import { describe, expect, it, vi } from 'vitest'
import {
  UpdaterController,
  stripHtmlReleaseNotes,
  type UpdaterBackend
} from '@main/updater/updaterController'
import type { UpdaterState } from '@shared/updaterSchemas'

function createFakeUpdaterBackend() {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>()
  const backend: UpdaterBackend & { emit: (event: string, ...args: unknown[]) => void } = {
    autoDownload: true,
    autoInstallOnAppQuit: false,
    checkForUpdates: vi.fn(async () => undefined),
    downloadUpdate: vi.fn(async () => undefined),
    quitAndInstall: vi.fn(),
    on: (event, listener) => {
      const list = listeners.get(event) ?? []
      list.push(listener as (...args: unknown[]) => void)
      listeners.set(event, list)
    },
    emit: (event, ...args) => {
      for (const fn of listeners.get(event) ?? []) {
        fn(...args)
      }
    }
  }
  return backend
}

describe('UpdaterController', () => {
  it('reports unsupported cleanly when unpackaged', async () => {
    const controller = new UpdaterController({
      currentVersion: '0.1.0',
      isPackaged: false
    })

    expect(controller.getState()).toMatchObject({
      status: 'unsupported',
      currentVersion: '0.1.0',
      canAutoInstall: false
    })
    const checked = await controller.checkForUpdates()
    expect(checked.status).toBe('unsupported')
    controller.installUpdate()
  })

  it('transitions through available -> downloading -> downloaded -> install', async () => {
    const backend = createFakeUpdaterBackend()
    const events: UpdaterState[] = []
    const controller = new UpdaterController({
      currentVersion: '0.1.0',
      isPackaged: true,
      platform: 'win32',
      backend,
      onStateChanged: (s) => events.push(s)
    })

    expect(backend.autoDownload).toBe(false)
    expect(backend.autoInstallOnAppQuit).toBe(true)

    await controller.checkForUpdates()
    expect(backend.checkForUpdates).toHaveBeenCalledTimes(1)

    backend.emit('update-available', { version: '0.2.0', releaseNotes: 'Bug fixes' })
    expect(controller.getState().status).toBe('available')
    expect(controller.getState().availableVersion).toBe('0.2.0')

    // Install ignored before download completes
    controller.installUpdate()
    expect(backend.quitAndInstall).not.toHaveBeenCalled()

    await controller.downloadUpdate()
    expect(backend.downloadUpdate).toHaveBeenCalledTimes(1)

    backend.emit('download-progress', { percent: 142.8 })
    expect(controller.getState().downloadPercent).toBe(100)

    backend.emit('update-downloaded', { version: '0.2.0' })
    expect(controller.getState().status).toBe('downloaded')

    controller.installUpdate()
    expect(backend.quitAndInstall).toHaveBeenCalledWith(false, true)
    expect(events.length).toBeGreaterThanOrEqual(4)
  })

  it('disables auto-install on Linux .deb, enables on AppImage, attaches token header, and runs periodic checks', async () => {
    vi.useFakeTimers()
    try {
      const debBackend = createFakeUpdaterBackend()
      const debController = new UpdaterController({
        currentVersion: '0.1.0',
        isPackaged: true,
        platform: 'linux',
        isAppImage: false,
        allowPrerelease: true,
        updateToken: 'secret-token',
        backend: debBackend
      })
      expect(debController.getState().canAutoInstall).toBe(false)
      expect(debBackend.allowPrerelease).toBe(true)
      expect(debBackend.requestHeaders?.Authorization).toBe('token secret-token')

      debController.setAllowPrerelease(false)
      expect(debBackend.allowPrerelease).toBe(false)

      const appImageBackend = createFakeUpdaterBackend()
      const appImageController = new UpdaterController({
        currentVersion: '0.1.0',
        isPackaged: true,
        platform: 'linux',
        isAppImage: true,
        backend: appImageBackend
      })
      expect(appImageController.getState().canAutoInstall).toBe(true)

      appImageController.startPeriodicChecks(60_000, 10_000)
      await vi.advanceTimersByTimeAsync(10_000)
      expect(appImageBackend.checkForUpdates).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(60_000)
      expect(appImageBackend.checkForUpdates).toHaveBeenCalledTimes(2)
      appImageController.dispose()
    } finally {
      vi.useRealTimers()
    }
  })

  it('handles not-available and error events gracefully', async () => {
    const backend = createFakeUpdaterBackend()
    const controller = new UpdaterController({
      currentVersion: '0.1.0',
      isPackaged: true,
      backend
    })

    backend.emit('update-not-available', { version: '0.1.0' })
    expect(controller.getState().status).toBe('not-available')

    vi.mocked(backend.checkForUpdates).mockRejectedValueOnce(new Error('Network offline'))
    const errState = await controller.checkForUpdates()
    expect(errState.status).toBe('error')
    expect(errState.error).toBe('Network offline')
  })

  it('strips HTML tags and decodes entities in release notes', () => {
    const html =
      '<p><strong>Full Changelog</strong>: <a class="commit-link" href="https://github.com/cgjgh/HomeOS/compare/v0.1.0...v0.1.1"><tt>v0.1.0...v0.1.1</tt></a></p>'
    expect(stripHtmlReleaseNotes(html)).toBe('Full Changelog: v0.1.0...v0.1.1')

    const listHtml =
      '<h3>Highlights</h3><ul><li>Fix A &amp; B</li><li>Fix &quot;quotes&quot; &amp;lt;tag&amp;gt;</li></ul><br/>'
    expect(stripHtmlReleaseNotes(listHtml)).toBe(
      'Highlights\n- Fix A & B\n- Fix "quotes" &lt;tag&gt;'
    )

    const backend = createFakeUpdaterBackend()
    const controller = new UpdaterController({
      currentVersion: '0.1.0',
      isPackaged: true,
      platform: 'win32',
      backend
    })

    backend.emit('update-available', { version: '0.1.2', releaseNotes: html })
    expect(controller.getState().releaseNotes).toBe('Full Changelog: v0.1.0...v0.1.1')

    backend.emit('update-available', { version: '0.1.2', releaseNotes: '<p>   </p>' })
    expect(controller.getState().releaseNotes).toBeUndefined()
  })
})
