import * as path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  detectImageFormatFromBuffer,
  resolveWallpaperFilePath
} from '@main/wallpaper/wallpaperProtocol'

describe('wallpaperProtocol', () => {
  it('detects supported raster image formats from magic bytes', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
    expect(detectImageFormatFromBuffer(png)).toEqual({ ext: '.png', mimeType: 'image/png' })

    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(detectImageFormatFromBuffer(jpg)).toEqual({ ext: '.jpg', mimeType: 'image/jpeg' })

    const gif = Buffer.from('GIF89a000000', 'ascii')
    expect(detectImageFormatFromBuffer(gif)).toEqual({ ext: '.gif', mimeType: 'image/gif' })

    const webp = Buffer.from('RIFF\x00\x00\x00\x00WEBP', 'latin1')
    expect(detectImageFormatFromBuffer(webp)).toEqual({ ext: '.webp', mimeType: 'image/webp' })

    const avif = Buffer.from('\x00\x00\x00\x1cftypavif\x00\x00\x00\x00', 'latin1')
    expect(detectImageFormatFromBuffer(avif)).toEqual({ ext: '.avif', mimeType: 'image/avif' })
  })

  it('rejects SVG, plain text, and truncated buffers', () => {
    expect(detectImageFormatFromBuffer(Buffer.from('<svg></svg>', 'utf8'))).toBeNull()
    expect(detectImageFormatFromBuffer(Buffer.from('hello world!!!', 'utf8'))).toBeNull()
    expect(detectImageFormatFromBuffer(Buffer.from([0x89, 0x50, 0x4e]))).toBeNull()
  })

  it('resolves valid single-segment wallpaper URLs strictly inside wallpapersDir', () => {
    const dir = path.resolve('/tmp/homeos/wallpapers')
    expect(resolveWallpaperFilePath(dir, 'homeos-media://wallpapers/local-123.png')).toEqual({
      filePath: path.join(dir, 'local-123.png'),
      mimeType: 'image/png'
    })

    expect(
      resolveWallpaperFilePath(dir, 'homeos-media://wallpapers/online-hs.webp?v=2026')
    ).toEqual({
      filePath: path.join(dir, 'online-hs.webp'),
      mimeType: 'image/webp'
    })
  })

  it('blocks traversal, wrong scheme/host, nested paths, and SVG extensions', () => {
    const dir = path.resolve('/tmp/homeos/wallpapers')
    expect(resolveWallpaperFilePath(dir, 'file:///tmp/homeos/wallpapers/a.png')).toBeNull()
    expect(resolveWallpaperFilePath(dir, 'homeos-media://other/a.png')).toBeNull()
    expect(resolveWallpaperFilePath(dir, 'homeos-media://wallpapers/../secret.png')).toBeNull()
    expect(resolveWallpaperFilePath(dir, 'homeos-media://wallpapers/%2e%2e%2fsecret.png')).toBeNull()
    expect(resolveWallpaperFilePath(dir, 'homeos-media://wallpapers/sub/a.png')).toBeNull()
    expect(resolveWallpaperFilePath(dir, 'homeos-media://wallpapers/xss.svg')).toBeNull()
    expect(resolveWallpaperFilePath(dir, 'not a url')).toBeNull()
  })
})
