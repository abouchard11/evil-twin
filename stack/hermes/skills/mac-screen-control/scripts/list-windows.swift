// List on-screen windows for one app: window number, title, bounds (points) and layer, frontmost first.
// Usage: swift list-windows.swift Telegram      (no argument lists every app)
// Use the kCGWindowNumber with: screencapture -x -l <number> out.png
import CoreGraphics

let wanted = CommandLine.arguments.dropFirst().first
let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]]
for w in list {
  let owner = w["kCGWindowOwnerName"] as? String ?? ""
  if let wanted, owner != wanted { continue }
  let name = w["kCGWindowName"] as? String ?? "(untitled)"
  let b = w["kCGWindowBounds"] as? [String: Any] ?? [:]
  let num = w["kCGWindowNumber"] ?? "?"
  let layer = w["kCGWindowLayer"] ?? "?"
  print("\(num) | \(owner) | \(name) | x=\(b["X"] ?? "?") y=\(b["Y"] ?? "?") w=\(b["Width"] ?? "?") h=\(b["Height"] ?? "?") | layer=\(layer)")
}
