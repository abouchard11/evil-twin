// A window-bound AX press. Vision only supplies corroborating evidence, never a click point.
import Cocoa
import Vision
import ScreenCaptureKit

let args = CommandLine.arguments
let pid = pid_t(args[1])!, wid = CGWindowID(args[2])!, label = args[3]
let token = args[4] == "1", deadline = uptime() + Double(args[5])!
func uptime() -> Double { ProcessInfo.processInfo.systemUptime }
func log(_ message:String) { print(String(format:"%.3f ",uptime()) + message); fflush(stdout) }
func accepts(_ text:String) -> Bool {
    if !token { return text == label }
    return text.hasPrefix(label+" ") && text.dropFirst(label.count+1).range(of:"^[0-9]{6}$",options:.regularExpression) != nil
}
struct Scene:Equatable {
    let displays:[UInt32], bounds:CGRect, title:String
}
func scene() -> Scene? {
    var ids = [UInt32](repeating:0,count:32), n:UInt32 = 0
    guard CGGetActiveDisplayList(32,&ids,&n) == .success,
        let row = (CGWindowListCopyWindowInfo(.optionIncludingWindow,wid) as? [[String:Any]])?.first,
        row["kCGWindowOwnerPID"] as? Int32 == pid, row["kCGWindowIsOnscreen"] as? Bool == true,
        let name = row["kCGWindowName"] as? String, !name.isEmpty,
        let d = row["kCGWindowBounds"] as? NSDictionary, let b = CGRect(dictionaryRepresentation:d),
        ids.prefix(Int(n)).contains(where:{CGDisplayBounds($0).intersects(b)}) else { return nil }
    return Scene(displays:Array(ids.prefix(Int(n))),bounds:b,title:name)
}
func attr(_ el:AXUIElement,_ key:String)->CFTypeRef? {
    var value:CFTypeRef?
    guard AXUIElementCopyAttributeValue(el,key as CFString,&value) == .success else {return nil}
    return value
}
func bounds(_ el:AXUIElement)->CGRect? {
    var p = CGPoint.zero, s = CGSize.zero
    guard let a = attr(el,"AXPosition"),let b = attr(el,"AXSize"),
          AXValueGetValue(a as! AXValue,.cgPoint,&p),AXValueGetValue(b as! AXValue,.cgSize,&s) else{return nil}
    return CGRect(origin:p,size:s)
}
struct Target {let el:AXUIElement, name:String, box:CGRect}
func find(_ s:Scene)->Target? {
    let app = AXUIElementCreateApplication(pid)
    AXUIElementSetMessagingTimeout(app,0.4)
    let windows = (attr(app,"AXWindows") as? [AXUIElement] ?? []).filter {
        attr($0,"AXTitle") as? String == s.title && bounds($0) == s.bounds
    }
    guard windows.count == 1 else{return nil}
    var queue = windows, found:Target?, count = 0
    while let e = queue.popLast() {
        count += 1
        if count > 1500 || uptime() >= deadline {return nil}
        if attr(e,"AXRole") as? String == "AXButton",let name = attr(e,"AXTitle") as? String, accepts(name) {
            guard found == nil, attr(e,"AXEnabled") as? Bool == true, let b = bounds(e) else{return nil}
            found = Target(el:e,name:name,box:b)
        }
        if let kids = attr(e,"AXChildren") as? [AXUIElement] {queue += kids}
    }
    return found
}
func read(_ s:Scene) async throws -> [(String,CGPoint)] {
    let all = try await SCShareableContent.excludingDesktopWindows(true,onScreenWindowsOnly:true)
    guard let win = all.windows.first(where:{$0.windowID == wid && $0.owningApplication?.processID == pid}) else{return []}
    let cfg = SCStreamConfiguration()
    let filter = SCContentFilter(desktopIndependentWindow:win)
    let scale = CGFloat(filter.pointPixelScale)
    cfg.width = Int(s.bounds.width*scale); cfg.height = Int(s.bounds.height*scale)
    cfg.ignoreShadowsSingleWindow = true; cfg.showsCursor = false
    let im = try await SCScreenshotManager.captureImage(contentFilter:filter,configuration:cfg)
    let req = VNRecognizeTextRequest()
    req.usesLanguageCorrection = false
    try VNImageRequestHandler(cgImage:im).perform([req])
    return (req.results ?? []).compactMap { r in
        guard let t = r.topCandidates(1).first?.string, accepts(t) else{return nil}
        return (t,CGPoint(x:s.bounds.minX+r.boundingBox.midX*s.bounds.width,y:s.bounds.maxY-r.boundingBox.midY*s.bounds.height))
    }
}
func attempt(_ s:Scene) async ->Target? {
    let start = uptime()
    let vision = Task.detached { () -> [(String,CGPoint)] in
        log("OCR start")
        defer { log("OCR end") }
        return (try? await read(s)) ?? []
    }
    let ax = Task.detached { () ->Target? in
        log("AX start")
        defer { log("AX end") }
        return find(s)
    }
    let hits = await vision.value, button = await ax.value
    log("matches OCR=\(hits.count) AX=\(button == nil ? 0:1)")
    if let b = button, let h = hits.first {log("OCR point \(h.1) AX box \(b.box)")}
    guard uptime()-start < 2, scene() == s, hits.count == 1, let b = button,
        hits[0].0 == b.name, b.box.contains(hits[0].1) else{return nil}
    return b
}
guard AXIsProcessTrusted(), CGPreflightScreenCaptureAccess() else{log("permissions unavailable");exit(2)}
var prev:Scene?, planned:Target?
while uptime() < deadline {
    guard let s = scene() else {planned = nil;try await Task.sleep(nanoseconds:200000000);continue}
    if prev != s {
        log("scene \(s.displays) \(s.bounds) cleared previous target")
        planned = nil;prev = s
    }
    if let b = await attempt(s) {
        if let p = planned {
            if p.box == b.box && p.name == b.name && CFEqual(p.el,b.el),
               let fresh = find(s), fresh.box == b.box, fresh.name == b.name, CFEqual(fresh.el,b.el),
               scene() == s, uptime() < deadline {
                let result = AXUIElementPerformAction(fresh.el,"AXPress" as CFString)
                log("press \(fresh.name) result=\(result.rawValue)")
                exit(result == .success ? 0:3)
            }
            log("rejected stale target")
        }
        planned = b
        log("candidate \(b.name) y=\(b.box.minY)")
    } else { planned = nil }
    try await Task.sleep(nanoseconds:300000000)
}
log("expired without press");exit(1)
