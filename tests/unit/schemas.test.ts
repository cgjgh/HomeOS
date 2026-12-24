import { describe, expect, it } from 'vitest'
import {
  AppInfoSchema,
  AppSettingsSchema,
  DEFAULT_APP_SETTINGS,
  UpdateAppSettingsInputSchema
} from '@shared/schemas'

describe('shared schemas', () => {
  it('provides expected default app settings', () => {
    expect(DEFAULT_APP_SETTINGS).toEqual({
      showCursor: true,
      kioskMode: false,
      enableGpuAcceleration: true,
      reducedMotion: false,
      backupOnSave: true,
      theme: 'dark',
      sidebarCollapsed: false,
      maxWarmViews: 4,
      keyboardShowOnFocus: true,
      keyboardAutoHideOnBlur: true,
      keyboardAutoNumeric: true,
      keyboardScale: 'normal',
      startupServiceId: null,
      enableHealthChecks: true,
      autoBrightness: false,
      autoCheckUpdates: true,
      allowPrereleaseUpdates: false
    })
  })

  it('fills missing fields with defaults when parsing an empty object', () => {
    const parsed = AppSettingsSchema.parse({})
    expect(parsed).toEqual(DEFAULT_APP_SETTINGS)
  })

  it('strips unknown extra fields', () => {
    const parsed = AppSettingsSchema.parse({
      theme: 'light',
      extraUnexpectedKey: 'ignore-me'
    })
    expect(parsed.theme).toBe('light')
    expect('extraUnexpectedKey' in parsed).toBe(false)
  })

  it('rejects invalid theme values, keyboard scale, and wrong field types', () => {
    expect(AppSettingsSchema.safeParse({ theme: 'purple' }).success).toBe(false)
    expect(AppSettingsSchema.safeParse({ keyboardScale: 'huge' }).success).toBe(false)
    expect(AppSettingsSchema.safeParse({ showCursor: 'yes' }).success).toBe(false)
    expect(UpdateAppSettingsInputSchema.safeParse({ kioskMode: 1 }).success).toBe(false)
  })

  it('accepts partial updates without injecting defaults for omitted keys', () => {
    const parsed = UpdateAppSettingsInputSchema.parse({ reducedMotion: true })
    expect(parsed).toEqual({ reducedMotion: true })
  })

  it('validates AppInfoSchema', () => {
    const result = AppInfoSchema.safeParse({
      name: 'homeos',
      version: '0.1.0',
      platform: 'win32',
      arch: 'x64',
      isElectron: true,
      userDataPath: 'C:\\temp\\homeos',
      isKiosk: false
    })
    expect(result.success).toBe(true)

    const bad = AppInfoSchema.safeParse({
      name: 'homeos',
      version: '0.1.0',
      platform: 'win32',
      arch: 'x64',
      isElectron: false,
      userDataPath: 'C:\\temp\\homeos',
      isKiosk: false
    })
    expect(bad.success).toBe(false)
  })
})
