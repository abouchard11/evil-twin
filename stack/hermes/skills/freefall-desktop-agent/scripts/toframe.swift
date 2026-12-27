import Foundation
import CoreGraphics
import AppKit

// Usage: swift toframe.swift PID GX GY
// Prints the Freefall frame pixel for a global screen point, using the target app's
// current on-screen window bounding box (pad 8, clipped to its display, long edge 1280).
let args = CommandLine.arguments

guard args.count >= 4 else { print("usage: toframe.swift PID GX GY"); exit(1) }
let pid = pid_t(args[1])!
let gx = Double(args[2])!, gy = Double(args[3])!

var count: UInt32 = 0
CGGetActiveDisplayList(0, nil, &count)
var ids = [CGDirectDisplayID](repeating: 0, count: Int(count))
CGGetActiveDisplayList(count, &ids, &count)
let pt = CGPoint(x: gx, y: gy)
let disp = ids.first(where: { CGDisplayBounds($0).contains(pt) }) ?? ids.first(where: { $0 != CGMainDisplayID() }) ?? CGMainDisplayID()
let db = CGDisplayBounds(disp)

let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
var x0 = Double.infinity, y0 = Double.infinity, x1 = -Double.infinity, y1 = -Double.infinity
for w in list {
    guard (w[kCGWindowOwnerPID as String] as? pid_t) == pid, (w[kCGWindowLayer as String] as? Int) == 0,
          let b = w[kCGWindowBounds as String] as? [String: CGFloat] else { continue }
    let r = CGRect(x: b["X"] ?? 0, y: b["Y"] ?? 0, width: b["Width"] ?? 0, height: b["Height"] ?? 0)
    guard r.width >= 8, r.height >= 8, r.intersects(db) else { continue }
    x0 = min(x0, Double(r.minX)); y0 = min(y0, Double(r.minY))
    x1 = max(x1, Double(r.maxX)); y1 = max(y1, Double(r.maxY))
}
guard x1 > x0, y1 > y0 else { print("no layer-0 windows for pid on display"); exit(1) }
let pad = 8.0
let ax0 = max(Double(db.minX), x0 - pad), ay0 = max(Double(db.minY), y0 - pad)
let ax1 = min(Double(db.maxX), x1 + pad), ay1 = min(Double(db.maxY), y1 + pad)
let aw = ax1 - ax0, ah = ay1 - ay0
// Freefall's Mapping.frameSize multiplies the crop by the display scale first
// (Retina = 2x), then caps the long edge at 1280 px — mirror it here.
let dispMode = CGDisplayCopyDisplayMode(disp)
let dispScale = dispMode.map { Double($0.pixelWidth) / max(1.0, Double($0.width)) }
    ?? (Double(CGDisplayPixelsWide(disp)) / max(1.0, db.width))
let pw = aw * dispScale, ph = ah * dispScale
let longEdge = max(pw, ph)
let k = longEdge > 1280 ? 1280.0 / longEdge : 1.0
let shotW = max(1, Int((pw * k).rounded())), shotH = max(1, Int((ph * k).rounded()))
print("area x=\(ax0) y=\(ay0) w=\(aw) h=\(ah) frame=\(shotW)x\(shotH)")
let fx = (gx - ax0) * Double(shotW) / aw
let fy = (gy - ay0) * Double(shotH) / ah
print("frame: \(Int(fx.rounded())) \(Int(fy.rounded()))  (exact \(fx), \(fy))")
