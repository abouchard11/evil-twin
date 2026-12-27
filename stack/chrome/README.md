# Chrome JXA bridge

Four tiny `osascript -l JavaScript` helpers that talk to the user's normal
Chrome — no WebDriver, no Chrome debug port, no dedicated automation profile:

| Script | What it does |
|---|---|
| `chrome_pid.sh` | Prints the pid of the main Chrome (started without `--user-data-dir`). Set `CHROME_PID` to force one. |
| `new_tab.sh <url>` | Opens a new Chrome window with that tab and prints `WINDOW_ID TAB_ID`. |
| `tabs.sh` | Lists `WINDOW_ID TAB_ID URL` for every window and tab. |
| `front.sh <WINDOW_ID>` | Raises a window. |
| `run.sh <WINDOW_ID> <TAB_ID> <file.js>` | Evaluates a JS file in that tab and prints the returned value. |

Turn on **View → Developer → Allow JavaScript from Apple Events** in Chrome
once. We use these around the demo (open the captcha page, raise the window,
check page text without touching the pointer). The scripts are a simplified
copy of our internal social-kit; all paths are relative to this folder.
