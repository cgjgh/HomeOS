#!/usr/bin/env bash
set -euo pipefail

# Idempotent Raspberry Pi OS (64-bit / ARM64) kiosk installer for HomeOS.
#
# Usage:
#   sudo ./install.sh [options] /path/to/homeos_*.deb
#
# Options:
#   --device <generic|reterminal-dm>  Hardware profile (default: generic)
#                                     reterminal-dm: Seeed reTerminal DM (CM4) - labwc compositor,
#                                     auto panel rotation + touch mapping, low-memory tuning,
#                                     backlight + light-sensor auto-brightness support.
#   --compositor <cage|labwc>         Override compositor (default: cage; labwc for reterminal-dm)
#   --rotation <auto|normal|90|180|270>  Display rotation for labwc sessions (default: auto)
#   --install-drivers                 (reterminal-dm) Install Seeed reTerminal DM drivers from
#                                     github.com/Seeed-Studio/seeed-linux-dtoverlays if missing
#   --reduce-writes                   Keep journal in RAM and use zram swap to reduce eMMC/SD wear
#   -h, --help                        Show this help

usage() {
  sed -n '4,19p' "$0" | sed 's/^# \{0,1\}//'
}

DEVICE="generic"
COMPOSITOR=""
ROTATION="auto"
INSTALL_DRIVERS=0
REDUCE_WRITES=0
DEB_PATH=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --device)
      DEVICE="${2:-}"
      shift 2
      ;;
    --compositor)
      COMPOSITOR="${2:-}"
      shift 2
      ;;
    --rotation)
      ROTATION="${2:-}"
      shift 2
      ;;
    --install-drivers)
      INSTALL_DRIVERS=1
      shift
      ;;
    --reduce-writes)
      REDUCE_WRITES=1
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    -*)
      echo "Error: unknown option '$1'" >&2
      usage >&2
      exit 1
      ;;
    *)
      DEB_PATH="$1"
      shift
      ;;
  esac
done

if [[ "${EUID}" -ne 0 ]]; then
  echo "Error: run this script with sudo." >&2
  exit 1
fi

if [[ -z "${DEB_PATH}" || ! -f "${DEB_PATH}" ]]; then
  echo "Usage: sudo $0 [options] /path/to/homeos_*.deb" >&2
  exit 1
fi

case "${DEVICE}" in
  generic | reterminal-dm) ;;
  *)
    echo "Error: unsupported --device '${DEVICE}' (expected generic or reterminal-dm)." >&2
    exit 1
    ;;
esac

case "${ROTATION}" in
  auto | normal | 0 | 90 | 180 | 270) ;;
  *)
    echo "Error: invalid --rotation '${ROTATION}'." >&2
    exit 1
    ;;
esac

if [[ -z "${COMPOSITOR}" ]]; then
  if [[ "${DEVICE}" == "reterminal-dm" ]]; then
    COMPOSITOR="labwc"
  else
    COMPOSITOR="cage"
  fi
fi
case "${COMPOSITOR}" in
  cage | labwc) ;;
  *)
    echo "Error: unsupported --compositor '${COMPOSITOR}' (expected cage or labwc)." >&2
    exit 1
    ;;
esac

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BOOT_CONFIG="/boot/firmware/config.txt"
[[ -f "${BOOT_CONFIG}" ]] || BOOT_CONFIG="/boot/config.txt"

echo "HomeOS installer: device=${DEVICE} compositor=${COMPOSITOR} rotation=${ROTATION}"

reterminal_drivers_present() {
  [[ -e /sys/class/backlight/lcd_backlight ]] && return 0
  [[ -f "${BOOT_CONFIG}" ]] && grep -Eqi '^[[:space:]]*dtoverlay=reTerminal' "${BOOT_CONFIG}" && return 0
  return 1
}

echo "[1/7] Installing compositor and runtime prerequisites..."
apt-get update -y
PACKAGES=(network-manager polkitd iw)
if [[ "${COMPOSITOR}" == "cage" ]]; then
  PACKAGES+=(cage)
else
  PACKAGES+=(labwc wlr-randr)
fi
if [[ "${DEVICE}" == "reterminal-dm" ]]; then
  PACKAGES+=(i2c-tools)
fi
apt-get install -y "${PACKAGES[@]}"
apt-get install -y wlopm || echo "  wlopm unavailable; skipping." >&2

echo "[2/7] Installing HomeOS package: ${DEB_PATH}"
apt-get install -y "${DEB_PATH}"

echo "[3/7] Ensuring kiosk user 'homeos' exists..."
if ! id -u homeos >/dev/null 2>&1; then
  useradd -m -s /usr/sbin/nologin -G video,input,render,netdev homeos
fi
for grp in video input render netdev i2c gpio; do
  if getent group "${grp}" >/dev/null 2>&1; then
    usermod -aG "${grp}" homeos
  fi
done

echo "[4/7] Installing Polkit rules, backlight udev rule, and kiosk configuration..."
install -m 0644 "${SCRIPT_DIR}/50-homeos-kiosk.rules" /etc/polkit-1/rules.d/50-homeos-kiosk.rules
install -m 0644 "${SCRIPT_DIR}/99-homeos-backlight.rules" /etc/udev/rules.d/99-homeos-backlight.rules
install -d -m 0755 /etc/homeos
if [[ ! -f /etc/homeos/kiosk.env ]]; then
  install -m 0644 "${SCRIPT_DIR}/kiosk.env" /etc/homeos/kiosk.env
fi
if grep -q '^HOMEOS_ROTATION=' /etc/homeos/kiosk.env; then
  sed -i "s/^HOMEOS_ROTATION=.*/HOMEOS_ROTATION=${ROTATION}/" /etc/homeos/kiosk.env
else
  echo "HOMEOS_ROTATION=${ROTATION}" >>/etc/homeos/kiosk.env
fi
if [[ "${DEVICE}" == "reterminal-dm" ]]; then
  # CM4 variants ship with 1-8 GB; "auto" enables low-memory tuning only on <= 2 GB boards.
  grep -q '^HOMEOS_LOW_MEMORY=' /etc/homeos/kiosk.env || echo 'HOMEOS_LOW_MEMORY=auto' >>/etc/homeos/kiosk.env
fi
udevadm control --reload-rules >/dev/null 2>&1 || true
udevadm trigger --subsystem-match=backlight >/dev/null 2>&1 || true

install_reterminal_drivers() {
  local work_dir
  work_dir="$(mktemp -d)"
  trap 'rm -rf "${work_dir}"' RETURN
  git clone --depth 1 https://github.com/Seeed-Studio/seeed-linux-dtoverlays.git "${work_dir}/seeed-linux-dtoverlays"
  (cd "${work_dir}/seeed-linux-dtoverlays" && ./scripts/reTerminal.sh --device reTerminal-DM --keep-kernel)
}

echo "[5/7] Applying device profile: ${DEVICE}"
if [[ "${DEVICE}" == "reterminal-dm" ]]; then
  if reterminal_drivers_present; then
    echo "  reTerminal DM drivers detected."
  elif [[ "${INSTALL_DRIVERS}" -eq 1 ]]; then
    echo "  Installing Seeed reTerminal DM drivers (seeed-linux-dtoverlays)..."
    apt-get install -y git
    install_reterminal_drivers
    echo "  Drivers installed. A reboot is required before the panel, touch, and backlight work."
  else
    echo "  WARNING: reTerminal DM display drivers not detected." >&2
    echo "  Re-run with --install-drivers, or use Seeed's preinstalled reTerminal DM OS image." >&2
  fi
fi

if [[ "${REDUCE_WRITES}" -eq 1 ]]; then
  echo "  Reducing storage writes (volatile journal, zram swap)..."
  install -d -m 0755 /etc/systemd/journald.conf.d
  install -m 0644 "${SCRIPT_DIR}/journald-homeos.conf" /etc/systemd/journald.conf.d/homeos.conf
  systemctl restart systemd-journald || true
  if systemctl list-unit-files dphys-swapfile.service >/dev/null 2>&1 &&
    systemctl is-enabled dphys-swapfile.service >/dev/null 2>&1; then
    dphys-swapfile swapoff || true
    systemctl disable --now dphys-swapfile.service || true
  fi
  if ! systemctl list-unit-files 2>/dev/null | grep -Eq '^(rpi-zram|zramswap|systemd-zram-setup)'; then
    apt-get install -y zram-tools || echo "  zram-tools unavailable; skipping zram swap." >&2
  fi
fi

echo "[6/7] Installing systemd unit (${COMPOSITOR})..."
if [[ "${COMPOSITOR}" == "labwc" ]]; then
  install -m 0755 "${SCRIPT_DIR}/homeos-kiosk-session.sh" /usr/local/bin/homeos-kiosk-session
  install -m 0644 "${SCRIPT_DIR}/homeos-kiosk-labwc.service" /etc/systemd/system/homeos-kiosk-labwc.service
  install -m 0644 "${SCRIPT_DIR}/homeos-kiosk.service" /etc/systemd/system/homeos-kiosk.service
  SERVICE_NAME="homeos-kiosk-labwc.service"
  OTHER_SERVICE="homeos-kiosk.service"
else
  install -m 0644 "${SCRIPT_DIR}/homeos-kiosk.service" /etc/systemd/system/homeos-kiosk.service
  SERVICE_NAME="homeos-kiosk.service"
  OTHER_SERVICE="homeos-kiosk-labwc.service"
fi

echo "[7/7] Enabling ${SERVICE_NAME}..."
systemctl daemon-reload
systemctl disable "${OTHER_SERVICE}" >/dev/null 2>&1 || true
systemctl enable "${SERVICE_NAME}"

for dm in lightdm gdm3 sddm; do
  if systemctl is-enabled "${dm}.service" >/dev/null 2>&1; then
    echo "NOTE: display manager '${dm}' is enabled and will compete for the display." >&2
    echo "      Disable it for a dedicated kiosk: sudo systemctl disable ${dm}.service" >&2
  fi
done

echo "HomeOS kiosk installation complete. Reboot or run: sudo systemctl start ${SERVICE_NAME}"
