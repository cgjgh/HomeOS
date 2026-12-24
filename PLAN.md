# HomeOS — Rebuild Roadmap

Greenfield rebuild targeting **Raspberry Pi 4/5 (Linux ARM64)** and **Windows (x64)**.

## Stack
- **Shell Runtime:** Electron (modern `WebContentsView` planned for Phase 3)
- **Bundler:** `electron-vite` + TypeScript (strict)
- **UI:** React 19 + Tailwind CSS v4 + Radix UI + Iconify (`@iconify/react`)
- **State:** Zustand
- **Contracts & Validation:** Zod + typed IPC
- **Storage:** Atomic JSON/YAML `ConfigStore` under `app.getPath('userData')` with backup rotation & corruption recovery
- **Testing:** Vitest (Node unit + JSDOM React component/store) + Playwright (`_electron` real app E2E)

---

## Phases

### Phase 1 — Foundation, Secure Electron Shell, Atomic Config Engine & Testing Harness *(Done)*
- New repo at `C:\Users\cgjgh\Documents\GitHub\HomeOS` (`electron-vite`, React 19, TS strict, Tailwind v4, Radix UI, Zustand, Zod, Iconify, ESLint 9).
- Shared Zod contracts & zero-dependency IPC channel registry (`src/shared/`).
- Main-process `ConfigStore` (atomic temp-file + rename writes, JSON/YAML support, auto-backup with pruning, corruption quarantine + default recovery, `HOMEOS_USER_DATA_DIR` override).
- Zod-validated `ipcRouter` returning structured `IpcResult<T>`.
- Secure `BrowserWindow` (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webviewTag: false`), single-instance lock, pre-ready GPU acceleration flag, cursor visibility & reduced-motion CSS injection with key tracking, reload/force-reload/relaunch/quit/fullscreen IPC.
- Touch-first Kiosk Shell UI (`TopBar`, collapsible `Sidebar`, `DashboardPlaceholder`, `AppSettingsDialog` with restart-required banner).
- 3-tier test suite: Vitest unit tests, Vitest JSDOM component/store tests, and Playwright real Electron E2E tests.

### Phase 2 — Services Catalog, Dashboard Grid & Service Manager *(Done)*
- Zod-validated `services.yaml` storage with automatic backup rotation and default starter catalog.
- Categorized Dashboard grid, Sidebar pinned services, instant search/filter, Iconify icon browser/preview.
- Service Manager dialog: visual CRUD for groups/services + raw YAML editor with live YAML syntax & Zod validation diagnostics.
- Extensive unit, component, and Electron E2E tests.

### Phase 3 — `WebContentsView` Manager, LRU Hibernation & Scoped TLS Trust *(Done)*
- Main-process `ViewManager` managing `WebContentsView` instances synced to renderer viewport bounds via `ResizeObserver`.
- LRU pool (configurable max warm views, default 4) to keep Pi 4/5 RAM bounded while switching fast between recent dashboards.
- Automatic view hiding/re-showing when shell dialogs or lock screen open (clean z-ordering on Windows and Linux Wayland).
- Scoped per-host TLS certificate allowlist (`certificate-error` handler for self-signed PLC/Portainer UIs; no global `ignore-certificate-errors`).
- Navigation toolbar (back, forward, reload, home, loading indicator, offline/error retry view).
- Extensive unit tests + Playwright E2E tests against local Node HTTP and self-signed HTTPS test servers.

### Phase 4 — Touch Virtual Keyboard & Sandboxed Embedded-Page Input Bridge *(Done)*
- Sandboxed `WebContentsView` preload (`src/preload/view-input.ts`) forwarding focus/blur/inputType via main process to shell and injecting keystrokes/selection/Enter/Backspace cleanly into inputs, textareas, and contenteditable elements.
- Touch-first Virtual Keyboard overlay (QWERTY, Shift/Caps, Symbols, Numpad) + Keyboard Settings dialog (show on focus, auto numeric layout, live test inputs).
- Dynamic `WebContentsView` bounds adjustment when keyboard opens.
- Extensive unit, component, and Playwright E2E tests typing into both shell inputs and cross-origin embedded HTTP pages.

### Phase 5 — Secure Lock Screen & Activity/Power Monitoring *(Done)*
- Main-process salted `crypto.scrypt` password/PIN hashing & constant-time verification (hashes never exposed to renderer; plaintext never written to disk).
- Idle timer (`powerMonitor.getSystemIdleTime()` + activity events + `powerMonitor.on('suspend')`).
- Lock Screen overlay integrated with Virtual Keyboard and failed-attempt backoff.
- Extensive unit, component, and Playwright E2E lock/unlock tests.

### Phase 6 — Cross-Platform System Adapter (Stats, Wi-Fi/Network, Power) *(Done)*
- Clean `SystemAdapter` interface with `LinuxAdapter` (Pi 4/5: D-Bus NetworkManager & `systemd-logind`, `/proc` + `systeminformation`, `iw` fallback) and `WindowsAdapter` (safe `execFile` PowerShell/CIM & `netsh`).
- Live System Stats bar/widget (CPU, RAM, temp, disk, uptime, active network/signal) with pause-when-locked optimization.
- Network Settings dialog (interfaces, Wi-Fi scan/connect/disconnect, hidden SSID, DHCP vs static IPv4 with Zod validation).
- Power Controls dialog (confirmed Reboot, Shutdown, Quit Kiosk).
- Extensive unit tests (mocked D-Bus/execFile, CIDR math, command-injection safety), component tests, and E2E tests.

### Phase 7 — Packaging, Raspberry Pi Wayland Kiosk Setup, Auto-Updater & CI/CD *(Done)*
- `electron-builder` targets: Linux ARM64 `.deb` & `.AppImage`, Windows x64 NSIS & portable.
- Raspberry Pi deployment templates (`systemd` service with `labwc`/`cage` + `--ozone-platform=wayland`, Polkit rules for non-root NetworkManager/power).
- `electron-updater` integration + UI notification banner.
- GitHub Actions CI/CD workflow (lint, typecheck, unit, component, Playwright E2E on PRs; ARM64 + Windows builds on release tags).

### Phase 8 — Feature Parity & Production Kiosk Hardening *(Done)*
- **Offline Icon Bundling:** Local `@iconify-json/lucide` and `@iconify-json/mdi` collections registered synchronously via `registerOfflineIcons()` so air-gapped/LAN-only Raspberry Pi kiosks render every icon with zero external network requests.
- **Window Controls & Global Shortcuts:** Frameless drag region + Minimize/Maximize/Close buttons when running non-kiosk, global shortcuts (`Ctrl/Cmd+H`, `Ctrl/Cmd+B`, `Ctrl/Cmd+F`, `Ctrl/Cmd+R`, `Escape`) suppressed when locked.
- **Always-Live Telemetry & Network UX:** Shell-level 5s polling (paused when locked), compact TopBar CPU/RAM/online chip visible inside embedded services, copy-IP button on the Dashboard telemetry tile, auto-scan Wi-Fi on open, MAC address readout, and Wi-Fi password visibility toggle.
- **Embedded View Resilience & Kiosk Ergonomics:** `render-process-gone` crash recovery card with clean view recreation, `unresponsive`/`responsive` warning banner, persisted per-service `zoomFactor` (`50%–200%`), per-service session/cache clearing, Focus/Zen chrome-collapse mode, and configurable startup auto-launch service.
- **Operator vs. Admin Protection:** Optional Admin PIN gate (`protectAdminActions`) protecting all settings/services/network/power dialogs via `verifyPassword` with shared progressive lockout backoff, dedicated large Touch PIN Pad (`pinPadMode`), and UI "Remove Password" action.
- **Fleet Backup, YAML Import & Diagnostics:** `services.yaml` file importer, Zod-validated JSON config backup export/import bundle (`app-settings`, `services.yaml`, `tls-trust`), rolling file logger (`userData/logs/homeos.log`), and on-device Diagnostics viewer.
