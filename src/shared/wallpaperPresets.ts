import type { WallpaperGradientConfig, WallpaperGradientStyle } from './wallpaperSchemas'

export type WallpaperPresetCategory = 'live' | 'mesh' | 'landscapes' | 'abstract' | 'light'

export interface WallpaperPresetCategoryMeta {
  id: WallpaperPresetCategory
  label: string
  icon: string
}

export const WALLPAPER_PRESET_CATEGORIES: readonly WallpaperPresetCategoryMeta[] = [
  { id: 'live', label: 'Live', icon: 'lucide:sparkles' },
  { id: 'mesh', label: 'Mesh & Silk', icon: 'lucide:waves' },
  { id: 'landscapes', label: 'Landscapes', icon: 'lucide:mountain' },
  { id: 'abstract', label: 'Abstract', icon: 'lucide:shapes' },
  { id: 'light', label: 'Light & Airy', icon: 'lucide:sun' }
]

export type WallpaperOrbAnimation = 'drift-a' | 'drift-b' | 'drift-c' | 'breathe'

export interface WallpaperPresetOrb {
  color: string
  midColor?: string
  size: string
  top: string
  left: string
  opacity: number
  animation: WallpaperOrbAnimation
  durationSec: number
}

export interface WallpaperPreset {
  id: string
  name: string
  description: string
  category: WallpaperPresetCategory
  tone: 'dark' | 'light'
  baseColor?: string
  backgroundImage: string
  animatedOrbs?: readonly WallpaperPresetOrb[]
}

export interface GradientPalettePreset {
  id: string
  name: string
  tone: 'dark' | 'light'
  colors: readonly string[]
  style: WallpaperGradientStyle
  angle: number
}

export interface ResolvedGradientVisual {
  baseColor: string
  backgroundImage: string
  animatedOrbs?: WallpaperPresetOrb[]
}

function encodeSvgDataUri(svg: string): string {
  const compact = svg.replace(/\s+/g, ' ').trim()
  return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(compact)}")`
}

export const WALLPAPER_PRESETS: readonly WallpaperPreset[] = [
  // ---------------------------------------------------------------------------
  // Live Ambient Motion (5) — GPU-composited radial orbs over rich SVG bases
  // ---------------------------------------------------------------------------
  {
    id: 'living-aurora',
    name: 'Living Aurora',
    description: 'Drifting emerald, aqua, and violet light curtains over polar night',
    category: 'live',
    tone: 'dark',
    baseColor: '#040914',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#030711"/>
            <stop offset="55%" stop-color="#071a2b"/>
            <stop offset="100%" stop-color="#051320"/>
          </linearGradient>
          <filter id="blur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="56"/>
          </filter>
          <linearGradient id="ribbon" x1="0" y1="0" x2="1" y2="0.2">
            <stop offset="0%" stop-color="#10b981" stop-opacity="0.05"/>
            <stop offset="35%" stop-color="#2dd4bf" stop-opacity="0.42"/>
            <stop offset="68%" stop-color="#38bdf8" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="#8b5cf6" stop-opacity="0.08"/>
          </linearGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#sky)"/>
        <g fill="#e2e8f0">
          <circle cx="180" cy="140" r="1.4" opacity="0.55"/>
          <circle cx="420" cy="95" r="1.1" opacity="0.4"/>
          <circle cx="710" cy="175" r="1.6" opacity="0.65"/>
          <circle cx="1010" cy="110" r="1.2" opacity="0.45"/>
          <circle cx="1290" cy="160" r="1.5" opacity="0.6"/>
          <circle cx="1540" cy="88" r="1.2" opacity="0.5"/>
          <circle cx="1760" cy="195" r="1.4" opacity="0.55"/>
          <circle cx="300" cy="285" r="1" opacity="0.35"/>
          <circle cx="1640" cy="290" r="1.1" opacity="0.4"/>
        </g>
        <path d="M-120 460 C 260 220 620 560 1040 310 S 1620 200 2040 420 L 2040 610 C 1640 410 1290 660 880 470 S 260 510 -120 670Z" fill="url(#ribbon)" filter="url(#blur)"/>
        <path d="M0 890 Q 480 800 960 870 T 1920 840 L1920 1080 L0 1080Z" fill="#030912" fill-opacity="0.88"/>
      </svg>
    `),
    animatedOrbs: [
      {
        color: '#10b981',
        midColor: 'rgba(13, 148, 136, 0.28)',
        size: '68vw',
        top: '-18%',
        left: '-10%',
        opacity: 0.42,
        animation: 'drift-a',
        durationSec: 22
      },
      {
        color: '#38bdf8',
        midColor: 'rgba(14, 165, 233, 0.22)',
        size: '62vw',
        top: '12%',
        left: '38%',
        opacity: 0.36,
        animation: 'drift-b',
        durationSec: 26
      },
      {
        color: '#8b5cf6',
        midColor: 'rgba(99, 102, 241, 0.2)',
        size: '56vw',
        top: '-12%',
        left: '56%',
        opacity: 0.3,
        animation: 'drift-c',
        durationSec: 30
      },
      {
        color: '#2dd4bf',
        midColor: 'rgba(45, 212, 191, 0.14)',
        size: '50vw',
        top: '44%',
        left: '14%',
        opacity: 0.24,
        animation: 'breathe',
        durationSec: 18
      }
    ]
  },
  {
    id: 'liquid-silk',
    name: 'Liquid Silk',
    description: 'Flowing obsidian, cobalt, amethyst, and rose-gold light pools',
    category: 'live',
    tone: 'dark',
    baseColor: '#090916',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="base" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#090916"/>
            <stop offset="48%" stop-color="#13122c"/>
            <stop offset="100%" stop-color="#0c1324"/>
          </linearGradient>
          <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="48"/>
          </filter>
          <linearGradient id="silk" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#6366f1" stop-opacity="0.28"/>
            <stop offset="52%" stop-color="#c084fc" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="#f472b6" stop-opacity="0.2"/>
          </linearGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#base)"/>
        <path d="M-120 720 C 320 420 780 960 1240 520 S 1760 220 2060 360 L 2060 1120 L -120 1120Z" fill="url(#silk)" filter="url(#soft)"/>
      </svg>
    `),
    animatedOrbs: [
      {
        color: '#6366f1',
        midColor: 'rgba(59, 130, 246, 0.24)',
        size: '64vw',
        top: '-22%',
        left: '-8%',
        opacity: 0.44,
        animation: 'drift-b',
        durationSec: 24
      },
      {
        color: '#c084fc',
        midColor: 'rgba(168, 85, 247, 0.2)',
        size: '58vw',
        top: '28%',
        left: '48%',
        opacity: 0.36,
        animation: 'drift-a',
        durationSec: 28
      },
      {
        color: '#f472b6',
        midColor: 'rgba(244, 114, 182, 0.16)',
        size: '46vw',
        top: '46%',
        left: '-6%',
        opacity: 0.28,
        animation: 'drift-c',
        durationSec: 32
      },
      {
        color: '#38bdf8',
        midColor: 'rgba(56, 189, 248, 0.14)',
        size: '44vw',
        top: '-10%',
        left: '62%',
        opacity: 0.26,
        animation: 'breathe',
        durationSec: 20
      }
    ]
  },
  {
    id: 'solar-drift',
    name: 'Solar Drift',
    description: 'Warm amber-gold embers drifting through deep twilight plum',
    category: 'live',
    tone: 'dark',
    baseColor: '#160d18',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#140b18"/>
            <stop offset="50%" stop-color="#2b1228"/>
            <stop offset="100%" stop-color="#1c0f16"/>
          </linearGradient>
          <radialGradient id="core" cx="62%" cy="48%" r="55%">
            <stop offset="0%" stop-color="#fb923c" stop-opacity="0.34"/>
            <stop offset="55%" stop-color="#be123c" stop-opacity="0.16"/>
            <stop offset="100%" stop-color="#140b18" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <rect width="1920" height="1080" fill="url(#core)"/>
      </svg>
    `),
    animatedOrbs: [
      {
        color: '#f97316',
        midColor: 'rgba(234, 88, 12, 0.24)',
        size: '62vw',
        top: '10%',
        left: '42%',
        opacity: 0.4,
        animation: 'drift-a',
        durationSec: 25
      },
      {
        color: '#f59e0b',
        midColor: 'rgba(251, 191, 36, 0.16)',
        size: '48vw',
        top: '40%',
        left: '6%',
        opacity: 0.3,
        animation: 'drift-c',
        durationSec: 29
      },
      {
        color: '#e11d48',
        midColor: 'rgba(190, 24, 93, 0.2)',
        size: '58vw',
        top: '-22%',
        left: '-8%',
        opacity: 0.36,
        animation: 'drift-b',
        durationSec: 23
      }
    ]
  },
  {
    id: 'bioluminescent-tide',
    name: 'Bioluminescent Tide',
    description: 'Deep abyssal navy with softly pulsing turquoise luminescence',
    category: 'live',
    tone: 'dark',
    baseColor: '#030b16',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#020812"/>
            <stop offset="55%" stop-color="#061f33"/>
            <stop offset="100%" stop-color="#03101d"/>
          </linearGradient>
          <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="40"/>
          </filter>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <path d="M0 640 C 420 520 820 760 1280 610 S 1740 540 1920 620 L1920 800 C 1540 700 1180 860 760 730 S 260 760 0 820Z" fill="#06b6d4" fill-opacity="0.16" filter="url(#glow)"/>
      </svg>
    `),
    animatedOrbs: [
      {
        color: '#06b6d4',
        midColor: 'rgba(14, 165, 233, 0.24)',
        size: '64vw',
        top: '28%',
        left: '28%',
        opacity: 0.38,
        animation: 'drift-b',
        durationSec: 27
      },
      {
        color: '#2dd4bf',
        midColor: 'rgba(20, 184, 166, 0.2)',
        size: '52vw',
        top: '-14%',
        left: '6%',
        opacity: 0.32,
        animation: 'breathe',
        durationSec: 19
      },
      {
        color: '#2563eb',
        midColor: 'rgba(29, 78, 216, 0.22)',
        size: '58vw',
        top: '-16%',
        left: '52%',
        opacity: 0.34,
        animation: 'drift-a',
        durationSec: 24
      }
    ]
  },
  {
    id: 'prism-breeze',
    name: 'Prism Breeze',
    description: 'Luminous pearl canvas with gently drifting pastel sky and peach',
    category: 'live',
    tone: 'light',
    baseColor: '#f1f5fb',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#f0f9ff"/>
            <stop offset="50%" stop-color="#f5f3ff"/>
            <stop offset="100%" stop-color="#fff1f2"/>
          </linearGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
      </svg>
    `),
    animatedOrbs: [
      {
        color: '#7dd3fc',
        midColor: 'rgba(186, 230, 253, 0.38)',
        size: '66vw',
        top: '-22%',
        left: '-12%',
        opacity: 0.56,
        animation: 'drift-a',
        durationSec: 24
      },
      {
        color: '#c4b5fd',
        midColor: 'rgba(221, 214, 254, 0.34)',
        size: '58vw',
        top: '20%',
        left: '46%',
        opacity: 0.48,
        animation: 'drift-b',
        durationSec: 28
      },
      {
        color: '#fbcfe8',
        midColor: 'rgba(253, 230, 138, 0.28)',
        size: '54vw',
        top: '40%',
        left: '0%',
        opacity: 0.48,
        animation: 'drift-c',
        durationSec: 26
      }
    ]
  },

  // ---------------------------------------------------------------------------
  // Mesh & Silk (5)
  // ---------------------------------------------------------------------------
  {
    id: 'velvet-nebula',
    name: 'Velvet Nebula',
    description: 'Deep cosmic indigo infused with magenta and violet silk clouds',
    category: 'mesh',
    tone: 'dark',
    baseColor: '#09061a',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#070516"/>
            <stop offset="55%" stop-color="#140c30"/>
            <stop offset="100%" stop-color="#0d0821"/>
          </linearGradient>
          <radialGradient id="m1" cx="22%" cy="32%" r="48%">
            <stop offset="0%" stop-color="#7c3aed" stop-opacity="0.62"/>
            <stop offset="60%" stop-color="#4c1d95" stop-opacity="0.18"/>
            <stop offset="100%" stop-color="#070516" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="m2" cx="78%" cy="68%" r="52%">
            <stop offset="0%" stop-color="#db2777" stop-opacity="0.48"/>
            <stop offset="55%" stop-color="#9d174d" stop-opacity="0.14"/>
            <stop offset="100%" stop-color="#070516" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="m3" cx="62%" cy="22%" r="36%">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.3"/>
            <stop offset="100%" stop-color="#070516" stop-opacity="0"/>
          </radialGradient>
          <filter id="blur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="52"/>
          </filter>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <rect width="1920" height="1080" fill="url(#m1)"/>
        <rect width="1920" height="1080" fill="url(#m2)"/>
        <rect width="1920" height="1080" fill="url(#m3)"/>
        <path d="M-80 650 C 360 320 780 800 1240 420 S 1760 280 2020 510 L2020 760 C 1600 540 1220 920 780 640 S 220 680 -80 860Z" fill="#a855f7" fill-opacity="0.16" filter="url(#blur)"/>
      </svg>
    `)
  },
  {
    id: 'emerald-glass',
    name: 'Emerald Glass',
    description: 'Layered forest jade and sea-glass folds with subtle cyan sheen',
    category: 'mesh',
    tone: 'dark',
    baseColor: '#04120f',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#03110e"/>
            <stop offset="50%" stop-color="#062922"/>
            <stop offset="100%" stop-color="#081f2c"/>
          </linearGradient>
          <radialGradient id="g1" cx="72%" cy="24%" r="48%">
            <stop offset="0%" stop-color="#34d399" stop-opacity="0.48"/>
            <stop offset="58%" stop-color="#059669" stop-opacity="0.15"/>
            <stop offset="100%" stop-color="#03110e" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="g2" cx="20%" cy="76%" r="50%">
            <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.34"/>
            <stop offset="60%" stop-color="#0f766e" stop-opacity="0.12"/>
            <stop offset="100%" stop-color="#03110e" stop-opacity="0"/>
          </radialGradient>
          <linearGradient id="fold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#6ee7b7" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="#042f2e" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <rect width="1920" height="1080" fill="url(#g1)"/>
        <rect width="1920" height="1080" fill="url(#g2)"/>
        <path d="M0 440 Q 520 260 980 540 T 1920 340 L1920 1080 L0 1080Z" fill="url(#fold)"/>
        <path d="M0 680 Q 480 520 1040 760 T 1920 620 L1920 1080 L0 1080Z" fill="#021411" fill-opacity="0.42"/>
      </svg>
    `)
  },
  {
    id: 'copper-dusk',
    name: 'Copper Dusk',
    description: 'Brushed bronze, warm espresso, and amber satin ribbons',
    category: 'mesh',
    tone: 'dark',
    baseColor: '#140c0a',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#120b09"/>
            <stop offset="48%" stop-color="#291512"/>
            <stop offset="100%" stop-color="#1a0f12"/>
          </linearGradient>
          <radialGradient id="c1" cx="76%" cy="30%" r="50%">
            <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.46"/>
            <stop offset="52%" stop-color="#b45309" stop-opacity="0.18"/>
            <stop offset="100%" stop-color="#120b09" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="c2" cx="24%" cy="74%" r="48%">
            <stop offset="0%" stop-color="#ea580c" stop-opacity="0.34"/>
            <stop offset="60%" stop-color="#7c2d12" stop-opacity="0.12"/>
            <stop offset="100%" stop-color="#120b09" stop-opacity="0"/>
          </radialGradient>
          <filter id="s" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="44"/>
          </filter>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <rect width="1920" height="1080" fill="url(#c1)"/>
        <rect width="1920" height="1080" fill="url(#c2)"/>
        <path d="M-80 620 C 380 340 820 760 1320 420 S 1760 320 2020 460 L2020 690 C 1640 540 1240 840 780 580 S 260 660 -80 810Z" fill="#fdba74" fill-opacity="0.14" filter="url(#s)"/>
      </svg>
    `)
  },
  {
    id: 'nordic-frost',
    name: 'Nordic Frost',
    description: 'Frosted arctic slate brushed with glacial blue and silver light',
    category: 'mesh',
    tone: 'dark',
    baseColor: '#0e1726',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#0b1220"/>
            <stop offset="52%" stop-color="#17263c"/>
            <stop offset="100%" stop-color="#1e334d"/>
          </linearGradient>
          <radialGradient id="f1" cx="30%" cy="22%" r="52%">
            <stop offset="0%" stop-color="#bae6fd" stop-opacity="0.34"/>
            <stop offset="55%" stop-color="#38bdf8" stop-opacity="0.12"/>
            <stop offset="100%" stop-color="#0b1220" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="f2" cx="80%" cy="76%" r="48%">
            <stop offset="0%" stop-color="#94a3b8" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="#0b1220" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <rect width="1920" height="1080" fill="url(#f1)"/>
        <rect width="1920" height="1080" fill="url(#f2)"/>
        <path d="M0 580 Q 480 410 960 610 T 1920 460 L1920 1080 L0 1080Z" fill="#e0f2fe" fill-opacity="0.06"/>
        <path d="M0 760 Q 520 620 1120 790 T 1920 690 L1920 1080 L0 1080Z" fill="#0b1220" fill-opacity="0.36"/>
      </svg>
    `)
  },
  {
    id: 'rose-noir',
    name: 'Rose Noir',
    description: 'Smoky charcoal velvet illuminated by blush rose and wine tones',
    category: 'mesh',
    tone: 'dark',
    baseColor: '#110b10',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#0d090e"/>
            <stop offset="50%" stop-color="#20111a"/>
            <stop offset="100%" stop-color="#140c14"/>
          </linearGradient>
          <radialGradient id="r1" cx="68%" cy="32%" r="48%">
            <stop offset="0%" stop-color="#f43f5e" stop-opacity="0.44"/>
            <stop offset="55%" stop-color="#9f1239" stop-opacity="0.16"/>
            <stop offset="100%" stop-color="#0d090e" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="r2" cx="24%" cy="72%" r="44%">
            <stop offset="0%" stop-color="#fda4af" stop-opacity="0.22"/>
            <stop offset="55%" stop-color="#881337" stop-opacity="0.1"/>
            <stop offset="100%" stop-color="#0d090e" stop-opacity="0"/>
          </radialGradient>
          <filter id="rf" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="46"/>
          </filter>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <rect width="1920" height="1080" fill="url(#r1)"/>
        <rect width="1920" height="1080" fill="url(#r2)"/>
        <ellipse cx="1180" cy="430" rx="520" ry="180" transform="rotate(-14 1180 430)" fill="#fb7185" fill-opacity="0.16" filter="url(#rf)"/>
      </svg>
    `)
  },

  // ---------------------------------------------------------------------------
  // Landscapes (6) — preserves all 5 legacy landscape IDs with richer artwork
  // ---------------------------------------------------------------------------
  {
    id: 'cobalt-horizon',
    name: 'Cobalt Horizon',
    description: 'Moonlit twilight blues with layered peaks and a reflective fjord',
    category: 'landscapes',
    tone: 'dark',
    baseColor: '#091122',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0%" stop-color="#070d1b"/>
            <stop offset="46%" stop-color="#11284e"/>
            <stop offset="74%" stop-color="#1d4f8a"/>
            <stop offset="100%" stop-color="#0a1932"/>
          </linearGradient>
          <radialGradient id="moonHalo" cx="73%" cy="27%" r="36%">
            <stop offset="0%" stop-color="#e0f2fe" stop-opacity="0.58"/>
            <stop offset="22%" stop-color="#60a5fa" stop-opacity="0.3"/>
            <stop offset="62%" stop-color="#2563eb" stop-opacity="0.08"/>
            <stop offset="100%" stop-color="#070d1b" stop-opacity="0"/>
          </radialGradient>
          <linearGradient id="haze" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#93c5fd" stop-opacity="0"/>
            <stop offset="50%" stop-color="#60a5fa" stop-opacity="0.18"/>
            <stop offset="100%" stop-color="#0c1e3c" stop-opacity="0"/>
          </linearGradient>
          <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#143260"/>
            <stop offset="100%" stop-color="#050d1e"/>
          </linearGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#sky)"/>
        <rect width="1920" height="1080" fill="url(#moonHalo)"/>
        <g fill="#f1f5f9">
          <circle cx="150" cy="120" r="1.4" opacity="0.6"/>
          <circle cx="340" cy="210" r="1.1" opacity="0.45"/>
          <circle cx="520" cy="95" r="1.5" opacity="0.65"/>
          <circle cx="810" cy="145" r="1.2" opacity="0.5"/>
          <circle cx="1040" cy="80" r="1.3" opacity="0.55"/>
          <circle cx="1180" cy="240" r="1" opacity="0.4"/>
          <circle cx="1630" cy="130" r="1.5" opacity="0.6"/>
          <circle cx="1790" cy="250" r="1.1" opacity="0.45"/>
          <circle cx="240" cy="340" r="1" opacity="0.3"/>
          <circle cx="920" cy="300" r="1.1" opacity="0.35"/>
        </g>
        <circle cx="1402" cy="292" r="28" fill="#f0f9ff" opacity="0.88"/>
        <circle cx="1414" cy="284" r="26" fill="#14315c" opacity="0.85"/>
        <path d="M0 680 L220 560 L440 650 L720 520 L980 640 L1260 540 L1540 630 L1760 555 L1920 620 L1920 820 L0 820Z" fill="#173866" fill-opacity="0.72"/>
        <rect y="580" width="1920" height="220" fill="url(#haze)"/>
        <path d="M0 740 Q 280 615 580 715 T 1180 665 T 1920 725 L1920 860 L0 860Z" fill="#0d2344" fill-opacity="0.88"/>
        <rect y="820" width="1920" height="260" fill="url(#water)"/>
        <ellipse cx="1402" cy="895" rx="180" ry="6" fill="#93c5fd" opacity="0.18"/>
        <ellipse cx="1402" cy="925" rx="120" ry="4" fill="#bfdbfe" opacity="0.13"/>
        <path d="M0 890 Q 420 770 860 870 T 1920 845 L1920 1080 L0 1080Z" fill="#061226" fill-opacity="0.94"/>
      </svg>
    `)
  },
  {
    id: 'aurora-borealis',
    name: 'Aurora Borealis',
    description: 'Emerald and teal light curtains shimmering over alpine peaks',
    category: 'landscapes',
    tone: 'dark',
    baseColor: '#030812',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#020611"/>
            <stop offset="48%" stop-color="#062230"/>
            <stop offset="80%" stop-color="#051826"/>
            <stop offset="100%" stop-color="#020912"/>
          </linearGradient>
          <radialGradient id="a1" cx="28%" cy="34%" r="54%">
            <stop offset="0%" stop-color="#10b981" stop-opacity="0.54"/>
            <stop offset="52%" stop-color="#0d9488" stop-opacity="0.18"/>
            <stop offset="100%" stop-color="#020611" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="a2" cx="76%" cy="28%" r="48%">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.45"/>
            <stop offset="54%" stop-color="#6366f1" stop-opacity="0.18"/>
            <stop offset="100%" stop-color="#020611" stop-opacity="0"/>
          </radialGradient>
          <filter id="ab" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="32"/>
          </filter>
          <linearGradient id="curtain" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#10b981" stop-opacity="0.08"/>
            <stop offset="30%" stop-color="#34d399" stop-opacity="0.46"/>
            <stop offset="62%" stop-color="#2dd4bf" stop-opacity="0.38"/>
            <stop offset="100%" stop-color="#818cf8" stop-opacity="0.16"/>
          </linearGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <rect width="1920" height="1080" fill="url(#a1)"/>
        <rect width="1920" height="1080" fill="url(#a2)"/>
        <g fill="#f8fafc">
          <circle cx="140" cy="120" r="1.4" opacity="0.6"/>
          <circle cx="380" cy="80" r="1.2" opacity="0.5"/>
          <circle cx="620" cy="165" r="1.5" opacity="0.65"/>
          <circle cx="910" cy="95" r="1.1" opacity="0.45"/>
          <circle cx="1140" cy="180" r="1.4" opacity="0.55"/>
          <circle cx="1420" cy="92" r="1.2" opacity="0.5"/>
          <circle cx="1690" cy="160" r="1.5" opacity="0.65"/>
          <circle cx="1820" cy="280" r="1" opacity="0.4"/>
        </g>
        <path d="M-100 500 C 300 220 650 610 1070 330 S 1640 190 2020 420 L2020 660 C 1620 430 1320 690 920 500 S 280 540 -100 720Z" fill="url(#curtain)" filter="url(#ab)"/>
        <path d="M-60 440 C 360 280 760 520 1200 280 S 1680 260 2000 390 L2000 470 C 1660 350 1200 410 760 580 S 280 410 -60 540Z" fill="#6ee7b7" fill-opacity="0.2" filter="url(#ab)"/>
        <path d="M0 780 L280 650 L540 740 L840 600 L1180 735 L1500 620 L1760 725 L1920 660 L1920 1080 L0 1080Z" fill="#061b28" fill-opacity="0.82"/>
        <path d="M0 845 L360 725 L680 815 L1060 675 L1460 795 L1920 695 L1920 1080 L0 1080Z" fill="#030d16" fill-opacity="0.94"/>
        <rect y="925" width="1920" height="155" fill="#041923" fill-opacity="0.65"/>
        <ellipse cx="640" cy="968" rx="340" ry="18" fill="#10b981" fill-opacity="0.1" filter="url(#ab)"/>
      </svg>
    `)
  },
  {
    id: 'sunset-ridge',
    name: 'Sunset Ridge',
    description: 'Radiant coral-amber dusk fading across five plum mountain ridges',
    category: 'landscapes',
    tone: 'dark',
    baseColor: '#1f102b',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#17153b"/>
            <stop offset="36%" stop-color="#6b2768"/>
            <stop offset="62%" stop-color="#d94664"/>
            <stop offset="80%" stop-color="#f97316"/>
            <stop offset="100%" stop-color="#fcd34d"/>
          </linearGradient>
          <radialGradient id="sun" cx="50%" cy="62%" r="32%">
            <stop offset="0%" stop-color="#fef9c3" stop-opacity="0.88"/>
            <stop offset="28%" stop-color="#fde047" stop-opacity="0.45"/>
            <stop offset="62%" stop-color="#fb923c" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="#ea580c" stop-opacity="0"/>
          </radialGradient>
          <filter id="cb" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="22"/>
          </filter>
        </defs>
        <rect width="1920" height="1080" fill="url(#sky)"/>
        <rect width="1920" height="1080" fill="url(#sun)"/>
        <circle cx="960" cy="672" r="96" fill="#fef3c7" opacity="0.8"/>
        <ellipse cx="420" cy="310" rx="280" ry="26" fill="#fbcfe8" opacity="0.16" filter="url(#cb)"/>
        <ellipse cx="1440" cy="370" rx="340" ry="30" fill="#fed7aa" opacity="0.18" filter="url(#cb)"/>
        <path d="M0 675 L240 585 L520 655 L820 560 L1140 650 L1460 568 L1740 640 L1920 595 L1920 1080 L0 1080Z" fill="#7c2d6f" fill-opacity="0.56"/>
        <path d="M0 735 L290 618 L630 715 L960 585 L1310 702 L1660 622 L1920 712 L1920 1080 L0 1080Z" fill="#521d4f" fill-opacity="0.78"/>
        <path d="M0 805 Q 380 710 780 800 T 1560 760 T 1920 790 L1920 1080 L0 1080Z" fill="#321336" fill-opacity="0.88"/>
        <path d="M0 885 Q 480 795 960 880 T 1920 845 L1920 1080 L0 1080Z" fill="#180a20" fill-opacity="0.96"/>
      </svg>
    `)
  },
  {
    id: 'alpine-mist',
    name: 'Alpine Mist',
    description: 'Calm moonlight over layered slate peaks softened by valley fog',
    category: 'landscapes',
    tone: 'dark',
    baseColor: '#131d2d',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0%" stop-color="#0f172a"/>
            <stop offset="48%" stop-color="#283548"/>
            <stop offset="100%" stop-color="#475569"/>
          </linearGradient>
          <radialGradient id="mist" cx="52%" cy="36%" r="58%">
            <stop offset="0%" stop-color="#e2e8f0" stop-opacity="0.34"/>
            <stop offset="55%" stop-color="#94a3b8" stop-opacity="0.14"/>
            <stop offset="100%" stop-color="#1e293b" stop-opacity="0"/>
          </radialGradient>
          <linearGradient id="fog" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#cbd5e1" stop-opacity="0"/>
            <stop offset="50%" stop-color="#cbd5e1" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="#1e293b" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#sky)"/>
        <rect width="1920" height="1080" fill="url(#mist)"/>
        <path d="M0 615 L250 475 L540 585 L880 410 L1240 565 L1580 450 L1920 570 L1920 1080 L0 1080Z" fill="#334155" fill-opacity="0.7"/>
        <rect y="520" width="1920" height="160" fill="url(#fog)"/>
        <path d="M0 725 L340 595 L740 715 L1140 575 L1520 705 L1920 625 L1920 1080 L0 1080Z" fill="#243043" fill-opacity="0.82"/>
        <rect y="655" width="1920" height="160" fill="url(#fog)"/>
        <path d="M0 830 Q 440 740 940 825 T 1920 790 L1920 1080 L0 1080Z" fill="#172032" fill-opacity="0.9"/>
        <path d="M0 915 Q 520 845 1040 910 T 1920 885 L1920 1080 L0 1080Z" fill="#0b1120" fill-opacity="0.96"/>
      </svg>
    `)
  },
  {
    id: 'midnight-ocean',
    name: 'Midnight Ocean',
    description: 'Starlit indigo currents with luminous silver-cyan wave crests',
    category: 'landscapes',
    tone: 'dark',
    baseColor: '#050b18',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0%" stop-color="#040814"/>
            <stop offset="50%" stop-color="#0b1d39"/>
            <stop offset="100%" stop-color="#132e54"/>
          </linearGradient>
          <radialGradient id="glint" cx="32%" cy="24%" r="48%">
            <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.34"/>
            <stop offset="60%" stop-color="#1d4ed8" stop-opacity="0.12"/>
            <stop offset="100%" stop-color="#040814" stop-opacity="0"/>
          </radialGradient>
          <filter id="wb" x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation="10"/>
          </filter>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <rect width="1920" height="1080" fill="url(#glint)"/>
        <g fill="#e2e8f0">
          <circle cx="210" cy="110" r="1.4" opacity="0.55"/>
          <circle cx="490" cy="180" r="1.1" opacity="0.4"/>
          <circle cx="780" cy="95" r="1.5" opacity="0.6"/>
          <circle cx="1110" cy="145" r="1.2" opacity="0.45"/>
          <circle cx="1450" cy="110" r="1.4" opacity="0.55"/>
          <circle cx="1710" cy="205" r="1.1" opacity="0.45"/>
        </g>
        <path d="M0 615 C 320 535 640 695 960 615 S 1600 535 1920 625 L1920 1080 L0 1080Z" fill="#0ea5e9" fill-opacity="0.16"/>
        <path d="M0 620 C 320 540 640 700 960 620 S 1600 540 1920 630" fill="none" stroke="#7dd3fc" stroke-width="3" stroke-opacity="0.34" filter="url(#wb)"/>
        <path d="M0 725 C 360 645 720 805 1080 725 S 1620 645 1920 735 L1920 1080 L0 1080Z" fill="#0c264a" fill-opacity="0.8"/>
        <path d="M0 728 C 360 648 720 808 1080 728 S 1620 648 1920 738" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-opacity="0.28"/>
        <path d="M0 845 C 420 775 840 905 1260 835 S 1700 795 1920 855 L1920 1080 L0 1080Z" fill="#06142a" fill-opacity="0.92"/>
        <path d="M0 935 C 460 885 920 975 1380 925 S 1740 905 1920 940 L1920 1080 L0 1080Z" fill="#020916" fill-opacity="0.96"/>
      </svg>
    `)
  },
  {
    id: 'desert-twilight',
    name: 'Desert Twilight',
    description: 'Sculpted terracotta and amethyst dunes under a starry dusk sky',
    category: 'landscapes',
    tone: 'dark',
    baseColor: '#1b1124',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#120d26"/>
            <stop offset="42%" stop-color="#3b1d4a"/>
            <stop offset="72%" stop-color="#9a3c58"/>
            <stop offset="100%" stop-color="#e07a5f"/>
          </linearGradient>
          <linearGradient id="d1" x1="0" y1="0" x2="1" y2="0.4">
            <stop offset="0%" stop-color="#a24c48"/>
            <stop offset="100%" stop-color="#5d2642"/>
          </linearGradient>
          <linearGradient id="d2" x1="0" y1="0" x2="1" y2="0.3">
            <stop offset="0%" stop-color="#6a2a3e"/>
            <stop offset="100%" stop-color="#2c132d"/>
          </linearGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#sky)"/>
        <g fill="#fef3c7">
          <circle cx="260" cy="130" r="1.4" opacity="0.65"/>
          <circle cx="520" cy="210" r="1" opacity="0.45"/>
          <circle cx="840" cy="115" r="1.5" opacity="0.7"/>
          <circle cx="1160" cy="165" r="1.2" opacity="0.5"/>
          <circle cx="1480" cy="95" r="1.3" opacity="0.6"/>
          <circle cx="1710" cy="230" r="1.1" opacity="0.45"/>
        </g>
        <circle cx="1360" cy="310" r="46" fill="#fde68a" opacity="0.22"/>
        <circle cx="1360" cy="310" r="24" fill="#fef3c7" opacity="0.82"/>
        <path d="M0 720 C 420 560 760 740 1180 610 S 1640 650 1920 595 L1920 1080 L0 1080Z" fill="url(#d1)"/>
        <path d="M0 820 C 360 690 780 860 1240 720 S 1680 780 1920 735 L1920 1080 L0 1080Z" fill="url(#d2)"/>
        <path d="M0 905 C 480 810 920 960 1440 855 S 1760 885 1920 860 L1920 1080 L0 1080Z" fill="#1a0b1d"/>
      </svg>
    `)
  },

  // ---------------------------------------------------------------------------
  // Abstract (2)
  // ---------------------------------------------------------------------------
  {
    id: 'obsidian-contour',
    name: 'Obsidian Contour',
    description: 'Sleek dark carbon topographic contours with subtle indigo edge glow',
    category: 'abstract',
    tone: 'dark',
    baseColor: '#090a0f',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#07080d"/>
            <stop offset="50%" stop-color="#0f1320"/>
            <stop offset="100%" stop-color="#080a10"/>
          </linearGradient>
          <radialGradient id="g1" cx="76%" cy="22%" r="45%">
            <stop offset="0%" stop-color="#6366f1" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="#07080d" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="g2" cx="18%" cy="82%" r="42%">
            <stop offset="0%" stop-color="#06b6d4" stop-opacity="0.2"/>
            <stop offset="100%" stop-color="#07080d" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <rect width="1920" height="1080" fill="url(#g1)"/>
        <rect width="1920" height="1080" fill="url(#g2)"/>
        <g fill="none" stroke-width="2">
          <path d="M-60 220 C 320 60 660 400 1080 180 S 1640 80 1980 260" stroke="#818cf8" stroke-opacity="0.22"/>
          <path d="M-60 320 C 340 160 690 480 1120 270 S 1640 180 1980 350" stroke="#6366f1" stroke-opacity="0.18"/>
          <path d="M-60 420 C 360 260 720 560 1150 360 S 1640 280 1980 440" stroke="#38bdf8" stroke-opacity="0.16"/>
          <path d="M-60 520 C 380 360 750 640 1180 450 S 1640 380 1980 530" stroke="#38bdf8" stroke-opacity="0.14"/>
          <path d="M-60 620 C 400 460 780 720 1210 540 S 1640 480 1980 620" stroke="#22d3ee" stroke-opacity="0.12"/>
          <path d="M-60 720 C 420 560 810 800 1240 630 S 1640 580 1980 710" stroke="#818cf8" stroke-opacity="0.1"/>
          <path d="M-60 820 C 440 660 840 880 1270 720 S 1640 680 1980 800" stroke="#6366f1" stroke-opacity="0.09"/>
          <path d="M-60 920 C 460 760 870 960 1300 810 S 1640 780 1980 890" stroke="#38bdf8" stroke-opacity="0.08"/>
        </g>
      </svg>
    `)
  },
  {
    id: 'terracotta-arch',
    name: 'Sunlit Terracotta',
    description: 'Warm architectural arches bathed in golden-hour light beams',
    category: 'abstract',
    tone: 'dark',
    baseColor: '#1f1310',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#1b110e"/>
            <stop offset="52%" stop-color="#3b1f18"/>
            <stop offset="100%" stop-color="#221410"/>
          </linearGradient>
          <radialGradient id="beam" cx="72%" cy="18%" r="60%">
            <stop offset="0%" stop-color="#fcd34d" stop-opacity="0.46"/>
            <stop offset="48%" stop-color="#ea580c" stop-opacity="0.18"/>
            <stop offset="100%" stop-color="#1b110e" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <rect width="1920" height="1080" fill="url(#beam)"/>
        <path d="M180 1080 L180 560 A 380 380 0 0 1 940 560 L940 1080Z" fill="#7c2d12" fill-opacity="0.34"/>
        <path d="M520 1080 L520 620 A 320 320 0 0 1 1160 620 L1160 1080Z" fill="#9a3412" fill-opacity="0.42"/>
        <path d="M980 1080 L980 500 A 420 420 0 0 1 1820 500 L1820 1080Z" fill="#c2410c" fill-opacity="0.32"/>
        <circle cx="1360" cy="480" r="140" fill="#fde68a" fill-opacity="0.22"/>
      </svg>
    `)
  },

  // ---------------------------------------------------------------------------
  // Light & Airy (3) — retains legacy soft-dawn ID with upgraded artwork
  // ---------------------------------------------------------------------------
  {
    id: 'soft-dawn',
    name: 'Soft Dawn',
    description: 'Airy pastel sky with pearl-gold halo and layered lavender clouds',
    category: 'light',
    tone: 'light',
    baseColor: '#edf4ff',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#e0f2fe"/>
            <stop offset="46%" stop-color="#ede9fe"/>
            <stop offset="100%" stop-color="#fce7f3"/>
          </linearGradient>
          <radialGradient id="glow" cx="72%" cy="24%" r="48%">
            <stop offset="0%" stop-color="#fef3c7" stop-opacity="0.82"/>
            <stop offset="45%" stop-color="#fde68a" stop-opacity="0.38"/>
            <stop offset="72%" stop-color="#fbcfe8" stop-opacity="0.16"/>
            <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
          </radialGradient>
          <filter id="cb" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="28"/>
          </filter>
        </defs>
        <rect width="1920" height="1080" fill="url(#sky)"/>
        <rect width="1920" height="1080" fill="url(#glow)"/>
        <ellipse cx="480" cy="340" rx="340" ry="64" fill="#ffffff" opacity="0.5" filter="url(#cb)"/>
        <ellipse cx="1420" cy="420" rx="380" ry="70" fill="#fff7ed" opacity="0.46" filter="url(#cb)"/>
        <path d="M0 740 Q 420 625 860 725 T 1920 695 L1920 1080 L0 1080Z" fill="#ddd6fe" fill-opacity="0.58"/>
        <path d="M0 845 Q 480 755 980 835 T 1920 800 L1920 1080 L0 1080Z" fill="#c7d2fe" fill-opacity="0.54"/>
        <path d="M0 930 Q 520 870 1040 925 T 1920 900 L1920 1080 L0 1080Z" fill="#a5b4fc" fill-opacity="0.38"/>
      </svg>
    `)
  },
  {
    id: 'morning-linen',
    name: 'Morning Linen',
    description: 'Scandinavian warm alabaster, sage mist, and champagne satin waves',
    category: 'light',
    tone: 'light',
    baseColor: '#f5f2ec',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#faf8f5"/>
            <stop offset="52%" stop-color="#f1ede4"/>
            <stop offset="100%" stop-color="#e5ebe5"/>
          </linearGradient>
          <radialGradient id="warm" cx="26%" cy="22%" r="54%">
            <stop offset="0%" stop-color="#fde68a" stop-opacity="0.32"/>
            <stop offset="100%" stop-color="#faf8f5" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <rect width="1920" height="1080" fill="url(#warm)"/>
        <path d="M0 580 C 420 460 880 700 1360 540 S 1760 500 1920 560 L1920 1080 L0 1080Z" fill="#d1ddd3" fill-opacity="0.48"/>
        <path d="M0 780 C 480 680 940 870 1440 735 S 1780 730 1920 770 L1920 1080 L0 1080Z" fill="#e6dfd3" fill-opacity="0.62"/>
      </svg>
    `)
  },
  {
    id: 'ceramic-sky',
    name: 'Ceramic Sky',
    description: 'Crisp porcelain blue, seafoam glass ribbons, and ivory horizon glow',
    category: 'light',
    tone: 'light',
    baseColor: '#edf6fa',
    backgroundImage: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#e0f2fe"/>
            <stop offset="50%" stop-color="#ecfeff"/>
            <stop offset="100%" stop-color="#f8fafc"/>
          </linearGradient>
          <radialGradient id="g" cx="76%" cy="28%" r="50%">
            <stop offset="0%" stop-color="#99f6e4" stop-opacity="0.46"/>
            <stop offset="60%" stop-color="#bae6fd" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#bg)"/>
        <rect width="1920" height="1080" fill="url(#g)"/>
        <path d="M0 640 Q 480 510 960 660 T 1920 560 L1920 1080 L0 1080Z" fill="#bae6fd" fill-opacity="0.4"/>
        <path d="M0 820 Q 540 720 1080 835 T 1920 770 L1920 1080 L0 1080Z" fill="#99f6e4" fill-opacity="0.3"/>
      </svg>
    `)
  }
]

export const GRADIENT_PALETTE_PRESETS: readonly GradientPalettePreset[] = [
  {
    id: 'midnight-cobalt',
    name: 'Midnight Cobalt',
    tone: 'dark',
    colors: ['#071124', '#1d4ed8', '#38bdf8'],
    style: 'mesh',
    angle: 135
  },
  {
    id: 'aurora-jade',
    name: 'Aurora Jade',
    tone: 'dark',
    colors: ['#03151a', '#0f766e', '#34d399', '#38bdf8'],
    style: 'mesh',
    angle: 120
  },
  {
    id: 'sunset-ember',
    name: 'Sunset Ember',
    tone: 'dark',
    colors: ['#1e1b4b', '#9d174d', '#ea580c', '#fbbf24'],
    style: 'linear',
    angle: 145
  },
  {
    id: 'velvet-orchid',
    name: 'Velvet Orchid',
    tone: 'dark',
    colors: ['#0f0721', '#5b21b6', '#c026d3', '#f472b6'],
    style: 'mesh',
    angle: 135
  },
  {
    id: 'forest-canopy',
    name: 'Forest Canopy',
    tone: 'dark',
    colors: ['#05140f', '#065f46', '#10b981'],
    style: 'radial',
    angle: 160
  },
  {
    id: 'brushed-copper',
    name: 'Brushed Copper',
    tone: 'dark',
    colors: ['#160c0a', '#7c2d12', '#d97706', '#fcd34d'],
    style: 'mesh',
    angle: 125
  },
  {
    id: 'arctic-pearl',
    name: 'Arctic Pearl',
    tone: 'light',
    colors: ['#e0f2fe', '#ede9fe', '#fef3c7'],
    style: 'mesh',
    angle: 135
  },
  {
    id: 'lavender-mist',
    name: 'Lavender Mist',
    tone: 'light',
    colors: ['#f5f3ff', '#ddd6fe', '#fbcfe8'],
    style: 'linear',
    angle: 140
  }
]

const ORB_POSITIONS: ReadonlyArray<{
  size: string
  top: string
  left: string
  animation: WallpaperOrbAnimation
  durationSec: number
}> = [
  { size: '64vw', top: '-20%', left: '-12%', animation: 'drift-a', durationSec: 24 },
  { size: '58vw', top: '22%', left: '46%', animation: 'drift-b', durationSec: 28 },
  { size: '52vw', top: '42%', left: '6%', animation: 'drift-c', durationSec: 32 }
]

export function buildGradientBackground(
  gradient: WallpaperGradientConfig
): ResolvedGradientVisual {
  const colors =
    gradient.colors.length >= 2 ? gradient.colors : ['#0b132b', '#1d4ed8', '#38bdf8']
  const baseColor = colors[0]
  const angle = Math.max(0, Math.min(360, gradient.angle))

  let backgroundImage: string
  if (gradient.style === 'linear') {
    backgroundImage = `linear-gradient(${angle}deg, ${colors.join(', ')})`
  } else if (gradient.style === 'radial') {
    backgroundImage = `radial-gradient(circle at 38% 34%, ${colors.slice(1).join(', ')}, ${colors[0]} 92%)`
  } else {
    const anchors = [
      '20% 24%',
      '82% 28%',
      '56% 84%',
      '18% 82%'
    ]
    const radials = colors.map((color, idx) => {
      const anchor = anchors[idx % anchors.length]
      return `radial-gradient(circle at ${anchor}, ${color}d9 0%, transparent 64%)`
    })
    const baseLinear = `linear-gradient(${angle}deg, ${colors[0]}, ${colors[colors.length - 1]})`
    backgroundImage = [...radials, baseLinear].join(', ')
  }

  const animatedOrbs: WallpaperPresetOrb[] | undefined = gradient.animated
    ? ORB_POSITIONS.map((pos, idx) => ({
        color: colors[(idx + 1) % colors.length],
        size: pos.size,
        top: pos.top,
        left: pos.left,
        opacity: 0.42,
        animation: pos.animation,
        durationSec: pos.durationSec
      }))
    : undefined

  return { baseColor, backgroundImage, animatedOrbs }
}

export function getWallpaperPreset(id: string | null | undefined): WallpaperPreset | undefined {
  if (!id) return undefined
  return WALLPAPER_PRESETS.find((preset) => preset.id === id)
}
