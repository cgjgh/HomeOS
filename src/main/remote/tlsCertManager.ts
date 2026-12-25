import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

// Pure Node ECDSA P-256 X.509v3 certificate generator (RFC 5280).
// Zero external binaries (no openssl CLI) and zero native dependencies.

export interface DeviceCertificates {
  caCertPem: string
  certPem: string
  keyPem: string
  fingerprint: string
  sans: {
    dns: string[]
    ips: string[]
  }
}

export interface EnsureCertificatesOptions {
  hostname?: string
  ips?: string[]
  now?: Date
}

const TEN_YEARS_MS = 10 * 365 * 24 * 60 * 60 * 1000
const TWO_YEARS_MS = 2 * 365 * 24 * 60 * 60 * 1000
const RENEW_BEFORE_MS = 30 * 24 * 60 * 60 * 1000

// OID constants
const OID_ECDSA_WITH_SHA256 = '1.2.840.10045.4.3.2'
const OID_COMMON_NAME = '2.5.4.3'
const OID_ORGANIZATION = '2.5.4.10'
const OID_BASIC_CONSTRAINTS = '2.5.29.19'
const OID_KEY_USAGE = '2.5.29.15'
const OID_EXT_KEY_USAGE = '2.5.29.37'
const OID_SUBJECT_ALT_NAME = '2.5.29.17'
const OID_SUBJECT_KEY_ID = '2.5.29.14'
const OID_AUTHORITY_KEY_ID = '2.5.29.35'
const OID_SERVER_AUTH = '1.3.6.1.5.5.7.3.1'

function encodeLength(len: number): Buffer {
  if (len < 0x80) return Buffer.from([len])
  const bytes: number[] = []
  let remaining = len
  while (remaining > 0) {
    bytes.unshift(remaining & 0xff)
    remaining = Math.floor(remaining / 256)
  }
  return Buffer.from([0x80 | bytes.length, ...bytes])
}

function derTag(tag: number, content: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), encodeLength(content.length), content])
}

function derSeq(items: Buffer[]): Buffer {
  return derTag(0x30, Buffer.concat(items))
}

function derSet(items: Buffer[]): Buffer {
  return derTag(0x31, Buffer.concat(items))
}

function derContext(tagNum: number, content: Buffer): Buffer {
  return derTag(0xa0 | tagNum, content)
}

function derBoolean(value: boolean): Buffer {
  return derTag(0x01, Buffer.from([value ? 0xff : 0x00]))
}

function derInteger(bytes: Buffer): Buffer {
  let buf = bytes
  // Strip redundant leading zero bytes except one if next byte has high bit set
  while (buf.length > 1 && buf[0] === 0x00 && (buf[1] & 0x80) === 0) {
    buf = buf.subarray(1)
  }
  if (buf[0] & 0x80) {
    buf = Buffer.concat([Buffer.from([0x00]), buf])
  }
  return derTag(0x02, buf)
}

function derBitString(bytes: Buffer, unusedBits = 0): Buffer {
  return derTag(0x03, Buffer.concat([Buffer.from([unusedBits]), bytes]))
}

function derOctetString(bytes: Buffer): Buffer {
  return derTag(0x04, bytes)
}

function derOid(oid: string): Buffer {
  const parts = oid.split('.').map((p) => Number.parseInt(p, 10))
  const out: number[] = [parts[0] * 40 + parts[1]]
  for (let i = 2; i < parts.length; i++) {
    let val = parts[i]
    if (val === 0) {
      out.push(0)
      continue
    }
    const enc: number[] = []
    while (val > 0) {
      enc.unshift(val & 0x7f)
      val = Math.floor(val / 128)
    }
    for (let j = 0; j < enc.length - 1; j++) {
      enc[j] |= 0x80
    }
    out.push(...enc)
  }
  return derTag(0x06, Buffer.from(out))
}

function derUtf8String(value: string): Buffer {
  return derTag(0x0c, Buffer.from(value, 'utf8'))
}

function derTime(date: Date): Buffer {
  const year = date.getUTCFullYear()
  const pad = (n: number): string => String(n).padStart(2, '0')
  const rest = `${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  if (year >= 1950 && year < 2050) {
    return derTag(0x17, Buffer.from(`${pad(year % 100)}${rest}`, 'ascii'))
  }
  return derTag(0x18, Buffer.from(`${year}${rest}`, 'ascii'))
}

function derName(entries: Array<[oid: string, value: string]>): Buffer {
  return derSeq(
    entries.map(([oid, value]) => derSet([derSeq([derOid(oid), derUtf8String(value)])]))
  )
}

function derExtension(oid: string, value: Buffer, critical = false): Buffer {
  const parts = [derOid(oid)]
  if (critical) parts.push(derBoolean(true))
  parts.push(derOctetString(value))
  return derSeq(parts)
}

function derKeyUsage(bits: number[]): Buffer {
  // Build big-endian bitmask and trim trailing zero bytes
  const maxBit = Math.max(...bits)
  const byteLen = Math.floor(maxBit / 8) + 1
  const buf = Buffer.alloc(byteLen, 0)
  for (const bit of bits) {
    buf[Math.floor(bit / 8)] |= 0x80 >> (bit % 8)
  }
  const lastByte = buf[buf.length - 1]
  let unused = 0
  for (let i = 0; i < 8; i++) {
    if ((lastByte & (1 << i)) === 0) unused++
    else break
  }
  return derBitString(buf, unused)
}

function ipv4ToBytes(ip: string): Buffer | null {
  const parts = ip.trim().split('.')
  if (parts.length !== 4) return null
  const octets = parts.map((p) => Number.parseInt(p, 10))
  if (octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) return null
  return Buffer.from(octets)
}

function computeSubjectKeyId(spkiDer: Buffer): Buffer {
  // Extract the raw public key BIT STRING payload (skip unused-bits byte) from SubjectPublicKeyInfo
  // For P-256 SPKI, the trailing 65 bytes are the uncompressed EC point 0x04 || X || Y
  const ecPoint = spkiDer.subarray(spkiDer.length - 65)
  return crypto.createHash('sha1').update(ecPoint).digest()
}

function derToPem(der: Buffer, label: string): string {
  const b64 = der.toString('base64')
  const lines = b64.match(/.{1,64}/g) ?? []
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`
}

function randomSerial(): Buffer {
  const bytes = crypto.randomBytes(16)
  bytes[0] &= 0x7f
  if (bytes[0] === 0) bytes[0] = 0x01
  return bytes
}

function buildX509Certificate(params: {
  subject: Array<[string, string]>
  issuer: Array<[string, string]>
  publicKeyDer: Buffer
  signingKey: crypto.KeyObject
  notBefore: Date
  notAfter: Date
  extensions: Buffer[]
}): string {
  const sigAlg = derSeq([derOid(OID_ECDSA_WITH_SHA256)])
  const tbs = derSeq([
    derContext(0, derInteger(Buffer.from([0x02]))), // v3
    derInteger(randomSerial()),
    sigAlg,
    derName(params.issuer),
    derSeq([derTime(params.notBefore), derTime(params.notAfter)]),
    derName(params.subject),
    params.publicKeyDer,
    derContext(3, derSeq(params.extensions))
  ])

  const signature = crypto.sign('sha256', tbs, params.signingKey)
  const certDer = derSeq([tbs, sigAlg, derBitString(signature, 0)])
  return derToPem(certDer, 'CERTIFICATE')
}

function generateEcKeyPair(): { privateKey: crypto.KeyObject; privatePem: string; spkiDer: Buffer } {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1'
  })
  return {
    privateKey,
    privatePem: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
    spkiDer: publicKey.export({ type: 'spki', format: 'der' }) as Buffer
  }
}

export function listLocalIpv4Addresses(): string[] {
  const nets = os.networkInterfaces()
  const ips = new Set<string>(['127.0.0.1'])
  for (const entries of Object.values(nets)) {
    if (!entries) continue
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        ips.add(info.address)
      }
    }
  }
  return Array.from(ips).sort()
}

export function sanitizeMdnsHostname(rawHostname: string): string {
  const cleaned = rawHostname
    .trim()
    .toLowerCase()
    .replace(/\.local$/i, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return cleaned || 'homeos'
}

function writeFileSecure(filePath: string, content: string, mode: number): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.tmp.${process.pid}.${crypto.randomBytes(4).toString('hex')}`
  fs.writeFileSync(tmpPath, content, { encoding: 'utf8', mode })
  fs.renameSync(tmpPath, filePath)
}

function extractSanValues(cert: crypto.X509Certificate): { dns: Set<string>; ips: Set<string> } {
  const dns = new Set<string>()
  const ips = new Set<string>()
  const raw = cert.subjectAltName ?? ''
  for (const part of raw.split(',')) {
    const trimmed = part.trim()
    if (trimmed.startsWith('DNS:')) dns.add(trimmed.slice(4).toLowerCase())
    else if (trimmed.startsWith('IP Address:')) ips.add(trimmed.slice(11))
  }
  return { dns, ips }
}

function generateRootCa(now: Date): { caCertPem: string; caKeyPem: string; caKey: crypto.KeyObject; caSki: Buffer } {
  const caPair = generateEcKeyPair()
  const caSki = computeSubjectKeyId(caPair.spkiDer)
  const dn: Array<[string, string]> = [
    [OID_ORGANIZATION, 'HomeOS'],
    [OID_COMMON_NAME, 'HomeOS Local CA']
  ]
  const extensions = [
    derExtension(OID_BASIC_CONSTRAINTS, derSeq([derBoolean(true)]), true),
    // keyCertSign (5), cRLSign (6)
    derExtension(OID_KEY_USAGE, derKeyUsage([5, 6]), true),
    derExtension(OID_SUBJECT_KEY_ID, derOctetString(caSki))
  ]
  const caCertPem = buildX509Certificate({
    subject: dn,
    issuer: dn,
    publicKeyDer: caPair.spkiDer,
    signingKey: caPair.privateKey,
    notBefore: new Date(now.getTime() - 60_000),
    notAfter: new Date(now.getTime() + TEN_YEARS_MS),
    extensions
  })
  return { caCertPem, caKeyPem: caPair.privatePem, caKey: caPair.privateKey, caSki }
}

function generateServerCert(params: {
  caKey: crypto.KeyObject
  caSki: Buffer
  dnsNames: string[]
  ipAddresses: string[]
  now: Date
}): { certPem: string; keyPem: string } {
  const pair = generateEcKeyPair()
  const ski = computeSubjectKeyId(pair.spkiDer)
  const issuerDn: Array<[string, string]> = [
    [OID_ORGANIZATION, 'HomeOS'],
    [OID_COMMON_NAME, 'HomeOS Local CA']
  ]
  const subjectDn: Array<[string, string]> = [
    [OID_ORGANIZATION, 'HomeOS'],
    [OID_COMMON_NAME, params.dnsNames[0] || 'homeos.local']
  ]

  const generalNames: Buffer[] = []
  for (const dns of params.dnsNames) {
    generalNames.push(derTag(0x82, Buffer.from(dns, 'ascii')))
  }
  for (const ip of params.ipAddresses) {
    const bytes = ipv4ToBytes(ip)
    if (bytes) generalNames.push(derTag(0x87, bytes))
  }

  const extensions = [
    derExtension(OID_BASIC_CONSTRAINTS, derSeq([]), true),
    // digitalSignature (0), keyEncipherment (2)
    derExtension(OID_KEY_USAGE, derKeyUsage([0, 2]), true),
    derExtension(OID_EXT_KEY_USAGE, derSeq([derOid(OID_SERVER_AUTH)])),
    derExtension(OID_SUBJECT_ALT_NAME, derSeq(generalNames)),
    derExtension(OID_SUBJECT_KEY_ID, derOctetString(ski)),
    derExtension(OID_AUTHORITY_KEY_ID, derSeq([derTag(0x80, params.caSki)]))
  ]

  const certPem = buildX509Certificate({
    subject: subjectDn,
    issuer: issuerDn,
    publicKeyDer: pair.spkiDer,
    signingKey: params.caKey,
    notBefore: new Date(params.now.getTime() - 60_000),
    notAfter: new Date(params.now.getTime() + TWO_YEARS_MS),
    extensions
  })

  return { certPem, keyPem: pair.privatePem }
}

export function ensureDeviceCertificates(
  certsDir: string,
  options: EnsureCertificatesOptions = {}
): DeviceCertificates {
  const now = options.now ?? new Date()
  const hostSlug = sanitizeMdnsHostname(options.hostname ?? os.hostname())
  const dnsNames = Array.from(new Set(['localhost', `${hostSlug}.local`, 'homeos.local']))
  const ipAddresses = Array.from(new Set(['127.0.0.1', ...(options.ips ?? listLocalIpv4Addresses())])).sort()

  const caCertPath = path.join(certsDir, 'ca-cert.pem')
  const caKeyPath = path.join(certsDir, 'ca-key.pem')
  const serverCertPath = path.join(certsDir, 'server-cert.pem')
  const serverKeyPath = path.join(certsDir, 'server-key.pem')

  let caCertPem: string
  let caKey: crypto.KeyObject
  let caSki: Buffer

  let loadedCa = false
  if (fs.existsSync(caCertPath) && fs.existsSync(caKeyPath)) {
    try {
      caCertPem = fs.readFileSync(caCertPath, 'utf8')
      const caKeyPem = fs.readFileSync(caKeyPath, 'utf8')
      const caX509 = new crypto.X509Certificate(caCertPem)
      if (Date.parse(caX509.validTo) - now.getTime() > RENEW_BEFORE_MS) {
        caKey = crypto.createPrivateKey(caKeyPem)
        const spkiDer = caX509.publicKey.export({ type: 'spki', format: 'der' }) as Buffer
        caSki = computeSubjectKeyId(spkiDer)
        loadedCa = true
      }
    } catch {
      loadedCa = false
    }
  }

  if (!loadedCa) {
    const generated = generateRootCa(now)
    caCertPem = generated.caCertPem
    caKey = generated.caKey
    caSki = generated.caSki
    writeFileSecure(caKeyPath, generated.caKeyPem, 0o600)
    writeFileSecure(caCertPath, generated.caCertPem, 0o644)
  }

  if (fs.existsSync(serverCertPath) && fs.existsSync(serverKeyPath)) {
    try {
      const existingCertPem = fs.readFileSync(serverCertPath, 'utf8')
      const existingKeyPem = fs.readFileSync(serverKeyPath, 'utf8')
      const serverX509 = new crypto.X509Certificate(existingCertPem)
      const caX509 = new crypto.X509Certificate(caCertPem!)
      const validTime = Date.parse(serverX509.validTo) - now.getTime() > RENEW_BEFORE_MS
      const issuedByCa = serverX509.verify(caX509.publicKey)
      const existingSans = extractSanValues(serverX509)
      const coversDns = dnsNames.every((d) => existingSans.dns.has(d.toLowerCase()))
      const coversIps = ipAddresses.every((ip) => existingSans.ips.has(ip))
      if (validTime && issuedByCa && coversDns && coversIps) {
        return {
          caCertPem: caCertPem!,
          certPem: existingCertPem,
          keyPem: existingKeyPem,
          fingerprint: serverX509.fingerprint256,
          sans: { dns: dnsNames, ips: ipAddresses }
        }
      }
    } catch {
      // Regenerate server cert below
    }
  }

  const generatedServer = generateServerCert({
    caKey: caKey!,
    caSki: caSki!,
    dnsNames,
    ipAddresses,
    now
  })
  writeFileSecure(serverKeyPath, generatedServer.keyPem, 0o600)
  writeFileSecure(serverCertPath, generatedServer.certPem, 0o644)
  const serverX509 = new crypto.X509Certificate(generatedServer.certPem)
  return {
    caCertPem: caCertPem!,
    certPem: generatedServer.certPem,
    keyPem: generatedServer.keyPem,
    fingerprint: serverX509.fingerprint256,
    sans: { dns: dnsNames, ips: ipAddresses }
  }
}
