import { describe, expect, it } from 'vitest'
import {
  ApplyIpConfigInputSchema,
  ConnectWifiInputSchema,
  dbmToSignalPercent,
  escapeXml,
  isSafeInterfaceName,
  isValidDnsList,
  isValidIpv4,
  isValidSubnetMask,
  parseDnsList,
  subnetMaskToCidr
} from '@shared/systemSchemas'

describe('systemSchemas', () => {
  it('validates IPv4 addresses strictly', () => {
    expect(isValidIpv4('10.0.10.200')).toBe(true)
    expect(isValidIpv4('0.0.0.0')).toBe(true)
    expect(isValidIpv4('255.255.255.255')).toBe(true)
    expect(isValidIpv4('256.0.0.1')).toBe(false)
    expect(isValidIpv4('10.0.01.1')).toBe(false)
    expect(isValidIpv4('10.0.0.1; rm -rf /')).toBe(false)
    expect(isValidIpv4('not-an-ip')).toBe(false)
  })

  it('validates contiguous subnet masks and converts to CIDR', () => {
    expect(isValidSubnetMask('255.255.255.0')).toBe(true)
    expect(subnetMaskToCidr('255.255.255.0')).toBe(24)
    expect(subnetMaskToCidr('255.255.0.0')).toBe(16)
    expect(subnetMaskToCidr('255.255.255.128')).toBe(25)
    expect(subnetMaskToCidr('255.255.255.255')).toBe(32)
    expect(isValidSubnetMask('255.0.255.0')).toBe(false)
    expect(() => subnetMaskToCidr('255.0.255.0')).toThrow(/contiguous/i)
  })

  it('parses and validates DNS server lists', () => {
    expect(parseDnsList('')).toEqual([])
    expect(parseDnsList('1.1.1.1, 8.8.8.8')).toEqual(['1.1.1.1', '8.8.8.8'])
    expect(isValidDnsList('1.1.1.1, bad-dns')).toBe(false)
    expect(parseDnsList('999.1.1.1')).toBeNull()
  })

  it('rejects command-injection characters in interface names and SSIDs', () => {
    expect(isSafeInterfaceName('wlan0')).toBe(true)
    expect(isSafeInterfaceName('Wi-Fi')).toBe(true)
    expect(isSafeInterfaceName('Ethernet 2')).toBe(true)
    expect(isSafeInterfaceName('eth0; reboot')).toBe(false)
    expect(isSafeInterfaceName('wlan0 && whoami')).toBe(false)
    expect(isSafeInterfaceName('wlan0$(id)')).toBe(false)

    expect(
      ConnectWifiInputSchema.safeParse({
        iface: 'wlan0',
        ssid: 'Bad\nSSID',
        password: 'pw'
      }).success
    ).toBe(false)

    expect(
      ApplyIpConfigInputSchema.safeParse({
        mode: 'static',
        iface: 'eth0',
        ipAddress: '999.0.0.1',
        subnetMask: '255.255.255.0'
      }).success
    ).toBe(false)
  })

  it('escapes XML special characters and clamps dBm signal percentages', () => {
    expect(escapeXml(`My "WiFi" <A&B> '1'`)).toBe('My &quot;WiFi&quot; &lt;A&amp;B&gt; &apos;1&apos;')
    expect(dbmToSignalPercent(-50)).toBe(100)
    expect(dbmToSignalPercent(-70)).toBe(60)
    expect(dbmToSignalPercent(-110)).toBe(0)
  })
})
