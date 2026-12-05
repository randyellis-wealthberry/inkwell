import Foundation
import Security

/// One Buy button: a plan and the checkout page it opens.
public struct CheckoutPlan: Identifiable, Equatable, Sendable {
    public let id: String
    public let url: URL

    public var title: String {
        switch id {
        case "monthly": return "Monthly"
        case "yearly": return "Yearly"
        case "lifetime": return "Lifetime"
        default: return id.capitalized
        }
    }
}

/// The Buy buttons, and whether a bought key comes back to the app by itself
/// (the service's purchase webhook is set up). When it doesn't, the reader
/// pastes the key from the receipt email.
public struct CheckoutOffer: Equatable, Sendable {
    public let plans: [CheckoutPlan]
    public let delivery: Bool
}

/// What collecting a bought key turned up.
public enum ClaimResult: Equatable, Sendable {
    case key(String)
    case pending
    case failed(String)
}

/// Buying Pro from the app. Neither call needs a license: the Buy buttons
/// come from `GET /plans`, and a bought key is collected from `GET /claim`
/// with the one-time claim this app made and sent along with the checkout.
/// A key is never taken from a link, so no web page can push one in.
public struct CheckoutClient: Sendable {
    public let base: URL
    private let transport: @Sendable (URLRequest) async throws -> (Data, Int)

    public init(
        base: URL,
        transport: @escaping @Sendable (URLRequest) async throws -> (Data, Int) = { request in
            let (data, response) = try await URLSession.shared.data(for: request)
            return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
        }
    ) {
        self.base = base
        self.transport = transport
    }

    /// 32 random bytes, base64url without padding: 43 characters.
    public static func makeClaim() -> String? {
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { return nil }
        return Data(bytes).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    /// The plan's checkout page, carrying the claim as hidden custom data, and
    /// the buyer's email when it's known (an upgrade lands on the same customer).
    public static func checkoutURL(_ plan: CheckoutPlan, claim: String, email: String? = nil, discount: String? = nil) -> URL? {
        guard var parts = URLComponents(url: plan.url, resolvingAgainstBaseURL: false) else { return nil }
        var items = parts.queryItems ?? []
        if !claim.isEmpty { items.append(URLQueryItem(name: "checkout[custom][claim]", value: claim)) }
        if let email, !email.isEmpty { items.append(URLQueryItem(name: "checkout[email]", value: email)) }
        if let discount, !discount.isEmpty { items.append(URLQueryItem(name: "checkout[discount_code]", value: discount)) }
        parts.queryItems = items.isEmpty ? nil : items
        return parts.url
    }

    public func plans() async throws -> CheckoutOffer {
        let (data, code) = try await transport(URLRequest(url: base.appendingPathComponent("/plans")))
        guard code == 200,
              let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let list = json["plans"] as? [[String: Any]] else {
            throw HostedDeskError.message("The plans couldn't be loaded.")
        }
        let plans: [CheckoutPlan] = list.compactMap { item in
            guard let id = item["id"] as? String, ["monthly", "yearly", "lifetime"].contains(id),
                  let text = item["url"] as? String, let url = URL(string: text),
                  url.scheme?.lowercased() == "https" else { return nil }
            return CheckoutPlan(id: id, url: url)
        }
        return CheckoutOffer(plans: plans, delivery: json["delivery"] as? Bool == true)
    }

    public func claim(_ claim: String) async -> ClaimResult {
        var request = URLRequest(url: base.appendingPathComponent("/claim"))
        request.setValue(claim, forHTTPHeaderField: "x-inkwell-claim")
        do {
            let (data, code) = try await transport(request)
            if code == 404 { return .pending }
            guard code == 200,
                  let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                  let key = json["key"] as? String, !key.isEmpty, key.count <= 200 else {
                return .failed("The purchase couldn't be collected (the service answered \(code)).")
            }
            return .key(key)
        } catch {
            return .failed(error.localizedDescription)
        }
    }
}
