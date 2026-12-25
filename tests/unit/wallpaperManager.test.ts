import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWallpaperManager } from '@main/wallpaper/wallpaperManager'

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82
])

function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'homeos-wall-'))
}

describe('WallpaperManager', () => {
  let tmpDir: string

  beforeEach(() => {
    tmpDir = createTempDir()
  })

  afterEach(() => {
    vi.useRealTimers()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  it('imports and deletes local raster images and rejects non-images', () => {
    const srcPng = path.join(tmpDir, 'sample.png')
    fs.writeFileSync(srcPng, PNG_BYTES)

    const srcSvg = path.join(tmpDir, 'bad.svg')
    fs.writeFileSync(srcSvg, '<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8')

    const manager = createWallpaperManager(tmpDir, { isTestMode: true })
    manager.load()

    expect(() => manager.importLocalImage(srcSvg, 'homescreen')).toThrow(/not a supported raster image/i)

    const imported = manager.importLocalImage(srcPng, 'homescreen')
    expect(imported.state.homescreen.mode).toBe('local')
    expect(imported.state.homescreen.localId).toBe(imported.entry.id)
    expect(imported.state.homescreen.resolvedUrl).toContain('homeos-media://wallpapers/')
    expect(imported.state.library).toHaveLength(1)

    const afterDelete = manager.deleteLocalImage(imported.entry.id)
    expect(afterDelete.library).toHaveLength(0)
    expect(afterDelete.homescreen.mode).toBe('none')
    expect(afterDelete.homescreen.localId).toBeNull()
    expect(afterDelete.homescreen.resolvedUrl).toBeNull()
  })

  it('fetches Bing daily wallpaper and preserves cached image when refresh fails', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            images: [{ urlbase: '/th?id=OHR.Test', copyright: 'Test Mountain (Bing)' }]
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array(PNG_BYTES), {
          status: 200,
          headers: { 'content-type': 'image/png' }
        })
      )
      .mockRejectedValueOnce(new Error('Network offline'))

    const manager = createWallpaperManager(tmpDir, {
      isTestMode: true,
      fetchFn: fetchMock
    })
    manager.load()
    manager.updateSlot({ target: 'homescreen', mode: 'online', onlineProvider: 'bing' })

    const updated = await manager.refreshOnline('homescreen')
    expect(updated.homescreen.resolvedUrl).toContain('homeos-media://wallpapers/online-homescreen-')
    expect(updated.homescreen.attribution).toBe('Test Mountain (Bing)')
    expect(updated.homescreen.lastError).toBeNull()

    const cachedFile = updated.homescreen.cachedFileName
    const failed = await manager.refreshOnline('homescreen')
    expect(failed.homescreen.cachedFileName).toBe(cachedFile)
    expect(failed.homescreen.resolvedUrl).toBe(updated.homescreen.resolvedUrl)
    expect(failed.homescreen.lastError).toMatch(/network offline/i)
  })

  it('supports Picsum, Wikimedia, and Custom JSON Feed online sources', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      if (url.includes('picsum.photos/v2/list')) {
        return new Response(
          JSON.stringify([{ id: '42', author: 'Jane', width: 1920, height: 1080 }]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      if (url.includes('commons.wikimedia.org')) {
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                '1': {
                  title: 'File:Glacier.jpg',
                  imageinfo: [
                    {
                      thumburl: 'https://upload.wikimedia.org/glacier.jpg',
                      extmetadata: {
                        ImageDescription: { value: '<b>Alpine Glacier</b>' },
                        Artist: { value: 'John Doe' }
                      }
                    }
                  ]
                }
              }
            }
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      if (url === 'https://example.com/feed.json') {
        return new Response(
          JSON.stringify({ url: 'https://example.com/photo.png', attribution: 'Custom Feed' }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      return new Response(new Uint8Array(PNG_BYTES), {
        status: 200,
        headers: { 'content-type': 'image/png' }
      })
    })

    const manager = createWallpaperManager(tmpDir, { isTestMode: true, fetchFn: fetchMock })
    manager.load()

    manager.updateSlot({ target: 'homescreen', mode: 'online', onlineProvider: 'picsum' })
    const picsumState = await manager.refreshOnline('homescreen')
    expect(picsumState.homescreen.attribution).toBe('Photo by Jane (Picsum)')
    expect(picsumState.homescreen.resolvedUrl).toBeTruthy()

    manager.updateSlot({ target: 'lockscreen', mode: 'online', onlineProvider: 'wikimedia' })
    const wikiState = await manager.refreshOnline('lockscreen')
    expect(wikiState.lockscreen.attribution).toBe('Alpine Glacier — John Doe')

    manager.updateSlot({
      target: 'homescreen',
      mode: 'online',
      onlineProvider: 'custom-url',
      customUrl: 'https://example.com/feed.json'
    })
    const customState = await manager.refreshOnline('homescreen')
    expect(customState.homescreen.attribution).toBe('Custom Feed')
    expect(customState.homescreen.lastError).toBeNull()
  })

  it('schedules auto-update timers and backs off cleanly on failure', async () => {
    vi.useFakeTimers()
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(new Uint8Array(PNG_BYTES), {
          status: 200,
          headers: { 'content-type': 'image/png' }
        })
      )
      .mockRejectedValueOnce(new Error('offline'))

    const manager = createWallpaperManager(tmpDir, {
      isTestMode: false,
      fetchFn: fetchMock
    })
    manager.load()
    manager.updateSlot({
      target: 'homescreen',
      mode: 'online',
      onlineProvider: 'custom-url',
      customUrl: 'https://example.com/image.png',
      refreshInterval: '15m'
    })

    // First auto-refresh fires after 5s
    await vi.advanceTimersByTimeAsync(5_100)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(manager.getPublicState().homescreen.lastError).toBeNull()

    // Next auto-refresh fires after 15m
    await vi.advanceTimersByTimeAsync(15 * 60 * 1000 + 100)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(manager.getPublicState().homescreen.lastError).toMatch(/offline/i)

    // Dispose clears pending backoff timer
    manager.dispose()
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('exports local assets and restores valid bundled wallpapers while rejecting unsafe or invalid entries', () => {
    const srcDir = path.join(tmpDir, 'src')
    const dstDir = path.join(tmpDir, 'dst')
    fs.mkdirSync(srcDir, { recursive: true })
    fs.mkdirSync(dstDir, { recursive: true })

    const srcPng = path.join(srcDir, 'sample.png')
    fs.writeFileSync(srcPng, PNG_BYTES)

    const srcManager = createWallpaperManager(srcDir, { isTestMode: true })
    srcManager.load()
    const imported = srcManager.importLocalImage(srcPng, 'homescreen')
    const config = srcManager.getConfig()
    const assets = srcManager.exportLocalAssets()

    expect(assets).toHaveLength(1)
    expect(assets[0].fileName).toBe(imported.entry.fileName)

    const dstManager = createWallpaperManager(dstDir, { isTestMode: true })
    dstManager.load()
    const restored = dstManager.importBundledConfig(
      {
        ...config,
        library: [
          ...config.library,
          {
            id: 'missing-entry',
            name: 'Missing',
            fileName: 'missing.png',
            mimeType: 'image/png',
            sizeBytes: 10,
            addedAt: new Date().toISOString()
          }
        ]
      },
      [
        ...assets,
        {
          fileName: '../escape.png',
          mimeType: 'image/png',
          dataBase64: PNG_BYTES.toString('base64')
        },
        {
          fileName: 'not-an-image.png',
          mimeType: 'image/png',
          dataBase64: Buffer.from('hello world').toString('base64')
        }
      ]
    )

    expect(restored.importedWallpapers).toBe(1)
    expect(restored.state.library).toHaveLength(1)
    expect(restored.state.homescreen.resolvedUrl).toContain(imported.entry.fileName)
    expect(fs.existsSync(path.join(dstDir, 'escape.png'))).toBe(false)
    expect(fs.existsSync(path.join(dstDir, 'wallpapers', 'not-an-image.png'))).toBe(false)
  })

  it('persists custom gradient and vignette settings and fetches NASA space imagery', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      if (url.includes('images-api.nasa.gov/search')) {
        return new Response(
          JSON.stringify({
            collection: {
              items: [
                {
                  href: 'https://images-assets.nasa.gov/image/JWST-001/collection.json',
                  data: [{ title: 'Carina Nebula Cliffs', nasa_id: 'JWST-001' }],
                  links: [{ href: 'https://images-assets.nasa.gov/image/JWST-001/JWST-001~thumb.jpg', render: 'image' }]
                }
              ]
            }
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      if (url.endsWith('collection.json')) {
        return new Response(
          JSON.stringify([
            'https://images-assets.nasa.gov/image/JWST-001/JWST-001~thumb.jpg',
            'https://images-assets.nasa.gov/image/JWST-001/JWST-001~large.jpg'
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      return new Response(new Uint8Array(PNG_BYTES), {
        status: 200,
        headers: { 'content-type': 'image/png' }
      })
    })

    const manager = createWallpaperManager(tmpDir, { isTestMode: true, fetchFn: fetchMock })
    manager.load()

    const gradState = manager.updateSlot({
      target: 'homescreen',
      mode: 'gradient',
      gradient: {
        colors: ['#0f0721', '#5b21b6', '#c026d3'],
        angle: 160,
        style: 'linear',
        animated: true
      },
      vignette: true
    })
    expect(gradState.homescreen.mode).toBe('gradient')
    expect(gradState.homescreen.vignette).toBe(true)
    expect(gradState.homescreen.gradient).toEqual({
      colors: ['#0f0721', '#5b21b6', '#c026d3'],
      angle: 160,
      style: 'linear',
      animated: true
    })

    // Confirm persistence across reload
    const reloaded = createWallpaperManager(tmpDir, { isTestMode: true, fetchFn: fetchMock })
    const loadedState = reloaded.load()
    expect(loadedState.homescreen.mode).toBe('gradient')
    expect(loadedState.homescreen.vignette).toBe(true)
    expect(loadedState.homescreen.gradient.animated).toBe(true)

    reloaded.updateSlot({ target: 'lockscreen', mode: 'online', onlineProvider: 'nasa' })
    const nasaState = await reloaded.refreshOnline('lockscreen')
    expect(nasaState.lockscreen.attribution).toBe('Carina Nebula Cliffs — NASA')
    expect(nasaState.lockscreen.sourceUrl).toBe(
      'https://images-assets.nasa.gov/image/JWST-001/JWST-001~large.jpg'
    )
    expect(nasaState.lockscreen.lastError).toBeNull()
  })
})
