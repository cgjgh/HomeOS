import type { HomeOsApi } from '@shared/api'

export function getHomeOsApi(): HomeOsApi {
  if (!window.homeos) {
    throw new Error('HomeOS preload bridge (window.homeos) is unavailable.')
  }
  return window.homeos
}
