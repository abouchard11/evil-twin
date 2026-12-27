#!/bin/sh
# Install cua-driver and run its daemon with the agent cursor animation on.
#
#   setup-cua.sh            install if missing, restart the daemon with the cursor enabled
#   setup-cua.sh --update   force the official installer first
#   setup-cua.sh --stop     stop the daemon
#   setup-cua.sh --status   print daemon status + agent cursor state
#
# Why the flag: macOS Reduce Motion hides the agent cursor animation. The
# daemon is started with `--cursor-reduced-motion off` so the blue cursor
# arcs, loops and ripples on every click.
set -eu

INSTALL_URL="https://cua.ai/driver/install.sh"
LOG="$HOME/Library/Logs/cua-driver.log"
MODE="start"

for arg in "$@"; do
  case "$arg" in
    --update) MODE="update" ;;
    --stop) MODE="stop" ;;
    --status) MODE="status" ;;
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

if ! command -v cua-driver >/dev/null 2>&1 || [ "$MODE" = update ]; then
  echo "==> installing cua-driver (official installer)"
  curl -fsSL "$INSTALL_URL" | bash
fi

# Stop whatever daemon is running so the new flag takes effect.
if command -v cua-driver >/dev/null 2>&1; then
  cua-driver stop 2>/dev/null || true
fi
pkill -f 'cua-driver serve' 2>/dev/null || true
sleep 1

echo "==> starting cua-driver daemon with the agent cursor animation"
mkdir -p "$(dirname "$LOG")"
nohup cua-driver serve --cursor-reduced-motion off >>"$LOG" 2>&1 &
sleep 2

status
echo
echo "Agent cursor: off until a session sets it; blue_click.py sets cua.default on every session."
echo "Hermes users: make sure computer_use.no_overlay is false in your profile config."
