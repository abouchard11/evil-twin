#!/bin/sh
# Install Freefall v0.2.0 + Evil Twin patches + the app + brain LaunchAgent.
#
#   install-freefall.sh                  clone/patch/build into ~/dev/freefall
#   install-freefall.sh --dir DIR        install somewhere else
#   install-freefall.sh --brain-only     Python brain only (no Swift app build)
#   install-freefall.sh --skip-patches   use the checkout as-is
#   install-freefall.sh --version v0.3.1 --skip-patches --always-ask   optional 0.3.1 path (the three
#                                       patches above are written against v0.2.0; always_ask against v0.3.1)
#
# Needs macOS 14+, Xcode Command Line Tools (Swift 6) and Python 3.11+ (or uv).
# Nothing is installed system-wide.
set -eu

PATCH_DIR="$(cd "$(dirname "$0")" && pwd)"
UPSTREAM="https://github.com/walidboulanouar/freefall.git"
VERSION="v0.2.0"
DIR="$HOME/dev/freefall"
BRAIN_ONLY=0
ALWAYS_ASK=0
SKIP_PATCHES=0
INSTALL_AGENT=1

usage() { sed -n '2,10p' "$0"; }

while [ $# -gt 0 ]; do
  case "$1" in
    --dir) DIR="$2"; shift 2 ;;
    --version) VERSION="$2"; shift 2 ;;
    --brain-only) BRAIN_ONLY=1; shift ;;
    --always-ask) ALWAYS_ASK=1; shift ;;
    --skip-patches) SKIP_PATCHES=1; shift ;;
    --no-agent) INSTALL_AGENT=0; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown option: $1 (see --help)" >&2; exit 2 ;;
  esac
done

step() { printf '\n==> %s\n' "$1"; }
fail() { printf '\nerror: %s\n' "$1" >&2; exit 1; }

[ "$(uname -s)" = Darwin ] || fail "Freefall's app is macOS only."
MACOS_MAJOR=$(sw_vers -productVersion | cut -d. -f1)
[ "$MACOS_MAJOR" -ge 14 ] || fail "Freefall needs macOS 14 or newer (this Mac has $(sw_vers -productVersion))."
command -v git >/dev/null 2>&1 || fail "git is missing."
command -v xcode-select >/dev/null 2>&1 || fail "Xcode Command Line Tools are missing (xcode-select --install)."

# ---------------------------------------------------------------- source + patches
step "Freefall $VERSION in $DIR"
if [ ! -d "$DIR/.git" ]; then
  mkdir -p "$(dirname "$DIR")"
  git clone --quiet "$UPSTREAM" "$DIR"
  git -C "$DIR" -c advice.detachedHead=false checkout --quiet -b evil-twin "$VERSION"
else
  if [ -n "$(git -C "$DIR" status --porcelain)" ]; then
    fail "$DIR has uncommitted changes. Commit or stash them, or pick another --dir."
  fi
fi

if [ "$SKIP_PATCHES" = 0 ]; then
  step "Apply Evil Twin patches"
  if git -C "$DIR" apply --reverse --check "$PATCH_DIR/patches/0001-Report-separate-changed-rects-so-distant-changes-do-.patch" 2>/dev/null; then
    echo "patches already applied"
  else
    git -C "$DIR" -c advice.detachedHead=false checkout --quiet -B evil-twin "$VERSION"
    git -C "$DIR" am "$PATCH_DIR"/patches/*.patch
  fi
  if [ "$ALWAYS_ASK" = 1 ]; then
    if git -C "$DIR" apply --reverse --check "$PATCH_DIR/evil-twin-0.3.1-always-ask.patch" 2>/dev/null; then
      echo "always_ask patch already applied"
    else
      git -C "$DIR" apply "$PATCH_DIR/evil-twin-0.3.1-always-ask.patch"
      git -C "$DIR" commit --quiet -am "Local shared-use: always_ask=false lets confirmations off skip forced asks"
      echo "always_ask patch applied"
    fi
  fi
elif [ "$ALWAYS_ASK" = 1 ]; then
  fail "--always-ask needs patches (drop --skip-patches); the patch applies to v0.3.1 only."
fi

# ---------------------------------------------------------------- brain + app
step "Build the brain and the app (Freefall's own installer)"
if [ "$BRAIN_ONLY" = 1 ]; then
  ( cd "$DIR" && env -u PYTHONPATH -u VIRTUAL_ENV FREEFALL_LOCAL_SIGN=1 scripts/install.sh --brain )
else
  ( cd "$DIR" && env -u PYTHONPATH -u VIRTUAL_ENV FREEFALL_LOCAL_SIGN=1 scripts/install.sh )
fi

# ---------------------------------------------------------------- CLI symlink
step "Symlink the CLI into ~/.local/bin"
mkdir -p "$HOME/.local/bin"
ln -sfn "$DIR/.venv/bin/freefall" "$HOME/.local/bin/freefall"

# ---------------------------------------------------------------- brain wrapper
step "Brain wrapper and config"
install -m 755 "$PATCH_DIR/freefall-brain" "$HOME/.local/bin/freefall-brain"
mkdir -p "$HOME/.config/freefall"
if [ ! -f "$HOME/.config/freefall/config.toml" ]; then
  cp "$PATCH_DIR/config.toml.example" "$HOME/.config/freefall/config.toml"
  echo "wrote ~/.config/freefall/config.toml"
else
  echo "kept existing ~/.config/freefall/config.toml"
fi
if [ ! -f "$HOME/.config/freefall/keys.env" ]; then
  umask 077
  cat > "$HOME/.config/freefall/keys.env" <<'KEYS'
# Evil Twin — model keys for Freefall. Keep this file private (chmod 600).
# Uncomment and fill the ones you use:
# OPENUNCENSORED_API_KEY=        # planner slot "openai-compatible" in config.toml
# TYPESAFE_API_KEY=              # Jev safety decider (decider = "jev")
# OPENROUTER_API_KEY=            # Jev through OpenRouter, or an openrouter:* planner
# OPENAI_API_KEY=
KEYS
  chmod 600 "$HOME/.config/freefall/keys.env"
  echo "wrote ~/.config/freefall/keys.env — add your keys there"
fi

# ---------------------------------------------------------------- LaunchAgent
if [ "$INSTALL_AGENT" = 1 ]; then
  step "LaunchAgent com.midnightdev.freefall-brain"
  mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
  PLIST="$HOME/Library/LaunchAgents/com.midnightdev.freefall-brain.plist"
  HOME_ESC=$(printf '%s' "$HOME" | sed 's/[&|]/\\&/g')
  DIR_ESC=$(printf '%s' "$DIR" | sed 's/[&|]/\\&/g')
  sed "s|__HOME__|$HOME_ESC|g; s|__BRAIN__|$HOME_ESC/.local/bin/freefall-brain|g; s|__FREEFALL_HOME__|$DIR_ESC|g" \
    "$PATCH_DIR/com.midnightdev.freefall-brain.plist" > "$PLIST"
  launchctl bootout "gui/$(id -u)/com.midnightdev.freefall-brain" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$PLIST" || fail "could not load $PLIST"
  echo "brain loaded (log: ~/Library/Logs/freefall-brain.log)"
fi

# ---------------------------------------------------------------- next
cat <<DONE

Freefall is installed at $DIR.

Next:
  1. Put your model keys in ~/.config/freefall/keys.env
  2. Grant Screen Recording / Accessibility / Input Monitoring when macOS asks
     (open $DIR/app/build/Freefall.app once)
  3. Check:  freefall doctor
  4. Wire Hermes: stack/hermes/mcp.json + the two skills (see README Quickstart)
DONE
