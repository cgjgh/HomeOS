# HomeOS

Touch-first kiosk dashboard shell built from scratch for **Raspberry Pi 4/5 (Linux ARM64)** and **Windows (x64)**.

## Stack
- **Electron** + **electron-vite** + **TypeScript** (strict)
- **React 19** + **Tailwind CSS v4** + **Radix UI** + **Iconify**
- **Zustand** state management
- **Zod** schema validation & typed IPC
- **Vitest** (unit & renderer component tests) + **Playwright** (real Electron E2E tests)

See [PLAN.md](./PLAN.md) for the complete 7-phase roadmap.

## Commands
```bash
npm run dev           # Start Electron + Vite dev server
npm run build         # Build main, preload, and renderer
npm run typecheck     # Typecheck node and web tsconfigs
npm run lint          # Run ESLint
npm run test:unit     # Run Vitest Node unit tests
npm run test:renderer # Run Vitest JSDOM React tests
npm run test:e2e      # Build and run Playwright Electron E2E tests
npm run test:all      # Run typecheck, lint, unit, renderer, and E2E tests
```
