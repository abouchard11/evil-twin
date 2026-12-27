#!/bin/zsh
# Usage: front.sh <WINDOW_ID>   Brings that Chrome window to the front.
HERE="${0:A:h}"
PID=$("$HERE/chrome_pid.sh")
osascript -l JavaScript - "$PID" "$1" <<'JXA'
function run(argv) { const c = Application(Number(argv[0]));
  const w = c.windows.byId(Number(argv[1])); w.index = 1; c.activate(); return 'front'; }
JXA
