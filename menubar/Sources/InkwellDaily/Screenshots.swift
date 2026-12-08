import AppKit

/// Renders a window into a 2× PNG for the marketing page.
///
/// The Mac this runs on drives a 1920 × 1080 display at 1×, so a normal screen
/// capture would be soft. Instead the window's view is asked to draw into a
/// bitmap rep twice its size, which is the same layout at twice the density.
///
///     INKWELL_DATA_DIR=/tmp/inkwell-demo InkwellDaily --screenshots /tmp/shots
///
/// Nothing here runs unless that argument is passed.
enum Screenshots {
    static var requestedDirectory: URL? {
        let args = CommandLine.arguments
        guard let i = args.firstIndex(of: "--screenshots"), i + 1 < args.count else { return nil }
        return URL(fileURLWithPath: args[i + 1], isDirectory: true)
    }

    /// Capture `window` — the title bar included, so the traffic lights are in
    /// the picture — at 2× into `name`.png.
    @MainActor
    static func capture(_ window: NSWindow, as name: String, into directory: URL) {
        guard let content = window.contentView else { return }
        // The frame view draws the title bar; the content view does not.
        let view = content.superview ?? content
        view.layoutSubtreeIfNeeded()
        let size = view.bounds.size
        let scale: CGFloat = 2
        guard size.width > 8, size.height > 8 else { return }
        guard let rep = NSBitmapImageRep(
            bitmapDataPlanes: nil,
            pixelsWide: Int(size.width * scale),
            pixelsHigh: Int(size.height * scale),
            bitsPerSample: 8,
            samplesPerPixel: 4,
            hasAlpha: true,
            isPlanar: false,
            colorSpaceName: .deviceRGB,
            bytesPerRow: 0,
            bitsPerPixel: 0
        ) else { return }
        rep.size = size
        view.cacheDisplay(in: view.bounds, to: rep)
        guard let data = rep.representation(using: .png, properties: [:]) else { return }
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try? data.write(to: directory.appendingPathComponent(name + ".png"))
    }
}
