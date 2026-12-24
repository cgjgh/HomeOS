# HomeOS

Touch-first kiosk dashboard shell built from scratch for **Raspberry Pi 4/5 (Linux ARM64)** and **Windows (x64)**.

## Features
- **Hardened Electron Shell:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webviewTag: false`, CSP header, single-instance lock, and atomic JSON/YAML `ConfigStore` with rotating backups & corruption recovery.
- **Services Catalog & Dashboard:** Categorized dashboard grid, sidebar pins, live search, and dual-mode **Visual + Raw YAML Service Manager** with live syntax/Zod validation.
- **Managed `WebContentsView` Pool:** `ResizeObserver` bounds syncing, configurable LRU hibernation pool (default 4), automatic hiding behind dialogs/lock screen, navigation toolbar, offline retry, and **scoped per-host TLS trust allowlist** (no global `ignore-certificate-errors`).
- **Touch Virtual Keyboard:** On-screen QWERTY, Shift/Caps, Symbols, and Numeric layouts plus standalone sandboxed `view-input.js` preload bridging embedded cross-origin pages.
- **Secure Lock Screen:** Main-process salted `scrypt` hashing (`timingSafeEqual`), idle timeout + suspend auto-lock, and progressive lockout backoff.
- **Cross-Platform System Adapter:** Instant `node:os` + cached `systeminformation` telemetry strip, NetworkManager (`nmcli`) / Windows `netsh` networking via `execFile` (zero shell interpolation), and two-step confirmed power controls.
- **Auto-Updater, Packaging & Pi / reTerminal DM Kiosk:** `electron-updater` UI banner, `electron-builder` configs (Linux ARM64 `.deb`/`.AppImage`, Windows x64 NSIS/portable), Raspberry Pi Wayland (`cage`) & **Seeed Studio reTerminal DM (CM4)** (`labwc` + auto rotation/touch mapping, `--install-drivers`, `--reduce-writes` eMMC wear reduction, `HOMEOS_LOW_MEMORY` tuning, discrete backlight & ambient light-sensor auto-brightness) kiosk bundle ([deploy/raspberry-pi](deploy/raspberry-pi/README.md)), and GitHub Actions CI/CD.
- **Production Kiosk Hardening & Parity (All 10/10):** 100% offline bundled Iconify icons (`@iconify-json/lucide`, `@iconify-json/mdi`), frameless windowed controls & global shortcuts, shell-level TopBar telemetry chip with real RX/TX throughput, copy-IP, Wi-Fi auto-scan/MAC/password toggle, `render-process-gone` crash recovery, per-service zoom / session clear / auto-refresh, Focus/Zen mode, startup auto-launch service, Display & Audio hardware controls (brightness/blank/volume/mute + Pi backlight udev rule), Dashboard service health dots, Touch PIN Pad + Admin-protected dialogs, YAML import, fleet config backup export/import, rolling file logger, Diagnostics viewer, periodic/beta-channel in-app auto-updates, and automated GitHub Releases CD pipeline.

## Commands
```bash
npm run dev           # Start Electron + Vite dev server
npm run build         # Build main, preloads, and renderer
npm run typecheck     # Typecheck node and web tsconfigs
npm run lint          # Run ESLint
npm run test:unit     # Run Vitest Node unit tests
npm run test:renderer # Run Vitest JSDOM React tests
npm run test:e2e      # Build and run Playwright Electron E2E tests
npm run test:all      # Run typecheck, lint, unit, renderer, and E2E tests
npm run package:dir   # Build unpacked app in release/
npm run package:win   # Package Windows x64 NSIS & portable installers
npm run package:rpi   # Package Raspberry Pi ARM64 .deb & .AppImage
```

See [PLAN.md](./PLAN.md) for the complete 8-phase roadmap.
