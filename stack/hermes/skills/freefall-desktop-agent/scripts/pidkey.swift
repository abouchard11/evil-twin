// Post one key (keycode) straight to a process — bypasses Freefall's gate (which denies Return)
// and works for apps that ignore pid-posted mouse events. No pointer movement.
// Usage: swift pidkey.swift <pid> <keycode>   (Return=36, Tab=48, Space=49, Escape=53, Down=125, Up=126)
import Foundation
import CoreGraphics

let pid = pid_t(CommandLine.arguments[1])!
let code = CGKeyCode(UInt16(CommandLine.arguments[2])!)
let src = CGEventSource(stateID: .privateState)
src?.localEventsSuppressionInterval = 0
let d = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: true)!
let u = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: false)!
d.postToPid(pid)
usleep(40000)
u.postToPid(pid)
print("posted key \(code) to pid \(pid)")
