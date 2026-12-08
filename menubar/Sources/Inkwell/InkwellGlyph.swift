import AppKit

/// The menu bar mark: a filled mid-century inkwell with its lid ajar, drawn
/// as a template image so macOS picks the menu bar's own black or white.
enum InkwellGlyph {
    static func menuBar(unread: Bool) -> NSImage {
        let size = NSSize(width: 34, height: 22)
        let image = NSImage(size: size, flipped: false) { rect in
            NSColor.clear.setFill()
            rect.fill()

            let scale = size.width / 34.0
            func point(_ x: CGFloat, _ y: CGFloat) -> NSPoint {
                NSPoint(x: x * scale, y: y * scale)
            }

            NSColor.black.setFill()

            // The menu bar mark: a wide horizontal pill at twice the size,
            // with the nib cut out of it, standing vertical and flipped so
            // the tip points down. Template art, so the menu bar supplies the
            // colour and both the nib and the unread dot stay negative.
            let pill = NSBezierPath(
                roundedRect: NSRect(x: 0.5 * scale, y: 1.25 * scale, width: 33 * scale, height: 19.5 * scale),
                xRadius: 9.75 * scale,
                yRadius: 9.75 * scale
            )
            let nib = NSBezierPath()
            nib.move(to: point(13.95, 17.03))
            nib.curve(to: point(17.00, 18.50), controlPoint1: point(13.95, 18.05), controlPoint2: point(15.20, 18.50))
            nib.curve(to: point(20.05, 17.03), controlPoint1: point(18.80, 18.50), controlPoint2: point(20.05, 18.05))
            nib.line(to: point(20.05, 16.36))
            nib.curve(to: point(21.29, 13.88), controlPoint1: point(20.84, 15.46), controlPoint2: point(21.29, 14.67))
            nib.line(to: point(21.29, 13.43))
            nib.curve(to: point(18.58, 9.82), controlPoint1: point(20.50, 12.07), controlPoint2: point(19.48, 10.94))
            nib.curve(to: point(17.00, 3.50), controlPoint1: point(17.79, 8.46), controlPoint2: point(17.23, 6.54))
            nib.curve(to: point(15.42, 9.82), controlPoint1: point(16.77, 6.54), controlPoint2: point(16.21, 8.46))
            nib.curve(to: point(12.71, 13.43), controlPoint1: point(14.52, 10.94), controlPoint2: point(13.50, 12.07))
            nib.line(to: point(12.71, 13.88))
            nib.curve(to: point(13.95, 16.36), controlPoint1: point(12.71, 14.67), controlPoint2: point(13.16, 15.46))
            nib.close()
            pill.append(nib)
            // The breather hole and the slit are punched back through, so
            // the nib reads as a nib: one white hole, two tines.
            pill.appendOval(in: NSRect(x: 15.55 * scale, y: 11.15 * scale, width: 2.9 * scale, height: 2.9 * scale))
            pill.appendRect(NSRect(x: 16.65 * scale, y: 4.0 * scale, width: 0.7 * scale, height: 7.6 * scale))
            if unread {
                pill.appendOval(in: NSRect(x: 28.4 * scale, y: 9.9 * scale, width: 2.8 * scale, height: 2.8 * scale))
            }
            pill.windingRule = .evenOdd
            pill.fill()

            return true
        }
        image.isTemplate = true
        return image
    }
}
