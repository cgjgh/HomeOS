import { describe, expect, it } from 'vitest'
import {
  ICON_CATEGORIES,
  getOfflineIconCount,
  hasOfflineIcon,
  searchIcons
} from '@/lib/iconCatalog'

describe('iconCatalog', () => {
  it('exposes the full offline mdi and lucide icon catalog', () => {
    expect(getOfflineIconCount()).toBeGreaterThan(5000)
    expect(hasOfflineIcon('mdi:home-assistant')).toBe(true)
    expect(hasOfflineIcon('lucide:wifi')).toBe(true)
    expect(hasOfflineIcon('mdi:definitely-not-a-real-icon')).toBe(false)
    expect(hasOfflineIcon('')).toBe(false)
  })

  it('contains only valid bundled icons across every curated category', () => {
    for (const category of ICON_CATEGORIES) {
      for (const iconName of category.icons) {
        expect(hasOfflineIcon(iconName), `Missing icon ${iconName} in ${category.id}`).toBe(true)
      }
    }
  })

  it('supports keyword search, explicit prefixes, pack filters, and pagination', () => {
    const ha = searchIcons('home assistant')
    expect(ha.total).toBeGreaterThan(0)
    expect(ha.items[0]?.name).toBe('mdi:home-assistant')

    const mdiOnly = searchIcons('mdi', { limit: 15 })
    expect(mdiOnly.items).toHaveLength(15)
    expect(mdiOnly.total).toBeGreaterThan(5000)
    expect(mdiOnly.items.every((entry) => entry.prefix === 'mdi')).toBe(true)

    const wifiLucide = searchIcons('lucide:wifi')
    expect(wifiLucide.total).toBeGreaterThan(0)
    expect(wifiLucide.items[0]?.name).toBe('lucide:wifi')

    const filteredPack = searchIcons('server', { pack: 'lucide', limit: 20 })
    expect(filteredPack.total).toBeGreaterThan(0)
    expect(filteredPack.items.every((entry) => entry.prefix === 'lucide')).toBe(true)

    const none = searchIcons('zzzz-nonexistent-icon-xyz')
    expect(none.total).toBe(0)
    expect(none.items).toHaveLength(0)
  })
})
