#!/bin/sh
# Evil Twin installer — one command from a fresh clone to a shared-use Mac.
#
#   ./install.sh                 Freefall v0.2.0 + patches + app, config, brain LaunchAgent, cua-driver
#   ./install.sh --brain-only    Python brain only (skip the Swift app build)
#   ./install.sh --no-cua        skip cua-driver (the blue cursor will not be drawn)
#   ./install.sh --with-always-ask   Freefall v0.3.1 + the always_ask switch (not the 0.2.0 path)
#   ./install.sh --freefall-dir DIR  install Freefall somewhere other than ~/dev/freefall
#
# Needs macOS 14+, Xcode Command Line Tools, Python 3.11+ (or uv), git, curl.
# Nothing is installed system-wide; everything stays in your home folder.
set -eu

ROOT="$(cd "$(dirname "$0")" && pwd)"
FREEFALL_ARGS=""
DO_CUA=1
FREEFALL_DIR="$HOME/dev/freefall"

while [ $# -gt 0 ]; do
  case "$1" in
    --brain-only) FREEFALL_ARGS="$FREEFALL_ARGS --brain-only"; shift ;;
    --no-cua) DO_CUA=0; shift ;;
    --with-always-ask)
      FREEFALL_ARGS="$FREEFALL_ARGS --version v0.3.1 --skip-patches --always-ask"
      shift ;;
    --freefall-dir|--dir) [ $# -ge 2 ] || { echo "$1 needs a directory" >&2; exit 2; }; FREEFALL_DIR="$2"; shift 2 ;;
    -h|--help) sed -n '2,11p' "$0"; exit 0 ;;
    *) echo "unknown option: $1 (see --help)" >&2; exit 2 ;;
  esac
done

step() { printf '\n========== %s\n' "$1"; }

step "1/4  Freefall + patches + brain + LaunchAgent"
# shellcheck disable=SC2086
"$ROOT/stack/freefall/install-freefall.sh" --dir "$FREEFALL_DIR" $FREEFALL_ARGS

if [ "$DO_CUA" = 1 ]; then
  step "2/4  cua-driver (blue agent cursor)"
  sh "$ROOT/stack/cursor/setup-cua.sh"
else
  step "2/4  cua-driver skipped (--no-cua)"
fi

step "3/4  eviltwin CLI"
mkdir -p "$HOME/.local/bin"
ln -sf "$ROOT/bin/eviltwin" "$HOME/.local/bin/eviltwin"
echo "linked: $HOME/.local/bin/eviltwin -> $ROOT/bin/eviltwin"
echo "check the stack:   eviltwin doctor"
echo "see a window:      eviltwin see --app Terminal"
echo "run a recipe:      eviltwin run recaptcha-demo"
echo "open the console:  eviltwin serve --port 8787"

step "4/4  Hermes wiring (manual, printed for you)"
PROFILE="${HERMES_PROFILE:-$HOME/.hermes}"
cat <<EOF
Copy the skills into your Hermes profile (the default profile is ~/.hermes; add a profile name for another):
  mkdir -p "$PROFILE/skills"
  cp -R "$ROOT/stack/hermes/skills/freefall-desktop-agent" "$ROOT/stack/hermes/skills/mac-screen-control" "$ROOT/stack/hermes/skills/evil-twin" "$PROFILE/skills/"

Add the Freefall MCP server (merge stack/hermes/mcp.json into the profile config.yaml):
  mcp_servers:
    freefall:
      command: /usr/bin/env
      args: ["-u", "PYTHONPATH", "$HOME/.local/bin/freefall", "mcp"]
      enabled: true
  or:  hermes mcp add freefall --command /usr/bin/env --args -u PYTHONPATH "$HOME/.local/bin/freefall" mcp

Let agents read and press things in any window, in the background:
  Claude Code:  claude mcp add --scope user eviltwin -- /usr/bin/python3 "$ROOT/stack/cursor/eviltwin_mcp.py"
  Codex:        codex mcp add eviltwin -- /usr/bin/python3 "$ROOT/stack/cursor/eviltwin_mcp.py"
  Hermes:       hermes mcp add eviltwin --command /usr/bin/python3 --args "$ROOT/stack/cursor/eviltwin_mcp.py"

Then:
  1. Put your model keys in ~/.config/freefall/keys.env
  2. Open $FREEFALL_DIR/app/build/Freefall.app once and grant Screen Recording + Accessibility
  3. freefall doctor && cua-driver status && python3 "$ROOT/stack/cursor/check/check.py"
  4. python3 "$ROOT/demo/run_captcha.py" --open https://www.google.com/recaptcha/api2/demo
EOF
