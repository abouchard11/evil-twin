// macOS Vision OCR for a screenshot: prints "x\ty\tw\th\ttext" in image pixels.
// Build: swiftc -O ocr.swift -o /tmp/evil-twin-ocr ; Run: /tmp/evil-twin-ocr /path/shot.png
import Foundation
import Vision
import AppKit

let path = CommandLine.arguments[1]
guard let img = NSImage(contentsOfFile: path),
      let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { exit(1) }
let W = CGFloat(cg.width), H = CGFloat(cg.height)
let req = VNRecognizeTextRequest()
req.recognitionLevel = .accurate
req.usesLanguageCorrection = true
try VNImageRequestHandler(cgImage: cg, options: [:]).perform([req])
for o in (req.results ?? []) {
    if let c = o.topCandidates(1).first {
        let b = o.boundingBox
        let x = Int(b.minX * W), y = Int((1 - b.maxY) * H)
        let w = Int(b.width * W), h = Int(b.height * H)
        print("\(x)\t\(y)\t\(w)\t\(h)\t\(c.string)")
    }
}
