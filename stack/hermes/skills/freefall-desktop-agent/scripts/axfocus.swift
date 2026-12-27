// Set an AX attribute (default kAXFocusedAttribute) to true on the first AX element whose
// title, description or value equals the given string. Use with a two-key press (e.g.
// freefall_act ["press shift+space"]) to activate a Qt app's dialog button that has no AXPress action.
// Usage: swift axfocus.swift <pid> "<exact title>" [attribute]
import Foundation
import ApplicationServices

let pid = pid_t(CommandLine.arguments[1])!
let wantTitle = CommandLine.arguments[2]
let attrName = CommandLine.arguments.count > 3 ? CommandLine.arguments[3] : (kAXFocusedAttribute as String)
let app = AXUIElementCreateApplication(pid)

func attr(_ e: AXUIElement, _ n: String) -> AnyObject? {
    var v: AnyObject?
    return AXUIElementCopyAttributeValue(e, n as CFString, &v) == .success ? v : nil
}
func s(_ e: AXUIElement, _ n: String) -> String { attr(e, n).map { "\($0)" } ?? "" }

var found: AXUIElement?
func walk(_ e: AXUIElement, _ depth: Int) {
    if depth > 16 || found != nil { return }
    if s(e, kAXTitleAttribute) == wantTitle || s(e, kAXDescriptionAttribute) == wantTitle || s(e, kAXValueAttribute) == wantTitle { found = e; return }
    if let kids = attr(e, kAXChildrenAttribute) as? [AXUIElement] { for k in kids { walk(k, depth + 1) } }
}
if let wins = attr(app, kAXWindowsAttribute) as? [AXUIElement] { for w in wins { walk(w, 0) } }
guard let el = found else { print("not found:", wantTitle); exit(1) }
let err = AXUIElementSetAttributeValue(el, attrName as CFString, kCFBooleanTrue)
print("set", attrName, "->", err.rawValue, "readback:", s(el, attrName))
if err != .success { exit(1) }
