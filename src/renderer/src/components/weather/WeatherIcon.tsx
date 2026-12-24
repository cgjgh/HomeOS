import { Icon } from '@iconify/react'
import { getWeatherCodeInfo, type WeatherIconTone } from '@shared/weatherSchemas'
import { cn } from '@/lib/cn'

const TONE_CLASS: Record<WeatherIconTone, string> = {
  sun: 'text-amber-400',
  night: 'text-indigo-300',
  cloud: 'text-sky-300',
  rain: 'text-blue-400',
  snow: 'text-cyan-200',
  storm: 'text-yellow-400',
  fog: 'text-zinc-400'
}

export interface WeatherIconProps {
  code: number
  isDay?: boolean
  className?: string
}

export function WeatherIcon({ code, isDay = true, className }: WeatherIconProps): React.JSX.Element {
  const info = getWeatherCodeInfo(code, isDay)
  return (
    <Icon
      icon={info.icon}
      aria-label={info.label}
      className={cn(TONE_CLASS[info.tone], className)}
    />
  )
}
