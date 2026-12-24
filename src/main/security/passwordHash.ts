import * as crypto from 'node:crypto'

const SCRYPT_N = 16384
const SCRYPT_R = 8
const SCRYPT_P = 1
const KEY_LEN = 64
const SALT_LEN = 16
const HEX_REGEX = /^[0-9a-f]+$/i

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(SALT_LEN)
  const derived = crypto.scryptSync(password, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P
  })
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${derived.toString('hex')}`
}

export function verifyPassword(
  password: string,
  storedHash: string | null | undefined
): boolean {
  if (!password || !storedHash || typeof storedHash !== 'string') {
    return false
  }

  const parts = storedHash.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false
  }

  const n = Number(parts[1])
  const r = Number(parts[2])
  const p = Number(parts[3])
  const saltHex = parts[4]
  const hashHex = parts[5]

  if (
    !Number.isInteger(n) ||
    n < 1024 ||
    !Number.isInteger(r) ||
    r < 1 ||
    !Number.isInteger(p) ||
    p < 1 ||
    !HEX_REGEX.test(saltHex) ||
    saltHex.length % 2 !== 0 ||
    !HEX_REGEX.test(hashHex) ||
    hashHex.length % 2 !== 0
  ) {
    return false
  }

  try {
    const salt = Buffer.from(saltHex, 'hex')
    const expected = Buffer.from(hashHex, 'hex')
    const derived = crypto.scryptSync(password, salt, expected.length, { N: n, r, p })
    if (derived.length !== expected.length) return false
    return crypto.timingSafeEqual(derived, expected)
  } catch {
    return false
  }
}
