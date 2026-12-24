import { useEffect, useState } from 'react'

export function formatClock(date: Date): { time: string; date: string } {
  const time = date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit'
  })
  const formattedDate = date.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric'
  })
  return { time, date: formattedDate }
}

export function useClock(intervalMs = 15000): { time: string; date: string } {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date())
    }, intervalMs)
    return () => window.clearInterval(timer)
  }, [intervalMs])

  return formatClock(now)
}
