export interface WallpaperPreset {
  id: string
  name: string
  description: string
  backgroundImage: string
  tone: 'dark' | 'light'
}

function encodeSvgDataUri(svg: string): string {
  const compact = svg.replace(/\s+/g, ' ').trim()
  return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(compact)}")`
}

export const WALLPAPER_PRESETS: readonly WallpaperPreset[] = [
  {
    id: 'cobalt-horizon',
    name: 'Cobalt Horizon',
    description: 'Deep twilight blues with soft mountain silhouettes',
    tone: 'dark',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#0b1224"/>
            <stop offset="50%" stop-color="#132a52"/>
            <stop offset="100%" stop-color="#1d4e89"/>
          </linearGradient>
          <radialGradient id="glow" cx="72%" cy="28%" r="48%">
            <stop offset="0%" stop-color="#60a5fa" stop-opacity="0.45"/>
            <stop offset="60%" stop-color="#2563eb" stop-opacity="0.12"/>
            <stop offset="100%" stop-color="#0b1224" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#sky)"/>
        <rect width="1920" height="1080" fill="url(#glow)"/>
        <path d="M0 780 Q 320 620 640 730 T 1280 680 T 1920 750 L1920 1080 L0 1080Z" fill="#0f2547" fill-opacity="0.72"/>
        <path d="M0 870 Q 420 740 860 850 T 1920 820 L1920 1080 L0 1080Z" fill="#08162e" fill-opacity="0.9"/>
      </svg>
    `)
  },
  {
    id: 'aurora-borealis',
    name: 'Aurora Borealis',
    description: 'Emerald and teal light ribbons across a midnight sky',
    tone: 'dark',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#030712"/>
            <stop offset="55%" stop-color="#06202b"/>
            <stop offset="100%" stop-color="#04111c"/>
          </linearGradient>
          <radialGradient id="a1" cx="25%" cy="35%" r="55%">
            <stop offset="0%" stop-color="#10b981" stop-opacity="0.5"/>
            <stop offset="55%" stop-color="#0d9488" stop-opacity="0.16"/>
            <stop offset="100%" stop-color="#030712" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="a2" cx="76%" cy="28%" r="50%">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.42"/>
            <stop offset="55%" stop-color="#6366f1" stop-opacity="0.18"/>
            <stop offset="100%" stop-color="#030712" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <rect width="1920" height="1080" fill="url(#a1)"/>
        <rect width="1920" height="1080" fill="url(#a2)"/>
        <path d="M-100 540 C 320 260 660 640 1080 380 S 1640 240 2020 460 L2020 680 C 1620 450 1320 710 920 520 S 280 560 -100 740Z" fill="#2dd4bf" fill-opacity="0.16"/>
        <path d="M0 840 L360 720 L680 810 L1060 670 L1460 790 L1920 690 L1920 1080 L0 1080Z" fill="#04101a" fill-opacity="0.92"/>
      </svg>
    `)
  },
  {
    id: 'sunset-ridge',
    name: 'Sunset Ridge',
    description: 'Warm amber dusk fading into plum mountain layers',
    tone: 'dark',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#1e1b4b"/>
            <stop offset="42%" stop-color="#7c2d6f"/>
            <stop offset="72%" stop-color="#ea580c"/>
            <stop offset="100%" stop-color="#fbbf24"/>
          </linearGradient>
          <radialGradient id="sun" cx="50%" cy="62%" r="28%">
            <stop offset="0%" stop-color="#fef3c7" stop-opacity="0.72"/>
            <stop offset="50%" stop-color="#fb923c" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="#ea580c" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#sky)"/>
        <rect width="1920" height="1080" fill="url(#sun)"/>
        <path d="M0 730 L280 610 L620 710 L960 580 L1320 700 L1660 620 L1920 710 L1920 1080 L0 1080Z" fill="#4c1d45" fill-opacity="0.78"/>
        <path d="M0 840 Q 480 730 960 830 T 1920 790 L1920 1080 L0 1080Z" fill="#23112b" fill-opacity="0.92"/>
      </svg>
    `)
  },
  {
    id: 'alpine-mist',
    name: 'Alpine Mist',
    description: 'Calm slate peaks softened by layered fog',
    tone: 'dark',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#1e293b"/>
            <stop offset="50%" stop-color="#334155"/>
            <stop offset="100%" stop-color="#475569"/>
          </linearGradient>
          <radialGradient id="mist" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stop-color="#cbd5e1" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="#1e293b" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#sky)"/>
        <rect width="1920" height="1080" fill="url(#mist)"/>
        <path d="M0 640 L260 500 L540 600 L880 430 L1240 580 L1580 470 L1920 590 L1920 1080 L0 1080Z" fill="#293548" fill-opacity="0.72"/>
        <path d="M0 760 L340 620 L740 740 L1140 600 L1520 730 L1920 650 L1920 1080 L0 1080Z" fill="#1e293b" fill-opacity="0.82"/>
        <path d="M0 890 Q 480 800 980 880 T 1920 840 L1920 1080 L0 1080Z" fill="#0f172a" fill-opacity="0.94"/>
      </svg>
    `)
  },
  {
    id: 'midnight-ocean',
    name: 'Midnight Ocean',
    description: 'Deep indigo currents with subtle luminous waves',
    tone: 'dark',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#050b18"/>
            <stop offset="50%" stop-color="#0c1e3a"/>
            <stop offset="100%" stop-color="#16325b"/>
          </linearGradient>
          <radialGradient id="glint" cx="30%" cy="22%" r="48%">
            <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.32"/>
            <stop offset="65%" stop-color="#1d4ed8" stop-opacity="0.1"/>
            <stop offset="100%" stop-color="#050b18" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <rect width="1920" height="1080" fill="url(#glint)"/>
        <path d="M0 640 C 320 560 640 720 960 640 S 1600 560 1920 650 L1920 1080 L0 1080Z" fill="#0ea5e9" fill-opacity="0.12"/>
        <path d="M0 740 C 360 660 720 820 1080 740 S 1620 660 1920 750 L1920 1080 L0 1080Z" fill="#0b2244" fill-opacity="0.72"/>
        <path d="M0 860 C 420 790 840 920 1260 850 S 1700 810 1920 870 L1920 1080 L0 1080Z" fill="#040d1d" fill-opacity="0.92"/>
      </svg>
    `)
  },
  {
    id: 'soft-dawn',
    name: 'Soft Dawn',
    description: 'Airy pastel sky with warm lavender and blue clouds',
    tone: 'light',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#e0f2fe"/>
            <stop offset="48%" stop-color="#ede9fe"/>
            <stop offset="100%" stop-color="#fce7f3"/>
          </linearGradient>
          <radialGradient id="glow" cx="70%" cy="24%" r="48%">
            <stop offset="0%" stop-color="#fde68a" stop-opacity="0.55"/>
            <stop offset="60%" stop-color="#fbcfe8" stop-opacity="0.18"/>
            <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#sky)"/>
        <rect width="1920" height="1080" fill="url(#glow)"/>
        <path d="M0 780 Q 420 670 860 760 T 1920 730 L1920 1080 L0 1080Z" fill="#c7d2fe" fill-opacity="0.55"/>
        <path d="M0 890 Q 480 800 980 870 T 1920 840 L1920 1080 L0 1080Z" fill="#a5b4fc" fill-opacity="0.45"/>
      </svg>
    `)
  }
]

export function getWallpaperPreset(id: string | null | undefined): WallpaperPreset | undefined {
  if (!id) return undefined
  return WALLPAPER_PRESETS.find((preset) => preset.id === id)
}
