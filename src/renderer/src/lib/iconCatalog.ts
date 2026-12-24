import { icons as lucideIcons } from '@iconify-json/lucide'
import { icons as mdiIcons } from '@iconify-json/mdi'

export type IconPack = 'mdi' | 'lucide'
export type IconPackFilter = 'all' | IconPack
export type IconCategoryId = 'popular' | 'home' | 'infra' | 'media' | 'all'

export interface IconCatalogEntry {
  name: string
  prefix: IconPack
  shortName: string
  searchText: string
}

export interface IconCategoryDef {
  id: IconCategoryId
  label: string
  icons: readonly string[]
}

export interface IconSearchOptions {
  pack?: IconPackFilter
  category?: IconCategoryId
  limit?: number
}

export interface IconSearchResult {
  items: IconCatalogEntry[]
  total: number
}

export const ICON_CATEGORIES: readonly IconCategoryDef[] = [
  {
    id: 'popular',
    label: 'Popular',
    icons: [
      'mdi:home-assistant',
      'mdi:sitemap',
      'mdi:docker',
      'mdi:chart-line',
      'mdi:plex',
      'mdi:github',
      'mdi:server',
      'mdi:chip',
      'mdi:speedometer',
      'mdi:router-wireless',
      'mdi:database',
      'mdi:folder',
      'mdi:application',
      'mdi:lightning-bolt',
      'mdi:shield-lock',
      'mdi:home-automation',
      'mdi:cctv',
      'mdi:thermometer',
      'mdi:nas',
      'mdi:console',
      'mdi:web',
      'mdi:apps',
      'mdi:email-arrow-right-outline',
      'mdi:robot-industrial',
      'lucide:cpu',
      'lucide:hard-drive',
      'lucide:network',
      'lucide:terminal',
      'lucide:activity',
      'lucide:gauge',
      'lucide:wifi',
      'lucide:globe'
    ]
  },
  {
    id: 'home',
    label: 'Home & IoT',
    icons: [
      'mdi:home-assistant',
      'mdi:home-automation',
      'mdi:home',
      'mdi:lightbulb',
      'mdi:lightbulb-group',
      'mdi:thermometer',
      'mdi:thermostat',
      'mdi:cctv',
      'mdi:camera',
      'mdi:lock',
      'mdi:door',
      'mdi:garage',
      'mdi:fan',
      'mdi:air-conditioner',
      'mdi:water',
      'mdi:solar-panel',
      'mdi:battery-charging',
      'mdi:power-plug',
      'mdi:flash',
      'mdi:motion-sensor',
      'mdi:bell',
      'mdi:speaker',
      'mdi:television',
      'mdi:weather-partly-cloudy',
      'lucide:house',
      'lucide:lamp',
      'lucide:thermometer',
      'lucide:video',
      'lucide:lock',
      'lucide:sun',
      'lucide:zap',
      'lucide:bell'
    ]
  },
  {
    id: 'infra',
    label: 'Infra & Dev',
    icons: [
      'mdi:server',
      'mdi:server-network',
      'mdi:docker',
      'mdi:kubernetes',
      'mdi:database',
      'mdi:nas',
      'mdi:harddisk',
      'mdi:chip',
      'mdi:memory',
      'mdi:router-wireless',
      'mdi:lan',
      'mdi:wifi',
      'mdi:ip-network',
      'mdi:wall-fire',
      'mdi:shield-lock',
      'mdi:console',
      'mdi:code-tags',
      'mdi:github',
      'mdi:gitlab',
      'mdi:git',
      'mdi:chart-line',
      'mdi:chart-areaspline',
      'mdi:gauge',
      'mdi:speedometer',
      'mdi:sitemap',
      'mdi:robot-industrial',
      'mdi:factory',
      'mdi:cloud',
      'lucide:server',
      'lucide:container',
      'lucide:database',
      'lucide:terminal'
    ]
  },
  {
    id: 'media',
    label: 'Media & Apps',
    icons: [
      'mdi:plex',
      'mdi:play-circle',
      'mdi:filmstrip',
      'mdi:music',
      'mdi:headphones',
      'mdi:television',
      'mdi:radio',
      'mdi:book-open-variant',
      'mdi:image',
      'mdi:folder',
      'mdi:file-document',
      'mdi:cloud-download',
      'mdi:download',
      'mdi:email',
      'mdi:calendar',
      'mdi:clock',
      'mdi:chat',
      'mdi:web',
      'mdi:apps',
      'mdi:view-dashboard',
      'mdi:notebook',
      'mdi:rss',
      'mdi:podcast',
      'mdi:gamepad-variant',
      'lucide:film',
      'lucide:music',
      'lucide:tv',
      'lucide:folder',
      'lucide:mail',
      'lucide:calendar',
      'lucide:layout-dashboard',
      'lucide:globe'
    ]
  },
  {
    id: 'all',
    label: 'All',
    icons: []
  }
]

let cachedCatalog: IconCatalogEntry[] | null = null
let cachedEntryMap: Map<string, IconCatalogEntry> | null = null

function buildCatalog(): { entries: IconCatalogEntry[]; byName: Map<string, IconCatalogEntry> } {
  if (cachedCatalog && cachedEntryMap) {
    return { entries: cachedCatalog, byName: cachedEntryMap }
  }

  const entries: IconCatalogEntry[] = []
  const byName = new Map<string, IconCatalogEntry>()

  const appendSet = (prefix: IconPack, icons: Record<string, unknown>): void => {
    for (const shortName of Object.keys(icons)) {
      const name = `${prefix}:${shortName}`
      const entry: IconCatalogEntry = {
        name,
        prefix,
        shortName,
        searchText: `${prefix} ${shortName} ${shortName.replace(/-/g, ' ')}`.toLowerCase()
      }
      entries.push(entry)
      byName.set(name, entry)
    }
  }

  appendSet('mdi', mdiIcons.icons)
  appendSet('lucide', lucideIcons.icons)

  cachedCatalog = entries
  cachedEntryMap = byName
  return { entries, byName }
}

export function getOfflineIconCount(): number {
  return buildCatalog().entries.length
}

export function hasOfflineIcon(name: string): boolean {
  const normalized = name.trim().toLowerCase()
  if (!normalized) return false
  return buildCatalog().byName.has(normalized)
}

function getCategoryEntries(category: IconCategoryId): IconCatalogEntry[] {
  const { entries, byName } = buildCatalog()
  if (category === 'all') return entries

  const def = ICON_CATEGORIES.find((c) => c.id === category)
  if (!def) return entries

  const resolved: IconCatalogEntry[] = []
  for (const iconName of def.icons) {
    const entry = byName.get(iconName)
    if (entry) resolved.push(entry)
  }
  return resolved
}

function scoreEntry(entry: IconCatalogEntry, normalizedQuery: string, tokens: string[]): number {
  if (entry.name === normalizedQuery || entry.shortName === normalizedQuery) return 0
  if (entry.shortName.startsWith(normalizedQuery) || entry.name.startsWith(normalizedQuery)) return 1

  const firstToken = tokens[0]
  if (firstToken) {
    if (entry.shortName.startsWith(firstToken)) return 2
    if (entry.shortName.includes(`-${firstToken}`)) return 3
  }
  return 4
}

export function searchIcons(query: string, options: IconSearchOptions = {}): IconSearchResult {
  const pack: IconPackFilter = options.pack ?? 'all'
  const category: IconCategoryId = options.category ?? 'popular'
  const limit = Math.max(1, options.limit ?? 60)
  const normalizedQuery = query.trim().toLowerCase()

  const source = normalizedQuery ? buildCatalog().entries : getCategoryEntries(category)

  const filteredByPack =
    pack === 'all' ? source : source.filter((entry) => entry.prefix === pack)

  if (!normalizedQuery) {
    return {
      items: filteredByPack.slice(0, limit),
      total: filteredByPack.length
    }
  }

  const tokens = normalizedQuery
    .split(/[\s:]+/)
    .map((t) => t.trim())
    .filter(Boolean)

  // Allow typing just "mdi" or "lucide" to browse that pack
  const matches: Array<{ entry: IconCatalogEntry; score: number }> = []
  for (const entry of filteredByPack) {
    let ok = true
    for (const token of tokens) {
      if (!entry.searchText.includes(token) && !entry.name.includes(token)) {
        ok = false
        break
      }
    }
    if (!ok) continue
    matches.push({
      entry,
      score: scoreEntry(entry, normalizedQuery, tokens)
    })
  }

  matches.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score
    if (a.entry.shortName.length !== b.entry.shortName.length) {
      return a.entry.shortName.length - b.entry.shortName.length
    }
    return a.entry.name.localeCompare(b.entry.name)
  })

  return {
    items: matches.slice(0, limit).map((m) => m.entry),
    total: matches.length
  }
}
