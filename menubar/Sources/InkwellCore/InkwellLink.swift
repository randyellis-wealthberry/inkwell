import Foundation

extension URL {
    /// Inkwell's own links. The scheme is `inkwell` from 2.0; editions and
    /// notifications made before that carry `inkwell-daily://`, and both open
    /// the same paper, so the app keeps answering to the old one.
    public var isInkwellLink: Bool {
        let name = (scheme ?? "").lowercased()
        return name == "inkwell" || name == "inkwell-daily"
    }
}
