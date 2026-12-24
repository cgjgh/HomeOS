#!/usr/bin/env bash
# HomeOS labwc kiosk session launcher (rotation-capable profile, e.g. Seeed reTerminal DM / CM4).
#
# Installed to /usr/local/bin/homeos-kiosk-session and started by homeos-kiosk-labwc.service.
#   homeos-kiosk-session          -> detect panel, write labwc config, exec labwc
#   homeos-kiosk-session --app    -> (inside labwc) apply rotation, run HomeOS, exit labwc on quit
#
# Tunables live in /etc/homeos/kiosk.env (see kiosk.env template).
set -uo pipefail

ENV_FILE="${HOMEOS_KIOSK_ENV:-/etc/homeos/kiosk.env}"
if [[ -f "${ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
  set +a
fi

HOMEOS_BIN="${HOMEOS_BIN:-/opt/HomeOS/homeos}"
HOMEOS_OUTPUT="${HOMEOS_OUTPUT:-auto}"
HOMEOS_ROTATION="${HOMEOS_ROTATION:-auto}"
HOMEOS_EXTRA_FLAGS="${HOMEOS_EXTRA_FLAGS:-}"
RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp}/homeos-labwc"

log() { echo "[homeos-kiosk-session] $*" >&2; }

# Find the first connected DRM connector (prefer DSI panels), e.g. "DSI-1".
detect_output() {
  if [[ "${HOMEOS_OUTPUT}" != "auto" ]]; then
    echo "${HOMEOS_OUTPUT}"
    return
  fi
  local status_file name
  for pattern in '/sys/class/drm/card*-DSI-*' '/sys/class/drm/card*-HDMI-*'; do
    for status_file in ${pattern}/status; do
      [[ -f "${status_file}" ]] || continue
      if [[ "$(cat "${status_file}" 2>/dev/null)" == "connected" ]]; then
        name="$(basename "$(dirname "${status_file}")")"
        echo "${name#card*-}"
        return
      fi
    done
  done
  echo ""
}

# Native mode of a connector ("800x1280"), read from sysfs.
native_mode() {
  local output="$1" modes_file
  for modes_file in /sys/class/drm/card*-"${output}"/modes; do
    [[ -f "${modes_file}" ]] && head -n1 "${modes_file}" && return
  done
  echo ""
}

# Resolve HOMEOS_ROTATION into a wlr-randr transform (normal|90|180|270).
# "auto" rotates portrait-native panels (like the reTerminal DM 800x1280 DSI panel) to landscape.
resolve_transform() {
  local output="$1"
  case "${HOMEOS_ROTATION}" in
    normal | 0) echo "normal" ;;
    90 | 180 | 270) echo "${HOMEOS_ROTATION}" ;;
    auto)
      local mode width height
      mode="$(native_mode "${output}")"
      width="${mode%%x*}"
      height="${mode#*x}"
      height="${height%%[^0-9]*}"
      if [[ "${width}" =~ ^[0-9]+$ && "${height}" =~ ^[0-9]+$ && "${height}" -gt "${width}" ]]; then
        echo "90"
      else
        echo "normal"
      fi
      ;;
    *)
      log "Unknown HOMEOS_ROTATION='${HOMEOS_ROTATION}', using normal."
      echo "normal"
      ;;
  esac
}

write_labwc_config() {
  local output="$1"
  mkdir -p "${RUNTIME_DIR}"
  local touch_attr=""
  if [[ -n "${output}" ]]; then
    touch_attr=" mapToOutput=\"${output}\""
  fi
  cat >"${RUNTIME_DIR}/rc.xml" <<EOF
<?xml version="1.0"?>
<labwc_config>
  <core>
    <gap>0</gap>
  </core>
  <!-- Keep touch input aligned with the (possibly rotated) panel -->
  <touch${touch_attr} mouseEmulation="no" />
  <windowRules>
    <windowRule identifier="*" serverDecoration="no">
      <action name="Maximize" />
    </windowRule>
  </windowRules>
  <keyboard>
    <default />
  </keyboard>
</labwc_config>
EOF
  : >"${RUNTIME_DIR}/menu.xml"
  : >"${RUNTIME_DIR}/autostart"
}

run_app() {
  local output transform
  output="$(detect_output)"
  if [[ -n "${output}" ]]; then
    transform="$(resolve_transform "${output}")"
    if command -v wlr-randr >/dev/null 2>&1; then
      log "Applying output ${output} transform=${transform}"
      wlr-randr --output "${output}" --transform "${transform}" || log "wlr-randr failed (continuing)"
    else
      log "wlr-randr not installed; skipping rotation."
    fi
  else
    log "No connected DRM output detected; skipping rotation."
  fi

  # shellcheck disable=SC2086
  "${HOMEOS_BIN}" --ozone-platform=wayland --enable-features=UseOzonePlatform ${HOMEOS_EXTRA_FLAGS}
  local status=$?
  log "HomeOS exited with status ${status}; stopping compositor."
  if [[ -n "${LABWC_PID:-}" ]]; then
    kill -TERM "${LABWC_PID}" 2>/dev/null || true
  fi
  exit "${status}"
}

if [[ "${1:-}" == "--app" ]]; then
  run_app
fi

OUTPUT_NAME="$(detect_output)"
log "Detected output: ${OUTPUT_NAME:-<none>}"
write_labwc_config "${OUTPUT_NAME}"
exec labwc -C "${RUNTIME_DIR}" -s "$(readlink -f "$0") --app"
