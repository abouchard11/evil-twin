#!/bin/sh
# Install Freefall v0.2.0 + Evil Twin patches + the app + brain LaunchAgent.
#
#   install-freefall.sh                  clone/patch/build into ~/dev/freefall
#   install-freefall.sh --dir DIR        install somewhere else (relative paths are made absolute)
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

usage() { sed -n '2,11p' "$0"; }

while [ $# -gt 0 ]; do
  case "$1" in
    --dir) case "${2:-}" in ""|-*) echo "--dir needs a path" >&2; exit 2 ;; esac; DIR="$2"; shift 2 ;;
    --version) case "${2:-}" in ""|-*) echo "--version needs a tag" >&2; exit 2 ;; esac; VERSION="$2"; shift 2 ;;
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

# Absolute path: the CLI symlink and the LaunchAgent resolve it from elsewhere.
case "$DIR" in
  /*) ;;
  *) DIR="$(mkdir -p "$(dirname "$DIR")" && cd "$(dirname "$DIR")" && pwd)/$(basename "$DIR")" ;;
esac

[ "$(uname -s)" = Darwin ] || fail "Freefall's app is macOS only."
MACOS_MAJOR=$(sw_vers -productVersion | cut -d. -f1)
[ "$MACOS_MAJOR" -ge 14 ] || fail "Freefall needs macOS 14 or newer (this Mac has $(sw_vers -productVersion))."
command -v git >/dev/null 2>&1 || fail "git is missing."
command -v xcode-select >/dev/null 2>&1 || fail "Xcode Command Line Tools are missing (xcode-select --install)."

# A fresh Mac may have no global git identity; git am / commit need one.
IDENT_NAME="Evil Twin installer"
IDENT_EMAIL="installer@evil-twin.local"

# ---------------------------------------------------------------- source + patches
step "Freefall $VERSION in $DIR"
if [ ! -d "$DIR/.git" ]; then
  git clone --quiet "$UPSTREAM" "$DIR"
  git -C "$DIR" -c advice.detachedHead=false checkout --quiet -b evil-twin "$VERSION"
else
  if [ -n "$(git -C "$DIR" status --porcelain)" ]; then
    fail "$DIR has uncommitted changes. Commit or stash them, or pick another --dir."
  fi
  current="$(git -C "$DIR" describe --tags --exact-match 2>/dev/null || true)"
  if [ "$current" != "$VERSION" ]; then
    if ! git -C "$DIR" rev-parse -q --verify "refs/tags/$VERSION" >/dev/null 2>&1; then
      git -C "$DIR" fetch --quiet --tags origin 2>/dev/null || true
    fi
    git -C "$DIR" rev-parse -q --verify "refs/tags/$VERSION" >/dev/null 2>&1 \
      || fail "Freefall tag $VERSION is not in $DIR (try an empty --dir, or git fetch --tags there)."
    # Never reset a branch that has commits beyond the requested tag.
    if git -C "$DIR" rev-parse -q --verify refs/heads/evil-twin >/dev/null 2>&1 \
       && [ "$(git -C "$DIR" rev-list --count "refs/tags/$VERSION..refs/heads/evil-twin")" != "0" ]; then
      fail "$DIR has local commits on branch evil-twin after $VERSION. Move them off the branch or use a fresh --dir."
    fi
    git -C "$DIR" -c advice.detachedHead=false checkout --quiet -B evil-twin "$VERSION" \
      || fail "could not check out $VERSION in $DIR."
  fi
fi

if [ "$SKIP_PATCHES" = 0 ]; then
  step "Apply Evil Twin patches"
  applied=0
  # Check the whole series at once: patch 0001 alone does not reverse-check on a fully patched tree.
  if git -C "$DIR" apply --reverse --check "$PATCH_DIR"/patches/*.patch 2>/dev/null; then
    applied=1
  fi
  if [ "$applied" = 1 ]; then
    echo "patches already applied"
  else
    git -C "$DIR" -c advice.detachedHead=false checkout --quiet -B evil-twin "$VERSION"
    if ! git -C "$DIR" -c user.name="$IDENT_NAME" -c user.email="$IDENT_EMAIL" \
        am "$PATCH_DIR"/patches/*.patch; then
      git -C "$DIR" am --abort 2>/dev/null || true
      fail "could not apply the v0.2.0 patch series to $VERSION (they target v0.2.0; use --skip-patches with another tag)"
    fi
  fi
fi

if [ "$ALWAYS_ASK" = 1 ]; then
  step "Apply always_ask patch (v0.3.1)"
  if git -C "$DIR" apply --reverse --check "$PATCH_DIR/evil-twin-0.3.1-always-ask.patch" 2>/dev/null; then
    echo "always_ask patch already applied"
  else
    git -C "$DIR" apply "$PATCH_DIR/evil-twin-0.3.1-always-ask.patch"
    git -C "$DIR" -c user.name="$IDENT_NAME" -c user.email="$IDENT_EMAIL" \
      commit --quiet -am "Local shared-use: always_ask=false lets confirmations off skip forced asks"
    echo "always_ask patch applied"
  fi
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
# One KEY=value per line. Put comments on their own lines, not after a value.
# Uncomment and fill the ones you use:
# OPENUNCENSORED_API_KEY=
# TYPESAFE_API_KEY=
# OPENROUTER_API_KEY=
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
  # XML-escape the values first, then escape them for sed's replacement text.
  xml_esc() { printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }
  sed_esc() { printf '%s' "$1" | sed 's/[&|\\]/\\&/g'; }
  HOME_ESC=$(sed_esc "$(xml_esc "$HOME")")
  DIR_ESC=$(sed_esc "$(xml_esc "$DIR")")
  sed "s|__HOME__|$HOME_ESC|g; s|__BRAIN__|$HOME_ESC/.local/bin/freefall-brain|g; s|__FREEFALL_HOME__|$DIR_ESC|g" \
    "$PATCH_DIR/com.midnightdev.freefall-brain.plist" > "$PLIST"
  plutil -lint "$PLIST" >/dev/null || fail "generated a malformed LaunchAgent plist at $PLIST"
  launchctl bootout "gui/$(id -u)/com.midnightdev.freefall-brain" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$PLIST" || fail "could not load $PLIST"
  echo "brain loaded (log: ~/Library/Logs/freefall-brain.log)"
fi

# ---------------------------------------------------------------- next
cat <<DONE

Freefall is installed at $DIR.

Next:
  1. Put your model keys in ~/.config/freefall/keys.env
     Then restart the brain so it picks them up, and quit + reopen Freefall.app
     (the v0.2.0 app does not reconnect to a restarted brain on its own):
       launchctl kickstart -k gui/$(id -u)/com.midnightdev.freefall-brain
  2. Grant Screen Recording / Accessibility / Input Monitoring when macOS asks
     (open $DIR/app/build/Freefall.app once)
  3. Check:  ~/.local/bin/freefall doctor
  4. Wire Hermes: stack/hermes/mcp.json + the two skills (see README Quickstart)
DONE
