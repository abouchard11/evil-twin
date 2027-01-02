#!/bin/sh
# Install cua-driver and run its daemon with the agent cursor animation on.
#
#   setup-cua.sh            install if missing, restart the daemon with the cursor enabled
#   setup-cua.sh --update   force the official installer first
#   setup-cua.sh --stop     stop the daemon
#   setup-cua.sh --status   print daemon status + agent cursor state
#   setup-cua.sh --uninstall stop, remove the Evil Twin theme and the launch tweak
#   EVILTWIN_CUA_WIRE_AGENTS=1  let the installer connect Claude Code/Codex/Cursor,
#                               open permission dialogs, refresh skills and run its test
#
# Why the flag: macOS Reduce Motion hides the agent cursor animation. The
# daemon is started with `--cursor-reduced-motion off` so the blue cursor
# arcs, loops and ripples on every click.
set -eu

INSTALL_URL="https://cua.ai/driver/install.sh"
# Pin the cua-driver release the demo was built and tested with. The installer
# honours CUA_DRIVER_RS_VERSION (a trycua/cua release tag, cua-driver-rs-v<ver>);
# without it you get whatever is latest and a future change to the click/theme
# API could break run_captcha.py silently. Override by exporting
# CUA_DRIVER_RS_VERSION yourself.
CUA_VERSION="${CUA_DRIVER_RS_VERSION:-0.82.1}"
LOG="$HOME/Library/Logs/cua-driver.log"
MODE="start"

for arg in "$@"; do
  case "$arg" in
    --update) MODE="update" ;;
    --stop) MODE="stop" ;;
    --status) MODE="status" ;;
    --uninstall) MODE="uninstall" ;;
    -h|--help) sed -n '2,11p' "$0"; exit 0 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

status() {
  if command -v cua-driver >/dev/null 2>&1; then
    cua-driver --version | head -1
    cua-driver status 2>/dev/null || true
  else
    echo "cua-driver is not installed"
  fi
}

if [ "$MODE" = status ]; then
  status
  cua-driver call get_agent_cursor_state '{}' 2>/dev/null || true
  exit 0
fi

if [ "$MODE" = stop ]; then
  if command -v cua-driver >/dev/null 2>&1; then
    cua-driver stop 2>/dev/null || true
  fi
  pkill -f 'cua-driver serve' 2>/dev/null || true
  echo "cua-driver daemon stopped"
  exit 0
fi

if [ "$MODE" = uninstall ]; then
  if command -v cua-driver >/dev/null 2>&1; then
    cua-driver stop 2>/dev/null || true
    cua-driver cursor-theme uninstall com.midnightdev.eviltwin 2>/dev/null ||
      cua-driver cursor-theme remove com.midnightdev.eviltwin 2>/dev/null || true
  fi
  pkill -f 'cua-driver serve' 2>/dev/null || true
  defaults delete com.trycua.driver NSDisableAutomaticTermination 2>/dev/null || true
  echo "Stopped cua-driver, removed the Evil Twin theme and cleared its launch tweak."
  echo "To remove the cua-driver binary itself: /bin/bash -c \"$(curl -fsSL https://cua.ai/driver/uninstall.sh)\""
  exit 0
fi

# Install when missing, on --update, or when the installed version is not the
# pinned CUA_VERSION (so exporting a different CUA_DRIVER_RS_VERSION takes effect).
NEED_INSTALL=0
if [ "$MODE" = update ] || ! command -v cua-driver >/dev/null 2>&1; then
  NEED_INSTALL=1
else
  INSTALLED_VERSION="$(cua-driver --version 2>/dev/null | head -1 | awk '{print $NF}')"
  if [ "$INSTALLED_VERSION" != "$CUA_VERSION" ]; then
    echo "==> cua-driver $INSTALLED_VERSION installed, want $CUA_VERSION"
    NEED_INSTALL=1
  fi
fi
if [ "$NEED_INSTALL" = 1 ]; then
  echo "==> installing cua-driver (official installer)"
  TMP_INSTALL="$(mktemp "${TMPDIR:-/tmp}/cua-install.XXXXXX")"
  if ! curl -fsSL "$INSTALL_URL" -o "$TMP_INSTALL"; then
    rm -f "$TMP_INSTALL"
    echo "error: could not download $INSTALL_URL" >&2
    exit 1
  fi
  # Quiet by default: the installer must not wire other agents, open permission dialogs,
  # refresh skill packs or run cua-driver test on the buyer's desktop.
  if [ "${EVILTWIN_CUA_WIRE_AGENTS:-0}" = 1 ]; then
    if ! CUA_DRIVER_RS_VERSION="$CUA_VERSION" bash "$TMP_INSTALL"; then
      rm -f "$TMP_INSTALL"
      echo "error: cua-driver installer failed" >&2
      exit 1
    fi
  else
    if ! CUA_DRIVER_RS_VERSION="$CUA_VERSION" bash "$TMP_INSTALL" \
         --no-connect --no-skills --no-permissions --no-test; then
      rm -f "$TMP_INSTALL"
      echo "error: cua-driver installer failed" >&2
      exit 1
    fi
  fi
  rm -f "$TMP_INSTALL"
fi

# Stop whatever daemon is running so the new flag takes effect.
if command -v cua-driver >/dev/null 2>&1; then
  cua-driver stop 2>/dev/null || true
fi
pkill -f 'cua-driver serve' 2>/dev/null || true
sleep 1

# macOS closes the daemon when memory runs low. This stops that. It's only read at launch, so set it first.
# Undo: defaults delete com.trycua.driver NSDisableAutomaticTermination
defaults write com.trycua.driver NSDisableAutomaticTermination -bool YES ||
  echo "warning: could not save the setting that stops macOS closing cua-driver when memory runs low" >&2

echo "==> starting cua-driver daemon with the agent cursor animation"
mkdir -p "$(dirname "$LOG")"
nohup cua-driver serve --cursor-reduced-motion off >>"$LOG" 2>&1 &

# Wait until the daemon actually answers before reporting success.
ready=0
i=0
while [ "$i" -lt 15 ]; do
  if cua-driver call list_windows '{}' >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
  i=$((i + 1))
done
if [ "$ready" != 1 ]; then
  echo "error: cua-driver daemon did not become ready (see $LOG)" >&2
  tail -n 20 "$LOG" >&2 || true
  exit 1
fi

# Install the Evil Twin cursor theme (the pointer is the logo) and let the
# session-label chip ("Evil Twin") draw at all — both are needed for the
# branded cursor; skip quietly when the artifacts are not next to this script.
THEME="$(cd "$(dirname "$0")/../.." && pwd)/assets/brand/cursor/evil-twin.cua-theme"
if [ -f "$THEME" ]; then
  cua-driver cursor-theme install "$THEME" >/dev/null 2>&1 || true
  if cua-driver cursor-theme list 2>/dev/null | grep -qx 'com.midnightdev.eviltwin'; then
    echo "Evil Twin cursor theme installed (com.midnightdev.eviltwin)"
  else
    echo "warning: could not install the Evil Twin cursor theme (run: cua-driver cursor-theme install \"$THEME\")" >&2
  fi
fi
cua-driver config set cursor.badges verbose >/dev/null 2>&1 || true
# Reads that don't go through eviltwin_mcp.py stop early too. These are the highest values it saves.
for limit in max_elements=2000 timeout_ms=120000; do
  cua-driver config set "get_window_state.${limit%=*}" "${limit#*=}" >/dev/null 2>&1 ||
    echo "warning: could not raise the driver's own limit get_window_state.${limit%=*}" >&2
done

status
echo
echo "Agent cursor: eviltwin_mcp.py and run_captcha.py use com.midnightdev.eviltwin (the Evil Twin theme"
echo "installed above), blue_click.py uses cua.default."
echo "Hermes users: make sure computer_use.no_overlay is false in your profile config."
