import * as fs from 'node:fs'
import * as path from 'node:path'
import { protocol } from 'electron'
import { WALLPAPER_FILENAME_REGEX, WALLPAPER_MEDIA_SCHEME } from '@shared/wallpaperSchemas'

export const MAX_WALLPAPER_BYTES = 20 * 1024 * 1024

export const ALLOWED_WALLPAPER_MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif'
}

export function detectImageFormatFromBuffer(
  buf: Buffer
): { ext: string; mimeType: string } | null {
  if (buf.length < 12) return null

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: '.png', mimeType: 'image/png' }
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: '.jpg', mimeType: 'image/jpeg' }
  }

  // GIF: GIF87a or GIF89a
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    const ver = buf[4]
    if ((ver === 0x37 || ver === 0x39) && buf[5] === 0x61) {
      return { ext: '.gif', mimeType: 'image/gif' }
    }
  }

  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { ext: '.webp', mimeType: 'image/webp' }
  }

  // AVIF / HEIF ISO BMFF: ....ftyp(avif|avis|mif1)
  if (buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70) {
    const brand = buf.subarray(8, 12).toString('ascii')
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1') {
      return { ext: '.avif', mimeType: 'image/avif' }
    }
  }

  return null
}

export function resolveWallpaperFilePath(
  wallpapersDir: string,
  requestUrl: string
): { filePath: string; mimeType: string } | null {
  const pathPart = requestUrl.split('?')[0]?.split('#')[0] ?? ''
  if (
    pathPart.includes('..') ||
    pathPart.includes('\\') ||
    /%2e/i.test(pathPart) ||
    /%2f/i.test(pathPart) ||
    /%5c/i.test(pathPart)
  ) {
    return null
  }

  let parsed: URL
  try {
    parsed = new URL(requestUrl)
  } catch {
    return null
  }

  if (parsed.protocol !== `${WALLPAPER_MEDIA_SCHEME}:` || parsed.hostname !== 'wallpapers') {
    return null
  }

  const segments = parsed.pathname.split('/').filter(Boolean)
  if (segments.length !== 1) {
    return null
  }

  let fileName: string
  try {
    fileName = decodeURIComponent(segments[0])
  } catch {
    return null
  }

  if (!WALLPAPER_FILENAME_REGEX.test(fileName) || fileName.includes('..')) {
    return null
  }

  const ext = path.extname(fileName).toLowerCase()
  const mimeType = ALLOWED_WALLPAPER_MIME_BY_EXT[ext]
  if (!mimeType) {
    return null
  }

  const resolvedRoot = path.resolve(wallpapersDir)
  const resolvedPath = path.resolve(resolvedRoot, fileName)
  const relative = path.relative(resolvedRoot, resolvedPath)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    return null
  }

  return { filePath: resolvedPath, mimeType }
}

export function registerWallpaperProtocol(wallpapersDir: string): void {
  protocol.handle(WALLPAPER_MEDIA_SCHEME, async (request) => {
    const resolved = resolveWallpaperFilePath(wallpapersDir, request.url)
    if (!resolved) {
      return new Response('Forbidden', { status: 403 })
    }

    try {
      const data = await fs.promises.readFile(resolved.filePath)
      return new Response(new Uint8Array(data), {
        status: 200,
        headers: {
          'Content-Type': resolved.mimeType,
          'Cache-Control': 'no-store'
        }
      })
    } catch {
      return new Response('Not Found', { status: 404 })
    }
  })
}
