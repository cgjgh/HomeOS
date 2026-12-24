import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from '@main/security/passwordHash'

describe('passwordHash', () => {
  it('hashes passwords with scrypt and unique random salts', () => {
    const hash1 = hashPassword('kiosk-secret')
    const hash2 = hashPassword('kiosk-secret')

    expect(hash1.startsWith('scrypt$')).toBe(true)
    expect(hash2.startsWith('scrypt$')).toBe(true)
    expect(hash1).not.toBe(hash2)
    expect(hash1).not.toContain('kiosk-secret')
  })

  it('verifies matching passwords and rejects mismatches', () => {
    const hash = hashPassword('S3cur3-P!N-99')
    expect(verifyPassword('S3cur3-P!N-99', hash)).toBe(true)
    expect(verifyPassword('s3cur3-p!n-99', hash)).toBe(false)
    expect(verifyPassword('wrong', hash)).toBe(false)
    expect(verifyPassword('', hash)).toBe(false)
  })

  it('returns false safely for malformed or empty stored hashes', () => {
    expect(verifyPassword('password', null)).toBe(false)
    expect(verifyPassword('password', undefined)).toBe(false)
    expect(verifyPassword('password', '')).toBe(false)
    expect(verifyPassword('password', 'plaintext')).toBe(false)
    expect(verifyPassword('password', 'scrypt$100$8$1$aa$bb')).toBe(false)
    expect(verifyPassword('password', 'scrypt$16384$8$1$nothex$nothex')).toBe(false)
  })
})
