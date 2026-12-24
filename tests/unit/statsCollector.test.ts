import { describe, expect, it } from 'vitest'
import { parseProcNetDev } from '@main/system/statsCollector'

describe('parseProcNetDev', () => {
  it('extracts RX and TX byte counters per interface', () => {
    const sample = [
      'Inter-|   Receive                                                |  Transmit',
      ' face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed',
      '    lo:   12345     100    0    0    0     0          0         0    12345     100    0    0    0     0       0          0',
      ' wlan0:  987654    2000    0    0    0     0          0         0   456789    1500    0    0    0     0       0          0'
    ].join('\n')

    const parsed = parseProcNetDev(sample)
    expect(parsed.get('lo')).toEqual({ rxBytes: 12345, txBytes: 12345 })
    expect(parsed.get('wlan0')).toEqual({ rxBytes: 987654, txBytes: 456789 })
  })
})
