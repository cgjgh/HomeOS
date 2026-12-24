import { useCallback, useEffect, useRef } from 'react'

/**
 * Leading + trailing throttle. The first call fires immediately, further calls
 * within `waitMs` are coalesced and the latest arguments fire once the window
 * ends. `flush()` fires any pending call right away (e.g. on pointer release).
 */
export function useThrottledCallback<Args extends unknown[]>(
  fn: (...args: Args) => void,
  waitMs: number
): { call: (...args: Args) => void; flush: () => void } {
  const fnRef = useRef(fn)
  const lastRunRef = useRef(0)
  const timerRef = useRef<number | null>(null)
  const pendingRef = useRef<Args | null>(null)

  useEffect(() => {
    fnRef.current = fn
  }, [fn])

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    []
  )

  const run = useCallback((args: Args) => {
    lastRunRef.current = Date.now()
    pendingRef.current = null
    fnRef.current(...args)
  }, [])

  const flush = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (pendingRef.current) run(pendingRef.current)
  }, [run])

  const call = useCallback(
    (...args: Args) => {
      const elapsed = Date.now() - lastRunRef.current
      if (elapsed >= waitMs && timerRef.current === null) {
        run(args)
        return
      }
      pendingRef.current = args
      if (timerRef.current === null) {
        timerRef.current = window.setTimeout(
          () => {
            timerRef.current = null
            if (pendingRef.current) run(pendingRef.current)
          },
          Math.max(0, waitMs - elapsed)
        )
      }
    },
    [run, waitMs]
  )

  return { call, flush }
}
