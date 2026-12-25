import { resolve } from 'path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': resolve('src/renderer/src'),
      '@companion': resolve('src/companion/src'),
      '@shared': resolve('src/shared')
    }
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['tests/renderer/setup.ts'],
    include: ['tests/renderer/**/*.test.{ts,tsx}'],
    clearMocks: true,
    restoreMocks: true
  }
})
