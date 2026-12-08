import Foundation

/// What the proxy says about the reader's hosted connection.
public struct HostedDeskStatus: Equatable, Sendable {
    public let connected: Bool
    public let status: String
    public let error: String?

    public init(connected: Bool, status: String, error: String? = nil) {
        self.connected = connected
        self.status = status
        self.error = error
    }

    public var label: String { label(for: "Gmail") }

    /// The status in a few words, naming the product while a sign-in is open.
    public func label(for product: String) -> String {
        if connected { return "Connected" }
        switch status {
        case "missing": return "Not connected"
        case "INITIATED", "PENDING", "pending": return "Waiting for \(product)…"
        case "busy": return "Service busy"
        case "unreachable": return "Can't reach the service"
        case "failed", "error": return "Couldn't check"
        case "expired": return "Subscription ended"
        case "license": return "Key not accepted"
        case "unavailable": return "License check unavailable"
        default: return status.isEmpty ? "Not connected" : status
        }
    }

    /// A transient check failure: retrying the status is the fix, not a new
    /// sign-in. A server-reported desk error ("error") may need a reconnect.
    public var canRetry: Bool {
        status == "busy" || status == "unreachable" || status == "failed"
    }
}

public enum HostedDeskError: Error, LocalizedError, Equatable {
    case message(String)

    public var errorDescription: String? {
        switch self {
        case .message(let text): return text
        }
    }
}

/// The app's side of the hosted desk proxy. The license is the Pro account;
/// the Composio key never leaves the proxy.
public struct HostedDeskClient: Sendable {
    public let base: URL
    public let license: String
    /// This app's version, sent as X-Inkwell-Version so a lifetime key opens
    /// the desks only on the versions it covers. Empty sends nothing.
    public let version: String
    private let transport: @Sendable (URLRequest) async throws -> (Data, Int)

    public init(
        base: URL,
        license: String,
        version: String = "",
        transport: @escaping @Sendable (URLRequest) async throws -> (Data, Int) = { request in
            let (data, response) = try await URLSession.shared.data(for: request)
            return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
        }
    ) {
        self.base = base
        self.license = license
        self.version = version
        self.transport = transport
    }

    /// The license travels in a header and the answer carries mail, so plain
    /// http is allowed only to the machine itself.
    public static func isAllowed(_ url: URL) -> Bool {
        switch (url.scheme ?? "").lowercased() {
        case "https":
            return true
        case "http":
            let host = (url.host ?? "").lowercased()
            return host == "127.0.0.1" || host == "localhost" || host == "::1"
        default:
            return false
        }
    }

    public func status(toolkit: String = "gmail") async -> HostedDeskStatus {
        do {
            let (data, code) = try await transport(request("/status", method: "GET", query: ["toolkit": toolkit]))
            if let refusal = Self.refusal(code: code, data: data) {
                return HostedDeskStatus(connected: false, status: refusal.status, error: refusal.message)
            }
            let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
            if code == 429 {
                // The service allows only a couple of checks in flight per
                // license, and a fixed number each hour. This one was
                // refused, not broken.
                let why = json["error"] as? String ?? ""
                let note = why == "rate limited"
                    ? "The integrations service has had too many checks. Try again later."
                    : "The integrations service is busy. Try again in a moment."
                return HostedDeskStatus(connected: false, status: "busy", error: note)
            }
            guard code == 200 else {
                let said = (json["error"] as? String).flatMap { $0.isEmpty ? nil : $0 }
                return HostedDeskStatus(connected: false, status: "failed", error: said ?? "The integrations service couldn't check this integration.")
            }
            let connected = json["connected"] as? Bool ?? false
            let status = json["status"] as? String ?? (connected ? "ACTIVE" : "unknown")
            return HostedDeskStatus(connected: connected, status: status, error: json["error"] as? String)
        } catch {
            return HostedDeskStatus(connected: false, status: "unreachable", error: "The integrations service couldn't be reached.")
        }
    }

    public func connect(toolkit: String = "gmail") async throws -> URL {
        let body = try JSONSerialization.data(withJSONObject: ["toolkit": toolkit])
        let (data, code) = try await transport(request("/connect", method: "POST", body: body))
        if let refusal = Self.refusal(code: code, data: data) { throw HostedDeskError.message(refusal.message) }
        guard code == 200 else { throw HostedDeskError.message("The integration couldn't start the connection.") }
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        guard let text = json["url"] as? String,
              let url = URL(string: text),
              HostedDeskClient.isAllowed(url) else {
            throw HostedDeskError.message("The integration didn't return a usable Connect Link.")
        }
        return url
    }

    /// What the desks service says this key is. Never throws: a key that
    /// can't be checked right now is `unverified`, not `refused`.
    public func license() async -> ProStatus { await licenseDetails().status }

    /// The status, and for a bought key its owner's purchase email (empty
    /// otherwise), so a renewal checkout can be filled in for them. Never
    /// throws: a key that can't be checked right now is `unverified`.
    public func licenseDetails() async -> (status: ProStatus, email: String) {
        do {
            let (data, code) = try await transport(request("/license", method: "GET"))
            if let refusal = Self.refusal(code: code, data: data) {
                switch refusal.status {
                case "expired": return (.expired, "")
                case "license": return (.refused, "")
                default: return (.unverified(refusal.message), "")
                }
            }
            guard code == 200,
                  let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                  json["ok"] as? Bool == true else {
                return (.unverified("The integrations service answered with an error. Try again in a minute."), "")
            }
            let plan = json["plan"] as? String ?? "comp"
            let major = (json["major"] as? NSNumber)?.intValue
            var email = json["email"] as? String ?? ""
            if email.count > 254 || !email.contains("@") { email = "" }
            // Only an explicit false: older services don't send `allowed`.
            if json["allowed"] as? Bool == false {
                let needed = (json["needed"] as? NSNumber)?.intValue ?? ((major ?? 0) + 1)
                let code = (json["discount"] as? String).flatMap { $0.isEmpty || $0.count > 64 ? nil : $0 }
                return (.upgrade(licensed: major, needed: needed, discount: code), email)
            }
            return (.active(plan: plan, major: major), email)
        } catch {
            return (.unverified("The integrations service couldn't be reached. The key will be checked again later."), "")
        }
    }

    /// What the desks service says when the license itself is the problem:
    /// 401 with `error: "expired"` for a subscription that ended, any other
    /// 401 or 403 for a key it won't accept, and 503 when it couldn't check
    /// the key with the store just now.
    static func refusal(code: Int, data: Data) -> (status: String, message: String)? {
        switch code {
        case 401, 403:
            let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
            if (json["error"] as? String) == "upgrade" {
                return ("upgrade", "Your Pro license is for an earlier Inkwell. Upgrade it to keep your integrations.")
            }
            if (json["error"] as? String) == "expired" {
                return ("expired", "Your Inkwell Pro subscription has ended. Renew it to reopen your integrations; your connected accounts are kept.")
            }
            return ("license", "This license key wasn't accepted. Check it, or paste the key from your receipt email.")
        case 503:
            return ("unavailable", "The license couldn't be checked just now. Try again in a minute.")
        default:
            return nil
        }
    }

    private func request(_ path: String, method: String, body: Data? = nil, query: [String: String] = [:]) -> URLRequest {
        var url = base.appendingPathComponent(path)
        if !query.isEmpty, var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) {
            parts.queryItems = query.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
            url = parts.url ?? url
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("Bearer " + license, forHTTPHeaderField: "authorization")
        if !version.isEmpty { request.setValue(version, forHTTPHeaderField: "x-inkwell-version") }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "content-type")
            request.httpBody = body
        }
        return request
    }
}

