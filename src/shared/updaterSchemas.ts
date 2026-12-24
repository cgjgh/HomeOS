export type UpdaterStatus =
  | 'idle'
  | 'unsupported'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error'

export interface UpdaterState {
  status: UpdaterStatus
  currentVersion: string
  canAutoInstall: boolean
  availableVersion?: string
  releaseNotes?: string
  releaseUrl?: string
  downloadPercent?: number
  lastCheckedAt?: number
  error?: string
}
