// Dedicated zero-dependency constants for the sandboxed WebContentsView preload.
// Kept separate from channels.ts so Rollup does NOT emit a shared chunk between
// preload/index.js and preload/view-input.js (Electron sandbox requires standalone scripts).
export const VIEW_INPUT_CHANNELS = {
  FOCUS: 'view-input:focus',
  BLUR: 'view-input:blur',
  KEY: 'view-input:key'
} as const
