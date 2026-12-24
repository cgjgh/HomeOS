#!/usr/bin/env bash
set -euo pipefail

# Idempotent Raspberry Pi OS (64-bit / ARM64) kiosk installer for HomeOS.
# Usage: sudo ./install.sh /path/to/homeos_*.deb

if [[ "${EUID}" -ne 0 ]]; then
  echo "Error: run this script with sudo." >&2
  exit 1
fi

DEB_PATH="${1:-}"
if [[ -z "${DEB_PATH}" || ! -f "${DEB_PATH}" ]]; then
  echo "Usage: sudo $0 /path/to/homeos_*.deb" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "[1/5] Installing compositor and runtime prerequisites..."
apt-get update -y
apt-get install -y cage network-manager polkitd iw

echo "[2/5] Installing HomeOS package: ${DEB_PATH}"
apt-get install -y "${DEB_PATH}"

echo "[3/5] Ensuring kiosk user 'homeos' exists..."
if ! id -u homeos >/dev/null 2>&1; then
  useradd -m -s /usr/sbin/nologin -G video,input,render,netdev homeos
fi

echo "[4/5] Installing Polkit rules, backlight udev rule, and systemd unit..."
install -m 0644 "${SCRIPT_DIR}/50-homeos-kiosk.rules" /etc/polkit-1/rules.d/50-homeos-kiosk.rules
install -m 0644 "${SCRIPT_DIR}/99-homeos-backlight.rules" /etc/udev/rules.d/99-homeos-backlight.rules
install -m 0644 "${SCRIPT_DIR}/homeos-kiosk.service" /etc/systemd/system/homeos-kiosk.service
udevadm control --reload-rules >/dev/null 2>&1 || true

echo "[5/5] Enabling homeos-kiosk.service..."
systemctl daemon-reload
systemctl enable homeos-kiosk.service

echo "HomeOS kiosk installation complete. Reboot or run: sudo systemctl start homeos-kiosk.service"
