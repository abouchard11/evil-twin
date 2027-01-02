#!/bin/bash
# Run from a committed checkout. The app contains the same revision as its CLI.
set -euo pipefail
cd "$(dirname "$0")/.."
[ "$(uname -s)" = Darwin ] || { echo 'Build on macOS' >&2; exit 1; }
mkdir -p dist
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
app="$tmp/Install Evil Twin.app"
osacompile -o "$app" mac/installer.applescript
res="$app/Contents/Resources"
git archive --format=tar.gz HEAD -- . ':!deploy' ':!site' ':!assets' ':!.github' > "$res/product.tar.gz"
git rev-parse --short=12 HEAD > "$res/revision.txt"
tar tzf "$res/product.tar.gz" | grep -x 'bin/eviltwin'
codesign --force --sign "${SIGN_IDENTITY:--}" --options runtime --timestamp=none "$app"
codesign --verify --strict "$app"
ditto -c -k --keepParent "$app" dist/EvilTwin-Installer.zip
