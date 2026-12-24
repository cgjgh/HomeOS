import { describe, expect, it, vi } from 'vitest'

vi.unmock('@iconify/react')

describe('offlineIcons', () => {
  it('registers lucide and mdi icon sets synchronously for offline use', async () => {
    const { getIcon } = await import('@iconify/react')
    const { registerOfflineIcons } = await import('@/lib/offlineIcons')

    registerOfflineIcons()
    // Calling twice should be idempotent
    registerOfflineIcons()

    expect(getIcon('lucide:settings')).toBeTruthy()
    expect(getIcon('lucide:wifi')).toBeTruthy()
    expect(getIcon('mdi:home-assistant')).toBeTruthy()
    expect(getIcon('mdi:application')).toBeTruthy()
  })
})
