on run
    set payload to POSIX path of (path to resource "product.tar.gz")
    set rev to do shell script "/bin/cat " & quoted form of (POSIX path of (path to resource "revision.txt"))
    set dest to (POSIX path of (path to home folder)) & ".local/share/evil-twin/" & rev
    set logFile to (POSIX path of (path to library folder from user domain)) & "Logs/EvilTwin-Install.log"
    set envPath to "export PATH=/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH; "
    display dialog "Install Evil Twin for this user? This downloads Freefall and cua-driver, builds the Mac app, installs a background LaunchAgent and updates the eviltwin CLI link. Requires macOS 14+, developer tools, Python 3.11+ or uv, and internet access. No administrator access required." buttons {"Cancel", "Install"} default button "Install"
    try
        set progress total steps to 2
        set progress description to "Checking developer tools…"
        do shell script envPath & "set -e; test $(sw_vers -productVersion | cut -d. -f1) -ge 14; xcode-select -p; xcrun --find swift; command -v uv || python3 -c 'import sys; sys.exit(sys.version_info < (3,11))'"
        set progress completed steps to 1
        set progress description to "Building Evil Twin. This can take several minutes…"
        with timeout of 3600 seconds
            do shell script envPath & "set -e; umask 077; mkdir -p ~/Library/Logs; exec > " & quoted form of logFile & " 2>&1; mkdir -p " & quoted form of dest & "; cd " & quoted form of dest & "; tar xzf " & quoted form of payload & "; ./install.sh"
        end timeout
        set progress completed steps to 2
    on error reasonText
        display alert "Setup could not finish" message (reasonText & return & "Check prerequisites and the install log if available at " & logFile) as warning
        return
    end try
    set choice to button returned of (display dialog "Installed. Open Freefall and grant the required Mac permissions before your first workflow. Review the log for model setup. Pair only on a trusted private network. The console uses plain HTTP." buttons {"Done", "View log", "Pair iPhone"} default button "Done")
    if choice is "View log" then do shell script "open -t " & quoted form of logFile
    if choice is "Pair iPhone" then
        tell application "Terminal"
            activate
            do script envPath & "$HOME/.local/bin/eviltwin serve --qr"
        end tell
    end if
end run
