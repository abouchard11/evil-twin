#!/bin/zsh
# Lists windows and tabs of the main Chrome: WINDOW_ID TAB_ID URL.
HERE="${0:A:h}"
PID=$("$HERE/chrome_pid.sh")
osascript -l JavaScript - "$PID" <<'JXA'
function run(argv) { const c = Application(Number(argv[0])); const out = [];
  c.windows().forEach(w => w.tabs().forEach(t => out.push(w.id() + ' ' + t.id() + ' ' + t.url())));
  return out.join('\n'); }
JXA
