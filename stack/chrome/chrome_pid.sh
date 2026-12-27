#!/bin/zsh
# Prints the pid of the user's main Chrome (started without --user-data-dir).
# Override with CHROME_PID=<pid> in the environment to target a specific Chrome.
if [ -n "${CHROME_PID:-}" ]; then
  echo "$CHROME_PID"
  exit 0
fi
ps -axo pid=,args= | grep '/Google Chrome.app/Contents/MacOS/Google Chrome' \
  | grep -v -- '--type=' | grep -v -- '--user-data-dir' | grep -v grep \
  | awk '{print $1}' | head -1
