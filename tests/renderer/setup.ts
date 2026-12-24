import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

// Avoid any Iconify network attempts inside JSDOM tests
vi.mock('@iconify/react', () => ({
  Icon: () => null
}))
