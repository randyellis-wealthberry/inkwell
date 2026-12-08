import Foundation
import Security

/// Image service API keys live in the login Keychain, where the CLI reads
/// them with `security find-generic-password`; never in config.json.
enum Keychain {
    private static let account = "api-key"

    static func service(_ id: String) -> String { "com.wealthberrylabs.inkwell.\(id)" }
    /// Keys saved before 2.0 sit under the old bundle name.
    static func legacyService(_ id: String) -> String { "com.wealthberrylabs.inkwell-daily.\(id)" }

    static func has(_ id: String) -> Bool {
        if exists(service(id)) { return true }
        // Copy a pre-2.0 key to the new name, so the morning run finds it too.
        if let key = read(legacyService(id)) {
            try? set(id, key: key)
            return true
        }
        return false
    }

    private static func item(service name: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: name, kSecAttrAccount as String: account]
    }

    private static func exists(_ name: String) -> Bool {
        SecItemCopyMatching(item(service: name) as CFDictionary, nil) == errSecSuccess
    }

    private static func read(_ name: String) -> String? {
        var query = item(service: name)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func set(_ id: String, key: String) throws {
        remove(id)
        let trimmed = key.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        var item: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service(id),
            kSecAttrAccount as String: account,
            kSecAttrLabel as String: "Inkwell · \(id) API key",
            kSecValueData as String: Data(trimmed.utf8),
        ]
        if let access = access(id) { item[kSecAttrAccess as String] = access }
        let status = SecItemAdd(item as CFDictionary, nil)
        guard status == errSecSuccess else {
            throw InkwellCLIError(message: SecCopyErrorMessageString(status, nil) as String? ?? "The Keychain said no (\(status)).")
        }
    }

    // The morning run reads the key unattended through /usr/bin/security, so
    // that tool and this app are trusted up front; nothing prompts at 5am.
    private static func access(_ id: String) -> SecAccess? {
        var apps: [SecTrustedApplication] = []
        for path in [nil, "/usr/bin/security"] as [String?] {
            var app: SecTrustedApplication?
            if SecTrustedApplicationCreateFromPath(path, &app) == errSecSuccess, let app { apps.append(app) }
        }
        var access: SecAccess?
        guard SecAccessCreate("Inkwell · \(id) API key" as CFString, apps as CFArray, &access) == errSecSuccess else { return nil }
        return access
    }

    static func remove(_ id: String) {
        SecItemDelete(item(service: service(id)) as CFDictionary)
        SecItemDelete(item(service: legacyService(id)) as CFDictionary)
    }
}
