import Foundation

/// The Pro license, in `pro.json` beside the editions, mode 0600.
///
/// It lives here rather than in `config.json` for one reason: `inkwell-daily
/// config` prints config.json, and that output ends up in bug reports and CI
/// logs. A license is a working credential for someone's mail.
///
/// `inkwell-daily pro activate` writes the same file, so this merges rather than
/// replacing: the CLI may set `url`; both may set `license`.
public enum ProStore {
    public static func read(_ url: URL) -> [String: Any] {
        guard let data = try? Data(contentsOf: url),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return [:]
        }
        return object
    }

    public static func license(_ url: URL) -> String {
        (read(url)["license"] as? String) ?? ""
    }

    public static func setLicense(_ license: String, at url: URL) throws {
        var values = read(url)
        values["license"] = license
        try write(values, to: url)
    }

    /// The purchase email of the key in use, kept so a renewal or upgrade
    /// checkout is filled in for the same customer (and its connected accounts).
    public static func email(_ url: URL) -> String {
        (read(url)["email"] as? String) ?? ""
    }

    public static func setEmail(_ email: String, at url: URL) throws {
        var values = read(url)
        guard (values["email"] as? String) != email else { return }
        if email.isEmpty { values.removeValue(forKey: "email") } else { values["email"] = email }
        try write(values, to: url)
    }

    /// A checkout the app is waiting on: the one-time claim it sent, and when.
    /// Kept here, beside the license and just as private, so a purchase
    /// finished after the app restarts still reaches it.
    public static func pendingClaim(_ url: URL) -> (claim: String, at: Date)? {
        guard let item = read(url)["pendingClaim"] as? [String: Any],
              let claim = item["claim"] as? String, !claim.isEmpty,
              let at = (item["at"] as? NSNumber)?.doubleValue else { return nil }
        return (claim, Date(timeIntervalSince1970: at))
    }

    public static func setPendingClaim(_ claim: String?, at date: Date = Date(), file url: URL) throws {
        var values = read(url)
        if let claim {
            values["pendingClaim"] = ["claim": claim, "at": date.timeIntervalSince1970]
        } else {
            values.removeValue(forKey: "pendingClaim")
        }
        try write(values, to: url)
    }

    private static func write(_ values: [String: Any], to url: URL) throws {
        let data = try JSONSerialization.data(withJSONObject: values, options: [.prettyPrinted, .sortedKeys])
        let directory = url.deletingLastPathComponent()
        try FileManager.default.createDirectory(
            at: directory,
            withIntermediateDirectories: true,
            attributes: [.posixPermissions: 0o700]
        )
        try (String(data: data, encoding: .utf8) ?? "{}").appending("\n").write(to: url, atomically: true, encoding: .utf8)
        try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: url.path)
    }
}
