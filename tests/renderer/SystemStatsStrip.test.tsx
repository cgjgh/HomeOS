import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SystemStatsStrip, formatUptime } from '@/components/system/SystemStatsStrip'
import { useLockStore } from '@/stores/useLockStore'
import { useSystemStore } from '@/stores/useSystemStore'
import { createMockHomeOsApi } from './mockApi'

describe('SystemStatsStrip', () => {
  beforeEach(() => {
    useSystemStore.setState({ stats: null, statsLoading: false, error: null })
    useLockStore.setState({ isLocked: false })
  })

  it('formats uptime cleanly', () => {
    expect(formatUptime(null)).toBe('—')
    expect(formatUptime(125)).toBe('2m')
    expect(formatUptime(3720)).toBe('1h 2m')
    expect(formatUptime(90060)).toBe('1d 1h 1m')
  })

  it('loads and displays live telemetry metrics', async () => {
    createMockHomeOsApi()
    render(<SystemStatsStrip />)

    await waitFor(() => {
      expect(screen.getByText('24%')).toBeInTheDocument()
    })
    expect(screen.getByText('51.5°C')).toBeInTheDocument()
    expect(screen.getByText('38%')).toBeInTheDocument()
    expect(screen.getByText('31%')).toBeInTheDocument()
    expect(screen.getByText('ShopWiFi')).toBeInTheDocument()
    expect(screen.getByText('1d 1h 1m')).toBeInTheDocument()
    expect(screen.getByText(/↓ 12 KB\/s · ↑ 4 KB\/s/)).toBeInTheDocument()
  })

  it('does not poll stats while the lock screen is active', () => {
    const api = createMockHomeOsApi()
    useLockStore.setState({ isLocked: true })
    render(<SystemStatsStrip />)

    expect(vi.mocked(api.getSystemStats)).not.toHaveBeenCalled()
  })

  it('copies IP address to clipboard on click', async () => {
    createMockHomeOsApi()
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    render(<SystemStatsStrip />)

    await user.click(await screen.findByRole('button', { name: 'Copy IP address' }))
    expect(writeText).toHaveBeenCalledWith('10.0.10.50')
    expect(await screen.findByText('Copied')).toBeInTheDocument()
  })
})
