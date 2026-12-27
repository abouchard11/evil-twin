import Foundation
import CoreGraphics
import AppKit

// Usage: swift sendkey.swift PID KEYCODE [shift]
// Posts a key press/release to one pid (works when the app is not frontmost; key events need no window fields).
let args = CommandLine.arguments
guard args.count >= 3 else { print("usage: sendkey.swift PID KEYCODE [shift]"); exit(1) }
let pid = pid_t(args[1])!
let code = CGKeyCode(UInt16(args[2])!)
let shift = args.count > 3 && args[3] == "shift"
let TAG: Int64 = 0x05C7_D1FE
let src = CGEventSource(stateID: .privateState)
src?.userData = TAG
let flags: CGEventFlags = shift ? .maskShift : CGEventFlags(rawValue: 0)
for down in [true, false] {
    let ev = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: down)!
    ev.flags = flags
    ev.setIntegerValueField(.eventSourceUserData, value: TAG)
    ev.postToPid(pid)
    usleep(50_000)
}
