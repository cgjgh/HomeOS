# HomeOS on Raspberry Pi 4/5 (Wayland Kiosk)

This bundle configures **Raspberry Pi OS 64-bit (Bookworm/Trixie)** to boot directly into HomeOS using the minimal `cage` Wayland compositor with Electron's native Wayland backend (`--ozone-platform=wayland`).

## Prerequisites
- Raspberry Pi 4 or 5 (4 GB+ RAM recommended)
- Raspberry Pi OS Lite or Desktop **64-bit (arm64)**
- Built `homeos_<version>_arm64.deb` from GitHub Releases or `npm run package:rpi`

## Install
```bash
sudo ./install.sh ./homeos_0.1.0_arm64.deb
sudo systemctl start homeos-kiosk.service
```

## Verify
```bash
sudo systemctl status homeos-kiosk.service
journalctl -u homeos-kiosk.service -n 50 --no-pager
```

## Included Files
- `homeos-kiosk.service` — `systemd` unit launching `cage` + HomeOS under `--ozone-platform=wayland`.
- `50-homeos-kiosk.rules` — scoped Polkit permissions for `org.freedesktop.NetworkManager.*` and `org.freedesktop.login1` reboot/power-off actions.
- `99-homeos-backlight.rules` — udev rule allowing the `video` group to adjust `/sys/class/backlight/*/brightness` without root.
- `install.sh` — idempotent setup script.
