// Crop and resize a PNG or JPEG from the command line, for the screenshot
// pipeline. Rectangles are in pixels from the top-left, as an image editor
// would show them (CGImage crops from the top-left too, so no flip).
//
//   swift scripts/tools/crop.swift in.png out.png X Y W H [targetWidth]
//
// With targetWidth the crop is resampled to that width, keeping its aspect.

import AppKit

let a = CommandLine.arguments
guard a.count >= 7 else {
    print("usage: crop.swift in out x y w h [targetWidth]")
    exit(1)
}
guard let src = NSImage(contentsOfFile: a[1])?.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    print("cannot read \(a[1])")
    exit(2)
}
let rect = CGRect(x: Double(a[3])!, y: Double(a[4])!, width: Double(a[5])!, height: Double(a[6])!)
guard let cropped = src.cropping(to: rect) else {
    print("rect outside the image")
    exit(3)
}

var out = cropped
if a.count >= 8, let target = Double(a[7]), target > 0, target != Double(cropped.width) {
    let h = Int((Double(cropped.height) * target / Double(cropped.width)).rounded())
    let image = NSImage(size: NSSize(width: target, height: Double(h)))
    image.lockFocus()
    NSGraphicsContext.current?.imageInterpolation = .high
    NSImage(cgImage: cropped, size: NSSize(width: cropped.width, height: cropped.height))
        .draw(in: NSRect(x: 0, y: 0, width: target, height: Double(h)))
    image.unlockFocus()
    guard let rep = NSBitmapImageRep(data: image.tiffRepresentation!), let scaled = rep.cgImage else { exit(4) }
    out = scaled
}

let rep = NSBitmapImageRep(cgImage: out)
let isJPEG = a[2].lowercased().hasSuffix(".jpg") || a[2].lowercased().hasSuffix(".jpeg")
let type: NSBitmapImageRep.FileType = isJPEG ? .jpeg : .png
let props: [NSBitmapImageRep.PropertyKey: Any] = isJPEG ? [.compressionFactor: 0.84] : [:]
try! rep.representation(using: type, properties: props)!.write(to: URL(fileURLWithPath: a[2]))
print("\(out.width)x\(out.height) → \(a[2])")
