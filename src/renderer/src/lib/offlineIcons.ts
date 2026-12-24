import { addCollection } from '@iconify/react'
import { icons as lucideIcons } from '@iconify-json/lucide'
import { icons as mdiIcons } from '@iconify-json/mdi'

let registered = false

export function registerOfflineIcons(): void {
  if (registered) return
  addCollection(lucideIcons)
  addCollection(mdiIcons)
  registered = true
}
