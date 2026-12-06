import Foundation

/// Whether this Mac is in Pro mode, as the desks service last said.
///
/// Only the service can say a key is good: a key saved on the machine is
/// `unverified` until it answers. The app shows this in the menu, the paper
/// window's bar, Settings and the Pro window.
public enum ProStatus: Equatable, Sendable {
    /// No license key saved.
    case free
    /// A key is saved and is being checked.
    case checking
    /// The service accepted the key. `plan` is "subscription", "lifetime" or
    /// "comp"; `major` is the version a lifetime key covers.
    case active(plan: String, major: Int?)
    /// A subscription that has ended.
    case expired
    /// A key the service won't accept.
    case refused
    /// A lifetime key for an earlier major version of Inkwell. `discount` is
    /// the upgrade code the service offers its holder, if any.
    case upgrade(licensed: Int?, needed: Int, discount: String?)
    /// A key is saved, but it couldn't be checked: no service set, or the
    /// service or the store couldn't be reached.
    case unverified(String)

    public var isPro: Bool {
        if case .active = self { return true }
        return false
    }

    /// The plan in a few words: "Subscription", "Lifetime · version 1".
    public var planLabel: String {
        switch self {
        case .free: return "Free"
        case .checking: return "Checking your key…"
        case .active(let plan, let major):
            switch plan {
            case "subscription": return "Subscription"
            case "lifetime": return major.map { "Lifetime · version \($0)" } ?? "Lifetime"
            default: return "Complimentary"
            }
        case .expired: return "Subscription ended"
        case .refused: return "Key not accepted"
        case .upgrade: return "Upgrade needed"
        case .unverified: return "Key saved, not verified"
        }
    }

    /// The plan as the settings window and the menu bar menu say it. A comp
    /// key reads "Unlocked" there; the Pro window keeps "Complimentary".
    public var planMenuLabel: String {
        if case .active(let plan, _) = self, plan == "comp" { return "Unlocked" }
        return planLabel
    }

    /// The line in the menu bar menu. It opens the Pro window.
    public var menuTitle: String {
        switch self {
        case .free: return "Get Inkwell Pro…"
        case .expired: return "Inkwell Pro · Subscription ended — Renew…"
        case .upgrade: return "Inkwell Pro · Upgrade to keep your integrations…"
        default: return "Inkwell Pro · " + planMenuLabel
        }
    }

    /// One sentence for the Pro window and Settings, when there's more to say.
    public var detail: String? {
        switch self {
        case .free: return "Add a license key to open the five desks, the integrations library and the front-page photo."
        case .checking: return nil
        case .active: return "Pro is on: the desks, the integrations library and the front-page photo print with each edition."
        case .expired: return "Renew to reopen the desks. Your connected accounts are kept."
        case .refused: return "Check the key, or paste it again from your receipt email."
        case .upgrade(let licensed, let needed, _):
            let has = licensed.map { "Inkwell \($0)" } ?? "an earlier Inkwell"
            return "Your lifetime license covers \(has), and this is Inkwell \(needed). Upgrade it to keep your integrations; your connected accounts are kept."
        case .unverified(let why): return why
        }
    }
}
