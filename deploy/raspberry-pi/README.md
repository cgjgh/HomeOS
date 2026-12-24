# HomeOS on Raspberry Pi 4/5 & Seeed reTerminal DM (CM4)

This bundle configures **Raspberry Pi OS 64-bit (Bookworm/Trixie)** to boot directly into HomeOS using Electron's native Wayland backend (`--ozone-platform=wayland`).

Two kiosk profiles are supported:
- **`generic`** (default) — minimal `cage` Wayland compositor for Raspberry Pi 4/5.
- **`reterminal-dm`** — `labwc` Wayland compositor with automatic portrait-to-landscape panel rotation (`800×1280` → landscape), touch-to-output mapping, CM4 low-memory tuning, discrete backlight handling, ambient light-sensor auto-brightness support, and optional eMMC wear reduction.

## Prerequisites
- Raspberry Pi 4 / 5 or Seeed Studio reTerminal DM (Compute Module 4, 1–8 GB RAM)
- Raspberry Pi OS Lite or Desktop **64-bit (arm64)**
- Built `homeos_<version>_arm64.deb` from GitHub Releases or `npm run package:rpi`

## Install (Generic Raspberry Pi)
```bash
sudo ./install.sh ./homeos_0.3.0_arm64.deb
sudo systemctl start homeos-kiosk.service
```

## Install (Seeed Studio reTerminal DM / CM4)
```bash
sudo ./install.sh --device reterminal-dm --install-drivers --reduce-writes ./homeos_0.3.0_arm64.deb
sudo reboot
```

Options:
- `--device reterminal-dm` — enables the `labwc` session, adds `homeos` to `i2c`/`gpio` groups (when present), installs `i2c-tools`, and configures `/etc/homeos/kiosk.env`.
- `--rotation <auto|normal|90|180|270>` — overrides display orientation (`auto` rotates portrait-native DSI panels 90° to landscape).
- `--compositor <cage|labwc>` — overrides the default compositor for the chosen profile.
- `--install-drivers` — clones `Seeed-Studio/seeed-linux-dtoverlays` and runs `reTerminal.sh --device reTerminal-DM --keep-kernel` when the panel/backlight overlay is not already present (reboot required afterward).
- `--reduce-writes` — switches `systemd-journald` to volatile RAM storage (`32M`), disables `dphys-swapfile`, and ensures zram swap tooling is installed to minimize CM4 eMMC / SD card wear.

## Tuning (`/etc/homeos/kiosk.env`)
Changes take effect after restarting the active kiosk service (`homeos-kiosk-labwc.service` or `homeos-kiosk.service`).

- `HOMEOS_OUTPUT=auto` — DRM output to target (`auto` prefers the first connected `DSI-*` panel, then `HDMI-*`).
- `HOMEOS_ROTATION=auto` — `auto`, `normal`, `90`, `180`, or `270`.
- `HOMEOS_LOW_MEMORY=auto` — `auto` enables low-memory mode on devices with ≤ 2.5 GB total RAM (1 GB / 2 GB CM4 variants); set `1` to force on or `0` to force off. When active, HomeOS caps warm embedded views at `2` and applies Chromium memory/cache switches (`--renderer-process-limit=2`, `--js-flags=--max-old-space-size=256`, `--disk-cache-size=33554432`, `--media-cache-size=16777216`, `--disable-dev-shm-usage`).
- `HOMEOS_EXTRA_FLAGS=` — additional Electron/Chromium CLI flags.

## Backlight & Ambient Light Auto-Brightness
- The reTerminal DM backlight (`/sys/class/backlight/lcd_backlight`) has discrete steps `0–5`. HomeOS prefers `lcd_backlight` / `rpi_backlight` when multiple backlight devices exist and clamps low non-zero brightness requests to step `1` so the panel does not turn off unexpectedly (`0%` still turns the backlight off).
- When an IIO ambient light sensor (such as the reTerminal DM LTR-303 at `/sys/bus/iio/devices/iio:device*/in_illuminance_input`, or raw + scale attributes) is detected, **Display & Audio** displays an **Auto-Brightness** toggle with the live lux reading. Moving the brightness slider manually disables Auto-Brightness so the chosen level is preserved.

## eMMC Flashing & Wear Reduction (CM4)
- To flash Raspberry Pi OS onto a CM4 eMMC module, enable USB boot (`rpiboot`) according to Seeed's reTerminal DM wiki and flash the **64-bit** image with Raspberry Pi Imager.
- Pass `--reduce-writes` during installation to keep the system journal in RAM and swap on zram instead of writing continuously to eMMC.

## Verify
```bash
# Generic profile
sudo systemctl status homeos-kiosk.service
journalctl -u homeos-kiosk.service -n 50 --no-pager

# reTerminal DM (labwc) profile
sudo systemctl status homeos-kiosk-labwc.service
journalctl -u homeos-kiosk-labwc.service -n 50 --no-pager
```

## Included Files
- `homeos-kiosk.service` — `systemd` unit launching `cage` + HomeOS under `--ozone-platform=wayland`.
- `homeos-kiosk-labwc.service` — `systemd` unit launching the rotation-capable `labwc` kiosk session (opens a `logind` seat via `PAMName=login`).
- `homeos-kiosk-session.sh` — `labwc` session launcher handling DRM output detection, `wlr-randr` rotation, and touch `mapToOutput` config.
- `kiosk.env` — template installed to `/etc/homeos/kiosk.env` for output, rotation, low-memory, and flag overrides.
- `journald-homeos.conf` — volatile journal config installed by `--reduce-writes`.
- `50-homeos-kiosk.rules` — scoped Polkit permissions for `org.freedesktop.NetworkManager.*` and `org.freedesktop.login1` reboot/power-off actions.
- `99-homeos-backlight.rules` — udev rule allowing the `video` group to adjust `/sys/class/backlight/*/brightness` without root.
- `install.sh` — idempotent setup script supporting `generic` and `reterminal-dm` profiles.
