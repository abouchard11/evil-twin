#!/bin/zsh
# Usage: run.sh <WINDOW_ID> <TAB_ID> <file.js>   Runs the JS in that tab and prints the result.
HERE="${0:A:h}"
PID=$("$HERE/chrome_pid.sh")
osascript -l JavaScript - "$PID" "$1" "$2" "$3" <<'JXA'
function run(argv) { ObjC.import('Foundation');
  const js = $.NSString.stringWithContentsOfFileEncodingError(argv[3], $.NSUTF8StringEncoding, null).js;
  const c = Application(Number(argv[0]));
  return c.windows.byId(Number(argv[1])).tabs.byId(Number(argv[2])).execute({ javascript: js }); }
JXA
