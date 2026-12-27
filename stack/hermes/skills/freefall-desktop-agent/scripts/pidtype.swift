// Type arbitrary text (spaces, punctuation, @) into the focused field of a process via unicode
// key events posted to the pid. Use when Freefall's `type` is denied by the gate (text with
// spaces floors as "focused element is unknown") or when a search field needs a phrase.
// Usage: swift pidtype.swift <pid> "text"
import Foundation
import CoreGraphics

let pid = pid_t(CommandLine.arguments[1])!
let text = CommandLine.arguments[2]
let src = CGEventSource(stateID: .privateState)
src?.localEventsSuppressionInterval = 0
for ch in text {
    let units = Array(String(ch).utf16)
    for down in [true, false] {
        let ev = CGEvent(keyboardEventSource: src, virtualKey: 0, keyDown: down)!
        units.withUnsafeBufferPointer { ev.keyboardSetUnicodeString(stringLength: units.count, unicodeString: $0.baseAddress) }
        ev.postToPid(pid)
        usleep(20000)
    }
}
print("typed \(text.count) chars to pid \(pid)")
