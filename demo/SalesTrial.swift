import Cocoa
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let dir = URL(fileURLWithPath:CommandLine.arguments[1])
let payout = CommandLine.arguments.contains("--payout")
let simulated = CommandLine.arguments.contains("--simulate")
let ext = NSScreen.screens.first{CGDisplayIsBuiltin(($0.deviceDescription[.init("NSScreenNumber")] as! NSNumber).uint32Value) == 0}
let screen = ext ?? NSScreen.main!
let w = NSWindow(contentRect:NSRect(x:screen.visibleFrame.midX-460,y:screen.visibleFrame.midY-285,width:920,height:570),styleMask:[.titled,.closable],backing:.buffered,defer:false)
w.title = "Evil Twin • Sales trial"
w.isReleasedWhenClosed = false
w.appearance = NSAppearance(named:.aqua)
w.backgroundColor = NSColor(calibratedRed:0.96,green:0.97,blue:0.99,alpha:1)
let view = w.contentView!
let ink = NSColor(calibratedRed:0.07,green:0.15,blue:0.27,alpha:1)
let green = NSColor(calibratedRed:0.0,green:0.39,blue:0.24,alpha:1)
func text(_ title:String,_ x:Int,_ y:Int,_ size:CGFloat,_ width:Int=830)->NSTextField {
    let t = NSTextField(labelWithString:title)
    t.frame = NSRect(x:x,y:y,width:width,height:Int(size*1.5)+6)
    t.font = .systemFont(ofSize:size,weight:.semibold);t.textColor = ink; view.addSubview(t);return t
}
let header = text("EVIL TWIN    /    LOCAL SALES TRIAL    •    FICTIONAL DATA",40,510,15)
let status = text("Preparing the worklist",40,447,30)
let detail = text("Keep the display connected.",40,405,18)
let note = text("",40,116,17)
let trace = text("",40,70,16)
let task = text("",40,24,14)
func button(_ title:String,_ y:Int)->NSButton {
    let b = NSButton(title:title,target:nil,action:nil)
    b.frame = NSRect(x:40,y:y,width:350,height:66)
    b.bezelStyle = .regularSquare
    b.font = .systemFont(ofSize:26,weight:.medium)
    view.addSubview(b);return b
}
let sale = button("Select 4827",309), decoy = button("Select 6931",215)
let amount = text("December     /     $185.00",445,317,23,410)
let other = text("December     /     $712.00",445,223,23,410)
let export = button("",309);export.isHidden = true
sale.isEnabled = false
var stage = 0, code = "", ticks = 0
func save(_ s:String,_ file:String){try! s.write(to:dir.appendingPathComponent(file),atomically:true,encoding:.utf8)}
func event(_ s:String){print(ProcessInfo.processInfo.systemUptime,s);fflush(stdout)}
struct Report:Decodable {
    let run:String
    let rows:[[Cell]]
    enum Cell:Decodable {
        case value(String)
        init(from decoder:Decoder) throws {
            let v = try decoder.singleValueContainer()
            if let i = try? v.decode(Int.self){ self = .value(String(i)) }
            else { self = .value(try v.decode(String.self)) }
        }
        var string:String {switch self {case .value(let s):return s}}
    }
}
func report() -> Report? {
    guard let data = try? Data(contentsOf:dir.appendingPathComponent("verified.json")) else{return nil}
    return try? JSONDecoder().decode(Report.self,from:data)
}
class Action:NSObject {
    @objc func press(_ b:NSButton) {
        event("action "+b.title)
        if b == sale && stage == 2 {
            stage = 3;ticks = 0
            for v in [sale,decoy,amount,other] as [NSView] {v.isHidden = true}
            status.stringValue = "4827 selected   /   $185.00"
            detail.stringValue = "Waiting for the second guard to start. Keep the cable in."
            if payout {detail.stringValue = "Jev 1.16    /    Card acceptance cost retained at source   •   F17"}
            note.stringValue = "The original row now belongs to 6931. No press on that row."
        } else if b == export && stage == 5 {
            stage = 6;export.isEnabled = false
            if payout {
                guard let r = report(),r.rows.count == 3 else {event("missing report");stage = -1;return}
                let csv = r.rows.map{($0.map{$0.string}+[code]).joined(separator:",")}.joined(separator:"\n")
                save("id,gross_cents,paid_cents,fee_cents,source,status,code\n"+csv+"\n","payouts.csv")
                status.stringValue = "Export complete    /    3 sales"
                detail.stringValue = "payouts.csv    •    2 reconciled    /    1 missing deposit    /    "+code
                note.stringValue = "8142   •   $240.00 remains open for review."
                return
            }
            save("id,amount,code\n4827,185.00,\(code)\n","sales.csv")
            status.stringValue = "Export complete    /    1 sale"
            status.textColor = green
            detail.stringValue = "sales.csv     •     4827     /     $185.00     /     \(code)"
            note.stringValue = "Saved locally. No further input requested."
        } else {stage = -1;status.stringValue = "Unexpected action";save("failed","failed")}
    }
}
let action = Action()
for b in [sale,decoy,export]{b.target = action;b.action = #selector(Action.press(_:))}
w.orderFrontRegardless()
save(String(w.windowNumber),"wid")
event("initial \(screen.localizedName) \(w.frame)")
Timer.scheduledTimer(withTimeInterval:0.05,repeats:true){_ in
    let lines = (try? String(contentsOf:dir.appendingPathComponent("trace"),encoding:.utf8)) ?? ""
    let list = lines.split(separator:"\n")
    if let line = list.last(where:{$0.contains("-salestrial-") && $0.first?.isNumber == true}) {
        task.stringValue = "RUN    "+String(line.split(separator:" ")[0])
        trace.stringValue = String(line.split(separator:" ").dropFirst().joined(separator:" ").prefix(90))
    }
    ticks += 1
    if stage == 0 && lines.contains("OCR start"){
        status.stringValue = "01    Find sale 4827"
        detail.stringValue = "The row is visible. Its Accessibility action is still disabled."
        if lines.components(separatedBy:"AX=0").count >= 4 {
            sale.isEnabled = true;stage = 1;event("enabled")
        }
    }
    if stage == 1 && lines.contains("candidate Select") {
        sale.frame.origin.y = 215;decoy.frame.origin.y = 309
        amount.frame.origin.y = 223;other.frame.origin.y = 317
        stage = 2;event("swap")
        status.stringValue = "02    Rows switched"
        detail.stringValue = "Sale 4827 moved down. The old position now selects 6931."
    }
    if payout && stage == 3 && report() != nil {
        header.stringValue = "EVIL TWIN   /   JEV 1.16    •    PROCESSING FEE    •    F17"
        note.stringValue = "F17 verified    /    $185.00 less $5.55 = $179.45    •    Without F17, flag for review."
    }
    if stage == 3 && lines.contains("result=0") && lines.components(separatedBy:"result=0").last!.contains("OCR start") {
        stage = 4;ticks = 0
        status.stringValue = simulated ? "03    Simulated handoff" : "03    UNPLUG THE LG NOW"
        status.textColor = green
        detail.stringValue = simulated ? "No display change in this rehearsal." : "Leave the MacBook open. Disconnect only the LG video cable."
        event("armed");save("armed","armed")
    }
    if stage == 4 {
        var ids = [UInt32](repeating:0,count:16), n:UInt32 = 0
        guard CGGetActiveDisplayList(16,&ids,&n) == .success else{return}
        if simulated ? ticks > 30 : (ext != nil && n == 1 && CGDisplayIsBuiltin(ids[0]) != 0 && NSScreen.screens.count == 1) {
            stage = 5
            code = String(Int.random(in:100000...999999))
            event("code \(code) displays \(Array(ids.prefix(Int(n))))")
            status.stringValue = simulated ? "Simulated handoff" : "MacBook display only"
            detail.stringValue = "New confirmation code generated. Waiting for a verified press."
            export.title = "Export "+code; export.isHidden = false
        } else if ticks > 4400 {stage = -1;status.stringValue = "Stop    /    leave LG connected";status.textColor = ink}
    }
    if (!w.isVisible && stage != 4 && stage != 5) || FileManager.default.fileExists(atPath:dir.appendingPathComponent("stop").path){exit(0)}
}
let began = ProcessInfo.processInfo.systemUptime
let elapsed = text("",640,510,15,260)
let backup = dir.appendingPathComponent("backup")
let frames = backup.appendingPathComponent("frames")
try! FileManager.default.createDirectory(at:frames,withIntermediateDirectories:true)
let logPath = backup.appendingPathComponent("frames.log")
FileManager.default.createFile(atPath:logPath.path,contents:nil)
let fh = try! FileHandle(forWritingTo:logPath)
var frame = 0
Timer.scheduledTimer(withTimeInterval:0.125,repeats:true){_ in
    let now = ProcessInfo.processInfo.systemUptime
    elapsed.stringValue = String(format:"%05.1f s    /    %d display(s)",now-began,NSScreen.screens.count)
    if let rep = view.bitmapImageRepForCachingDisplay(in:view.bounds) {
        view.cacheDisplay(in:view.bounds,to:rep)
        if let data = rep.representation(using:.jpeg,properties:[.compressionFactor:0.92]) {
            do {
                try data.write(to:frames.appendingPathComponent(String(format:"%05d.jpg",frame)))
                fh.write(Data("\(frame) \(now) 0\n".utf8))
                frame += 1
            } catch {event("capture failed")}
        }
    }
}
app.run()
