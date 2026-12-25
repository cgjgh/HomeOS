import type { AmbientLightState } from '@shared/systemSchemas'

export interface LuxToBrightnessOptions {
  minPercent?: number
  maxPercent?: number
}

export function luxToBrightnessPercent(lux: number, options: LuxToBrightnessOptions = {}): number {
  const minPercent = options.minPercent ?? 20
  const maxPercent = options.maxPercent ?? 100

  if (!Number.isFinite(lux) || lux <= 1) {
    return minPercent
  }

  const clampedLux = Math.min(1000, lux)
  const norm = Math.log10(clampedLux) / 3
  const mapped = Math.round(minPercent + norm * (maxPercent - minPercent))
  return Math.max(minPercent, Math.min(maxPercent, mapped))
}

export interface AutoBrightnessControllerOptions {
  readAmbientLight: () => Promise<AmbientLightState>
  applyBrightness: (percent: number) => Promise<void>
  pollIntervalMs?: number
  smoothingAlpha?: number
  hysteresisPercent?: number
  minPercent?: number
  maxPercent?: number
  onLog?: (level: 'info' | 'warn', message: string) => void
}

export class AutoBrightnessController {
  private readonly readAmbientLight: () => Promise<AmbientLightState>
  private readonly applyBrightness: (percent: number) => Promise<void>
  private readonly pollIntervalMs: number
  private readonly smoothingAlpha: number
  private readonly hysteresisPercent: number
  private readonly minPercent: number
  private readonly maxPercent: number
  private readonly onLog?: (level: 'info' | 'warn', message: string) => void

  private enabled = false
  private paused = false
  private timer: ReturnType<typeof setInterval> | null = null
  private inFlight = false
  private smoothedLux: number | null = null
  private lastAppliedPercent: number | null = null

  constructor(options: AutoBrightnessControllerOptions) {
    this.readAmbientLight = options.readAmbientLight
    this.applyBrightness = options.applyBrightness
    this.pollIntervalMs = options.pollIntervalMs ?? 3000
    this.smoothingAlpha = options.smoothingAlpha ?? 0.35
    this.hysteresisPercent = options.hysteresisPercent ?? 8
    this.minPercent = options.minPercent ?? 20
    this.maxPercent = options.maxPercent ?? 100
    this.onLog = options.onLog
  }

  public isEnabled(): boolean {
    return this.enabled
  }

  public isPaused(): boolean {
    return this.paused
  }

  public setPaused(paused: boolean): void {
    if (this.paused === paused) return
    this.paused = paused
    if (paused) {
      this.stopTimer()
      return
    }
    if (this.enabled) {
      this.lastAppliedPercent = null
      void this.tick()
      if (this.timer === null && !this.paused && this.enabled) {
        this.timer = setInterval(() => {
          void this.tick()
        }, this.pollIntervalMs)
        this.timer.unref?.()
      }
    }
  }

  public async setEnabled(enabled: boolean): Promise<void> {
    if (enabled) {
      this.stopTimer()
      this.smoothedLux = null
      this.lastAppliedPercent = null
      this.enabled = true
      if (!this.paused) {
        await this.tick()
        if (this.enabled && !this.paused) {
          this.timer = setInterval(() => {
            void this.tick()
          }, this.pollIntervalMs)
          this.timer.unref?.()
        }
      }
      return
    }

    this.stopTimer()
    this.enabled = false
  }

  public async tick(): Promise<boolean> {
    if (this.paused || this.inFlight) return false
    this.inFlight = true
    try {
      const reading = await this.readAmbientLight()
      if (!reading.supported || reading.lux === null || !Number.isFinite(reading.lux)) {
        return false
      }

      this.smoothedLux =
        this.smoothedLux === null
          ? reading.lux
          : this.smoothingAlpha * reading.lux + (1 - this.smoothingAlpha) * this.smoothedLux

      const target = luxToBrightnessPercent(this.smoothedLux, {
        minPercent: this.minPercent,
        maxPercent: this.maxPercent
      })

      if (
        this.lastAppliedPercent === null ||
        Math.abs(target - this.lastAppliedPercent) >= this.hysteresisPercent
      ) {
        await this.applyBrightness(target)
        this.lastAppliedPercent = target
        return true
      }

      return false
    } catch (error) {
      this.onLog?.(
        'warn',
        `Auto-brightness update failed: ${error instanceof Error ? error.message : String(error)}`
      )
      return false
    } finally {
      this.inFlight = false
    }
  }

  public dispose(): void {
    this.stopTimer()
    this.enabled = false
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
  }
}
