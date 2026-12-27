#!/bin/zsh
# Usage: new_tab.sh <url>   Opens a tab in a NEW main-Chrome window, prints "WINDOW_ID TAB_ID".
# Needs Chrome's View > Developer > Allow JavaScript from Apple Events.
HERE="${0:A:h}"
PID=$("$HERE/chrome_pid.sh")
osascript -l JavaScript - "$PID" "$1" <<'JXA'
function run(argv) { const c = Application(Number(argv[0]));
  const w = c.Window().make(); w.activeTab.url = argv[1];
  return w.id() + ' ' + w.activeTab.id(); }
JXA
