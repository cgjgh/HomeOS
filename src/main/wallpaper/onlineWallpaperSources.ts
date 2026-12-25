import {
  validateCustomWallpaperUrl,
  type OnlineWallpaperProvider
} from '@shared/wallpaperSchemas'
import { detectImageFormatFromBuffer, MAX_WALLPAPER_BYTES } from './wallpaperProtocol'

export interface OnlineWallpaperResult {
  buffer: Buffer
  ext: string
  mimeType: string
  attribution: string | null
  sourceUrl: string
}

export interface FetchOnlineWallpaperOptions {
  provider: OnlineWallpaperProvider
  customUrl?: string
  previousSourceUrl?: string | null
  fetchFn?: typeof fetch
  timeoutMs?: number
}

const DEFAULT_TIMEOUT_MS = 15_000
const MAX_JSON_BYTES = 1 * 1024 * 1024
const USER_AGENT = 'HomeOS-Kiosk/1.0'

function assertHttpUrl(rawUrl: string): string {
  const checked = validateCustomWallpaperUrl(rawUrl)
  if (!checked.valid || !checked.normalizedUrl) {
    throw new Error(checked.error ?? 'Invalid wallpaper URL.')
  }
  return checked.normalizedUrl
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

async function readResponseBytesWithLimit(response: Response, maxBytes: number): Promise<Buffer> {
  const declaredLength = response.headers.get('content-length')
  if (declaredLength) {
    const parsedLength = Number(declaredLength)
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      throw new Error(`Image exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`)
    }
  }

  if (!response.body) {
    const arrayBuf = await response.arrayBuffer()
    if (arrayBuf.byteLength > maxBytes) {
      throw new Error(`Image exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`)
    }
    return Buffer.from(arrayBuf)
  }

  const reader = response.body.getReader()
  const chunks: Buffer[] = []
  let total = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined)
        throw new Error(
          `Image exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`
        )
      }
      chunks.push(Buffer.from(value))
    }
  } finally {
    reader.releaseLock()
  }

  return Buffer.concat(chunks, total)
}

async function fetchWithTimeout(
  url: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
  accept: string
): Promise<Response> {
  const safeUrl = assertHttpUrl(url)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchFn(safeUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: accept
      }
    })
    return response
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Request timed out while fetching wallpaper.')
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

async function fetchJsonWithTimeout(
  url: string,
  fetchFn: typeof fetch,
  timeoutMs: number
): Promise<unknown> {
  const response = await fetchWithTimeout(url, fetchFn, timeoutMs, 'application/json')
  if (!response.ok) {
    throw new Error(`Wallpaper source returned HTTP ${response.status}.`)
  }
  const bytes = await readResponseBytesWithLimit(response, MAX_JSON_BYTES)
  try {
    return JSON.parse(bytes.toString('utf8'))
  } catch {
    throw new Error('Wallpaper feed did not return valid JSON.')
  }
}

async function downloadImageBuffer(
  url: string,
  fetchFn: typeof fetch,
  timeoutMs: number
): Promise<{ buffer: Buffer; ext: string; mimeType: string; finalUrl: string }> {
  const response = await fetchWithTimeout(url, fetchFn, timeoutMs, 'image/*,*/*;q=0.8')
  if (!response.ok) {
    throw new Error(`Failed to download wallpaper image (HTTP ${response.status}).`)
  }
  const buffer = await readResponseBytesWithLimit(response, MAX_WALLPAPER_BYTES)
  const format = detectImageFormatFromBuffer(buffer)
  if (!format) {
    throw new Error('Downloaded file is not a supported raster image (PNG, JPEG, WebP, GIF, or AVIF).')
  }
  return {
    buffer,
    ext: format.ext,
    mimeType: format.mimeType,
    finalUrl: response.url || url
  }
}

function extractUrlFromObject(candidate: unknown): { url: string; attribution: string | null } | null {
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim()
    return trimmed ? { url: trimmed, attribution: null } : null
  }
  if (!candidate || typeof candidate !== 'object') return null

  const obj = candidate as Record<string, unknown>
  const urlField = obj.url ?? obj.imageUrl ?? obj.image ?? obj.src
  if (typeof urlField !== 'string' || !urlField.trim()) return null

  const attrField = obj.attribution ?? obj.title ?? obj.copyright ?? obj.caption ?? obj.author
  const attribution = typeof attrField === 'string' && attrField.trim() ? attrField.trim() : null
  return { url: urlField.trim(), attribution }
}

async function fetchBingWallpaper(
  fetchFn: typeof fetch,
  timeoutMs: number,
  previousSourceUrl?: string | null
): Promise<OnlineWallpaperResult> {
  const feedUrl = 'https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=8&mkt=en-US'
  const payload = (await fetchJsonWithTimeout(feedUrl, fetchFn, timeoutMs)) as {
    images?: Array<{ urlbase?: string; url?: string; copyright?: string; title?: string }>
  }

  const images = Array.isArray(payload?.images) ? payload.images : []
  if (images.length === 0) {
    throw new Error('Bing wallpaper feed returned no images.')
  }

  const buildCandidateUrl = (entry: { urlbase?: string; url?: string }): string | null => {
    const rel = entry.urlbase ? `${entry.urlbase}_1920x1080.jpg` : entry.url
    if (!rel) return null
    return rel.startsWith('http') ? rel : `https://www.bing.com${rel}`
  }

  const candidates = images
    .map((entry) => {
      const candidateUrl = buildCandidateUrl(entry)
      if (!candidateUrl) return null
      return {
        url: candidateUrl,
        attribution: entry.copyright?.trim() || entry.title?.trim() || 'Bing Daily Wallpaper'
      }
    })
    .filter((item): item is { url: string; attribution: string } => item !== null)

  if (candidates.length === 0) {
    throw new Error('Bing wallpaper feed did not contain a usable image URL.')
  }

  const selected =
    candidates.find((item) => item.url !== previousSourceUrl) ?? candidates[0]

  const downloaded = await downloadImageBuffer(selected.url, fetchFn, timeoutMs)
  return {
    buffer: downloaded.buffer,
    ext: downloaded.ext,
    mimeType: downloaded.mimeType,
    attribution: selected.attribution,
    sourceUrl: selected.url
  }
}

async function fetchPicsumWallpaper(
  fetchFn: typeof fetch,
  timeoutMs: number,
  previousSourceUrl?: string | null
): Promise<OnlineWallpaperResult> {
  const page = Math.floor(Math.random() * 20) + 1
  const listUrl = `https://picsum.photos/v2/list?page=${page}&limit=30`
  const payload = await fetchJsonWithTimeout(listUrl, fetchFn, timeoutMs)
  const items = Array.isArray(payload)
    ? (payload as Array<{ id?: string; author?: string; width?: number; height?: number }>)
    : []

  const landscape = items.filter(
    (item) =>
      typeof item?.id === 'string' &&
      item.id.length > 0 &&
      (typeof item.width !== 'number' ||
        typeof item.height !== 'number' ||
        item.width >= item.height)
  )
  const pool = landscape.length > 0 ? landscape : items.filter((item) => typeof item?.id === 'string')

  if (pool.length === 0) {
    throw new Error('Picsum returned no images.')
  }

  const candidates = pool.map((item) => ({
    url: `https://picsum.photos/id/${encodeURIComponent(item.id!)}/1920/1080`,
    attribution: item.author ? `Photo by ${item.author} (Picsum)` : 'Picsum Curated'
  }))

  const filtered = candidates.filter((item) => item.url !== previousSourceUrl)
  const pickPool = filtered.length > 0 ? filtered : candidates
  const selected = pickPool[Math.floor(Math.random() * pickPool.length)]

  const downloaded = await downloadImageBuffer(selected.url, fetchFn, timeoutMs)
  return {
    buffer: downloaded.buffer,
    ext: downloaded.ext,
    mimeType: downloaded.mimeType,
    attribution: selected.attribution,
    sourceUrl: selected.url
  }
}

function formatUtcDate(date: Date): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

async function fetchWikimediaForDate(
  dateStr: string,
  fetchFn: typeof fetch,
  timeoutMs: number
): Promise<OnlineWallpaperResult | null> {
  const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=images&titles=${encodeURIComponent(
    `Template:Potd/${dateStr}`
  )}&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1920`

  const payload = (await fetchJsonWithTimeout(apiUrl, fetchFn, timeoutMs)) as {
    query?: {
      pages?: Record<
        string,
        {
          title?: string
          imageinfo?: Array<{
            thumburl?: string
            url?: string
            extmetadata?: {
              ImageDescription?: { value?: string }
              Artist?: { value?: string }
            }
          }>
        }
      >
    }
  }

  const pages = payload?.query?.pages ? Object.values(payload.query.pages) : []
  for (const page of pages) {
    const info = page.imageinfo?.[0]
    const imageUrl = info?.thumburl || info?.url
    if (!imageUrl) continue
    const lowerUrl = imageUrl.toLowerCase()
    if (lowerUrl.endsWith('.svg') || lowerUrl.endsWith('.pdf')) continue

    const desc = info?.extmetadata?.ImageDescription?.value
      ? stripHtmlTags(info.extmetadata.ImageDescription.value)
      : ''
    const artist = info?.extmetadata?.Artist?.value
      ? stripHtmlTags(info.extmetadata.Artist.value)
      : ''
    const attrParts = [desc || page.title?.replace(/^File:/, '') || 'Wikimedia POTD']
    if (artist) attrParts.push(artist)
    const attribution = attrParts.join(' — ').slice(0, 180)

    const downloaded = await downloadImageBuffer(imageUrl, fetchFn, timeoutMs)
    return {
      buffer: downloaded.buffer,
      ext: downloaded.ext,
      mimeType: downloaded.mimeType,
      attribution,
      sourceUrl: imageUrl
    }
  }

  return null
}

async function fetchWikimediaWallpaper(
  fetchFn: typeof fetch,
  timeoutMs: number
): Promise<OnlineWallpaperResult> {
  const now = new Date()
  const today = formatUtcDate(now)
  const todayResult = await fetchWikimediaForDate(today, fetchFn, timeoutMs)
  if (todayResult) return todayResult

  const yesterday = new Date(now.getTime() - 86_400_000)
  const yesterdayResult = await fetchWikimediaForDate(formatUtcDate(yesterday), fetchFn, timeoutMs)
  if (yesterdayResult) return yesterdayResult

  throw new Error('Wikimedia Picture of the Day returned no usable image.')
}

async function fetchCustomUrlWallpaper(
  customUrl: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
  previousSourceUrl?: string | null
): Promise<OnlineWallpaperResult> {
  const safeUrl = assertHttpUrl(customUrl)
  const response = await fetchWithTimeout(safeUrl, fetchFn, timeoutMs, 'image/*,application/json,*/*;q=0.8')
  if (!response.ok) {
    throw new Error(`Custom URL returned HTTP ${response.status}.`)
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
  if (contentType.includes('json')) {
    const jsonBytes = await readResponseBytesWithLimit(response, MAX_JSON_BYTES)
    let parsed: unknown
    try {
      parsed = JSON.parse(jsonBytes.toString('utf8'))
    } catch {
      throw new Error('Custom JSON feed did not contain valid JSON.')
    }

    const candidates: Array<{ url: string; attribution: string | null }> = []
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        const extracted = extractUrlFromObject(item)
        if (extracted) candidates.push(extracted)
      }
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>
      if (Array.isArray(obj.images)) {
        for (const item of obj.images) {
          const extracted = extractUrlFromObject(item)
          if (extracted) candidates.push(extracted)
        }
      } else {
        const extracted = extractUrlFromObject(obj)
        if (extracted) candidates.push(extracted)
      }
    }

    if (candidates.length === 0) {
      throw new Error('JSON feed did not contain a recognizable image URL.')
    }

    const selected =
      candidates.find((item) => assertHttpUrl(item.url) !== previousSourceUrl) ?? candidates[0]
    const resolvedImageUrl = assertHttpUrl(selected.url)
    const downloaded = await downloadImageBuffer(resolvedImageUrl, fetchFn, timeoutMs)
    return {
      buffer: downloaded.buffer,
      ext: downloaded.ext,
      mimeType: downloaded.mimeType,
      attribution: selected.attribution,
      sourceUrl: resolvedImageUrl
    }
  }

  const buffer = await readResponseBytesWithLimit(response, MAX_WALLPAPER_BYTES)
  const format = detectImageFormatFromBuffer(buffer)
  if (!format) {
    throw new Error('URL did not return a supported raster image (PNG, JPEG, WebP, GIF, or AVIF).')
  }

  return {
    buffer,
    ext: format.ext,
    mimeType: format.mimeType,
    attribution: null,
    sourceUrl: safeUrl
  }
}

const NASA_SEARCH_THEMES = [
  'james webb nebula',
  'hubble galaxy',
  'aurora international space station',
  'earth horizon iss'
] as const

async function fetchNasaWallpaper(
  fetchFn: typeof fetch,
  timeoutMs: number,
  previousSourceUrl?: string | null
): Promise<OnlineWallpaperResult> {
  const theme = NASA_SEARCH_THEMES[Math.floor(Math.random() * NASA_SEARCH_THEMES.length)]
  const searchUrl = `https://images-api.nasa.gov/search?q=${encodeURIComponent(theme)}&media_type=image&page=1`
  const payload = (await fetchJsonWithTimeout(searchUrl, fetchFn, timeoutMs)) as {
    collection?: {
      items?: Array<{
        href?: string
        data?: Array<{ title?: string; description?: string; nasa_id?: string }>
        links?: Array<{ href?: string; rel?: string; render?: string }>
      }>
    }
  }

  const items = Array.isArray(payload?.collection?.items) ? payload.collection.items : []
  if (items.length === 0) {
    throw new Error('NASA Image Library returned no images.')
  }

  const candidates = items
    .map((item) => {
      const meta = item.data?.[0]
      const previewLink = item.links?.find(
        (link) => typeof link?.href === 'string' && (!link.render || link.render === 'image')
      )?.href
      if (!item.href && !previewLink) return null
      return {
        collectionHref: item.href ?? null,
        fallbackUrl: previewLink ?? null,
        title: meta?.title?.trim() || 'NASA Space Imagery'
      }
    })
    .filter(
      (
        entry
      ): entry is { collectionHref: string | null; fallbackUrl: string | null; title: string } =>
        entry !== null
    )

  if (candidates.length === 0) {
    throw new Error('NASA Image Library did not contain usable image entries.')
  }

  const pickOrder = [...candidates].sort(() => Math.random() - 0.5)
  const isRasterUrl = (url: string): boolean => /\.(jpe?g|png|webp)(\?|$)/i.test(url)

  let selectedUrl: string | null = null
  let selectedTitle = pickOrder[0].title

  for (const candidate of pickOrder.slice(0, 6)) {
    let resolvedUrl: string | null = candidate.fallbackUrl

    if (candidate.collectionHref) {
      try {
        const assetList = await fetchJsonWithTimeout(candidate.collectionHref, fetchFn, timeoutMs)
        if (Array.isArray(assetList)) {
          const urls = assetList.filter(
            (u): u is string => typeof u === 'string' && isRasterUrl(u)
          )
          const preferred =
            urls.find((u) => /~large\./i.test(u)) ??
            urls.find((u) => /~medium\./i.test(u)) ??
            urls.find((u) => /~orig\./i.test(u)) ??
            urls[0]
          if (preferred) resolvedUrl = preferred
        }
      } catch {
        // Fall back to preview link when collection.json fails
      }
    }

    if (!resolvedUrl) continue
    if (resolvedUrl === previousSourceUrl && pickOrder.length > 1) {
      if (!selectedUrl) {
        selectedUrl = resolvedUrl
        selectedTitle = candidate.title
      }
      continue
    }

    selectedUrl = resolvedUrl
    selectedTitle = candidate.title
    break
  }

  if (!selectedUrl) {
    throw new Error('NASA Image Library did not contain a downloadable image URL.')
  }

  const downloaded = await downloadImageBuffer(selectedUrl, fetchFn, timeoutMs)
  return {
    buffer: downloaded.buffer,
    ext: downloaded.ext,
    mimeType: downloaded.mimeType,
    attribution: `${selectedTitle} — NASA`.slice(0, 180),
    sourceUrl: selectedUrl
  }
}

export async function fetchOnlineWallpaper(
  options: FetchOnlineWallpaperOptions
): Promise<OnlineWallpaperResult> {
  const fetchFn = options.fetchFn ?? globalThis.fetch
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS

  switch (options.provider) {
    case 'bing':
      return fetchBingWallpaper(fetchFn, timeoutMs, options.previousSourceUrl)
    case 'picsum':
      return fetchPicsumWallpaper(fetchFn, timeoutMs, options.previousSourceUrl)
    case 'wikimedia':
      return fetchWikimediaWallpaper(fetchFn, timeoutMs)
    case 'nasa':
      return fetchNasaWallpaper(fetchFn, timeoutMs, options.previousSourceUrl)
    case 'custom-url':
      return fetchCustomUrlWallpaper(
        options.customUrl ?? '',
        fetchFn,
        timeoutMs,
        options.previousSourceUrl
      )
  }
}
