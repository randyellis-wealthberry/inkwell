import AppKit
import Foundation
import InkwellCore
import Observation
import ServiceManagement
import UniformTypeIdentifiers

struct InkwellTheme: Identifiable, Sendable, Hashable {
    let id: String
    let name: String

    static let all: [InkwellTheme] = [
        .init(id: "auto", name: "Auto"),
        .init(id: "firstlight", name: "First Light"),
        .init(id: "sunday", name: "Sunday Paper"),
        .init(id: "nocturne", name: "Nocturne"),
        .init(id: "sepia", name: "Sepia"),
        .init(id: "gilt", name: "Gilt"),
        .init(id: "century", name: "Century"),
    ]
}

struct DeskSettings: Sendable, Equatable {
    var data = "composio"
    var model = "inkwell"
    var proxyUrl = "http://127.0.0.1:8787"
    var license = ""
}

/// The paper's looks: `inkwell-daily style`.
struct PaperLook: Identifiable, Sendable, Hashable {
    let id: String
    let name: String

    static let all: [PaperLook] = [
        .init(id: "table", name: "On the table"),
        .init(id: "sky", name: "In the sky"),
        .init(id: "space", name: "Zero gravity"),
        .init(id: "nomad", name: "Digital nomad"),
        .init(id: "overlook", name: "View overlooking"),
        .init(id: "tropical", name: "Tropical landscape"),
        .init(id: "flat", name: "Flat"),
    ]
}

/// The type pairings `inkwell-daily font` knows; lib/fonts.js has the faces.
struct InkwellFont: Identifiable, Sendable, Hashable {
    let id: String
    let name: String

    static let all: [InkwellFont] = [
        .init(id: "inkwell", name: "Inkwell"),
        .init(id: "broadsheet", name: "Broadsheet"),
        .init(id: "gazette", name: "Gazette"),
        .init(id: "modern", name: "Modern"),
        .init(id: "bodoni", name: "Bodoni"),
        .init(id: "weekend", name: "Weekend"),
        .init(id: "literary", name: "Literary"),
    ]
}

/// The pages of the one Settings window, listed in its sidebar. Deep links
/// (`inkwell-daily://pro`, the menu's Pro entry) pick one and bring it up.
enum SettingsPage: String, CaseIterable, Identifiable, Sendable {
    case general
    case appearance
    case headlines
    case pro
    case privacy

    var id: String { rawValue }

    var title: String {
        switch self {
        case .general: return "General"
        case .appearance: return "Appearance"
        case .headlines: return "Headlines"
        case .pro: return "Inkwell Pro"
        case .privacy: return "Privacy"
        }
    }

    var icon: String {
        switch self {
        case .general: return "slider.horizontal.3"
        case .appearance: return "paintbrush"
        case .headlines: return "newspaper"
        case .pro: return "checkmark.seal"
        case .privacy: return "hand.raised"
        }
    }

    var kicker: String {
        self == .pro ? "Inkwell Pro" : title
    }
}

@Observable
@MainActor
final class InkwellModel {
    private(set) var status: InkwellStatus = .empty
    private(set) var cliURL: URL?
    private(set) var isBuilding = false
    private(set) var lastError: String?

    var hour = 5
    var notify = true
    var theme = "auto"
    /// Anonymous performance data, from config.json's "telemetry".
    var telemetryEnabled = false
    /// Whether the first-run setup has been completed.
    var onboarded = false
    var font = "inkwell"
    var isApplying = false
    /// What the Paper window is previewing; it equals theme and font until
    /// you pick something there, and goes back to them on Apply or Revert.
    var look = "table"
    /// Grain and creases over the paper, from config.json's "texture".
    var grain = false
    var creases = false
    var draftTheme = "auto"
    var draftFont = "inkwell"
    var draftLook = "table"
    var desk = DeskSettings()
    /// Each Pro desk's connection, by desk id, as the service last said.
    var deskStatus: [String: HostedDeskStatus] = [:]
    var connectingDesk: String?
    /// The Buy buttons, from the desks service.
    var plans: [CheckoutPlan] = []
    /// Whether a bought key comes back by itself; otherwise it's pasted.
    var deliveryReady = false
    /// Said after opening a checkout that won't deliver the key by itself.
    var purchaseNote: String?
    /// Set while the app waits for a checkout it opened to finish.
    var waitingForPurchase = false
    var purchaseError: String?
    /// Pro mode, as the desks service last said. Shown in the menu, the
    /// paper window's bar, Settings and the Pro window.
    var pro: ProStatus = .free
    var hasDraft: Bool { draftTheme != theme || draftFont != font || draftLook != look }
    /// Mornings still to go, by theme id; a theme missing here is unlocked.
    var themeLocks: [String: Int] = [:]
    var launchAtLogin = false
    var headlines = Headlines()
    var headshotCount = InkwellPaths.headshotCount()
    var generatorTest: GeneratorTest = .idle
    var hasServiceKey = false
    var loginItemError: String?

    @ObservationIgnored private var cli: InkwellCLI?
    @ObservationIgnored private var refreshTask: Task<Void, Never>?
    @ObservationIgnored var onStatusChange: (() -> Void)?
    @ObservationIgnored var onDeskAction: ((DeskRequest?) -> Void)?
    /// The paper's "Plan & license" link, which opens the Pro window.
    @ObservationIgnored var onProAction: (() -> Void)?
    /// Opens the paper's Integrations page from Settings and closes Settings.
    @ObservationIgnored var onOpenIntegrations: (() -> Void)?
    /// Runs the first-time setup again, from Settings.
    @ObservationIgnored var onRunSetup: (() -> Void)?
    /// The page the Settings window is on, so a link can turn the page.
    var settingsPage: SettingsPage = .general
    @ObservationIgnored private var hasDraftInFlight = false
    /// When, and for which key and service, Pro was last checked.
    @ObservationIgnored private var proCheckedAt: Date?
    @ObservationIgnored private var proCheckedFor = ""
    @ObservationIgnored private var proTask: Task<Void, Never>?
    @ObservationIgnored private var desksTask: Task<Void, Never>?
    @ObservationIgnored private var purchaseTask: Task<Void, Never>?
    /// One settings save (and restyle) runs at a time; a change made while
    /// one is running is picked up by a second pass, so the last pick wins.
    @ObservationIgnored private var isCommitting = false
    @ObservationIgnored private var commitPending = false
    /// One preview runs at a time. The token marks the newest request, so a
    /// slow answer for an older pick never paints over a newer one.
    @ObservationIgnored private var previewToken = 0
    @ObservationIgnored private var isPreviewing = false
    @ObservationIgnored private var previewPending = false
    @ObservationIgnored private lazy var paper: PaperWindow = {
        let window = PaperWindow(model: self)
        window.onRate = { [weak self] rating in self?.ratePortrait(rating) }
        window.onClose = { [weak self] in self?.paperClosed() }
        window.onShare = { [weak self] request in self?.share(request) }
        window.onDesk = { [weak self] request in self?.onDeskAction?(request) }
        window.onPro = { [weak self] in self?.onProAction?() }
        return window
    }()

    init() {
        let url = Self.resolveCLI()
        cliURL = url
        cli = url.map(InkwellCLI.init(url:))

        refresh()
        refreshConfig()
        refreshPro()
        resumePurchase()
        refreshLaunchAtLogin()
        startRefreshing()
        registerAtLoginIfInstalled()
    }

    private static func resolveCLI() -> URL? {
        if let saved = UserDefaults.standard.string(forKey: "InkwellCLIPath"),
           FileManager.default.isExecutableFile(atPath: saved) {
            return URL(fileURLWithPath: saved)
        }
        return InkwellPaths.locateCLI()
    }

    func refresh() {
        status = InkwellStatus.load()
        onStatusChange?()
    }

    func refreshConfig() {
        let config = ConfigStore.read(InkwellPaths.configFile())
        if let value = config["hour"] as? NSNumber {
            hour = value.intValue
        }
        if let value = config["notify"] as? Bool {
            notify = value
        }
        // While a change is being saved, the file on disk is older than the
        // pick on screen; reading it now would snap the picker back.
        if !isCommitting {
            telemetryEnabled = (config["telemetry"] as? String) == "anonymous"
            onboarded = (config["onboarded"] as? Bool) == true
            if let value = config["theme"] as? String, !value.isEmpty {
                // "milestone" was the old auto-advance setting; Auto replaces it.
                theme = ["milestone", "earned", "advance", "autoadvance"].contains(value.lowercased()) ? "auto" : value
            }
            if let value = config["font"] as? String, !value.isEmpty {
                font = value
            }
            look = (config["style"] as? String).flatMap { PaperLook.all.map(\.id).contains($0) ? $0 : nil } ?? "table"
            let texture = config["texture"] as? [String: Any] ?? [:]
            grain = texture["grain"] as? Bool == true
            creases = texture["creases"] as? Bool == true
        }
        if !hasDraftInFlight { draftTheme = theme; draftFont = font; draftLook = look }
        headlines = Headlines(config["headlines"] as? [String: Any] ?? [:])
        hasServiceKey = !headlines.service.isEmpty && Keychain.has(headlines.service)
        let sources = config["sources"] as? [String: Any] ?? [:]
        let gmail = sources["gmail"] as? [String: Any] ?? [:]
        desk = DeskSettings(
            data: (gmail["data"] as? String) ?? "composio",
            model: (gmail["model"] as? String) ?? "inkwell",
            proxyUrl: (gmail["proxyUrl"] as? String) ?? "http://127.0.0.1:8787",
            license: currentLicense(gmail: gmail)
        )
    }

    /// The license belongs in pro.json. Older builds kept it in config.json,
    /// which `inkwell-daily config` prints, so move it once and scrub it there.
    private func currentLicense(gmail: [String: Any]) -> String {
        let file = InkwellPaths.proFile()
        let saved = ProStore.license(file)
        if !saved.isEmpty { return saved }
        guard let old = gmail["license"] as? String, !old.isEmpty else { return "" }
        do {
            try ProStore.setLicense(old, at: file)
            scrubLicenseFromConfig()
        } catch {
            // Keep the old copy rather than lose the license to a failed write.
        }
        return old
    }

    private func scrubLicenseFromConfig() {
        var sources = ConfigStore.read(InkwellPaths.configFile())["sources"] as? [String: Any] ?? [:]
        guard var gmail = sources["gmail"] as? [String: Any], gmail["license"] != nil else { return }
        gmail.removeValue(forKey: "license")
        sources["gmail"] = gmail
        try? ConfigStore.set("sources", sources, at: InkwellPaths.configFile())
    }

    func setDesk(_ value: DeskSettings) {
        let keyChanged = value.license != desk.license || value.proxyUrl != desk.proxyUrl
        desk = value
        defer { if keyChanged { refreshPro(force: true, rebuildIfActivated: true) } }
        do {
            var sources = ConfigStore.read(InkwellPaths.configFile())["sources"] as? [String: Any] ?? [:]
            var gmail = sources["gmail"] as? [String: Any] ?? [:]
            gmail["data"] = value.data
            gmail["model"] = value.model
            gmail["proxyUrl"] = value.proxyUrl
            gmail.removeValue(forKey: "license")
            sources["gmail"] = gmail
            try ConfigStore.set("sources", sources, at: InkwellPaths.configFile())
            try ProStore.setLicense(value.license, at: InkwellPaths.proFile())
        } catch {
            lastError = error.localizedDescription
            refreshConfig()
        }
    }

    /// This app's version, from its Info.plist (build.sh writes package.json's).
    static let appVersion = (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? ""

    private func hostedClient() -> HostedDeskClient? {
        guard let base = URL(string: desk.proxyUrl), !desk.license.isEmpty,
              HostedDeskClient.isAllowed(base) else { return nil }
        return HostedDeskClient(base: base, license: desk.license, version: Self.appVersion)
    }

    // Asks the desks service what the saved key is. At most every ten
    // minutes, unless the key or the service changed. When a newly entered
    // key turns Pro on, the newest edition is set again so its desks print.
    func refreshPro(force: Bool = false, rebuildIfActivated: Bool = false) {
        let target = desk.license + "\n" + desk.proxyUrl
        let keyChanged = target != proCheckedFor
        if !force, !keyChanged, let at = proCheckedAt, Date().timeIntervalSince(at) < 600 { return }
        proCheckedFor = target
        proCheckedAt = Date()
        proTask?.cancel()
        guard !desk.license.isEmpty else {
            pro = .free
            onStatusChange?()
            return
        }
        guard let client = hostedClient() else {
            pro = .unverified(desk.proxyUrl.isEmpty
                ? "Set the integrations service address in Inkwell Pro settings."
                : "The integrations service must use https, or http to this machine.")
            onStatusChange?()
            return
        }
        let was = pro
        // A badge already on stays on while the same key is rechecked; a new
        // key shows as being checked.
        if !was.isPro || keyChanged { pro = .checking }
        proTask = Task {
            let (now, email) = await client.licenseDetails()
            guard !Task.isCancelled else { return }
            self.pro = now
            // Remember who bought this key, for filling in a renewal.
            if now.isPro, !email.isEmpty { try? ProStore.setEmail(email, at: InkwellPaths.proFile()) }
            self.onStatusChange?()
            if now.isPro { self.refreshDesks() }
            if rebuildIfActivated, now.isPro, !was.isPro, self.status.latest != nil { self.resetLatest() }
        }
    }

    // MARK: The Pro window

    /// Saves a pasted key and checks it. The Pro window follows `pro`.
    func activate(_ key: String) {
        let clean = key.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return }
        // The same key again (say, after the service was down): just recheck.
        if clean == desk.license {
            refreshPro(force: true, rebuildIfActivated: true)
            return
        }
        var next = desk
        next.license = clean
        // The desk sources that never worked are not offered any more.
        next.data = "composio"
        next.model = "inkwell"
        setDesk(next)
    }

    // MARK: Buying

    private func checkoutClient() -> CheckoutClient? {
        guard let base = URL(string: desk.proxyUrl), HostedDeskClient.isAllowed(base) else { return nil }
        return CheckoutClient(base: base)
    }

    func loadPlans() {
        guard let client = checkoutClient() else { plans = []; deliveryReady = false; return }
        Task {
            let offer = try? await client.plans()
            self.plans = offer?.plans ?? []
            self.deliveryReady = offer?.delivery ?? false
        }
    }

    /// Opens the plan's checkout with a fresh one-time claim, then waits for
    /// the key to come back. The claim is kept in pro.json, so a purchase
    /// finished after a restart still arrives.
    func buy(_ plan: CheckoutPlan) {
        let email = ProStore.email(InkwellPaths.proFile())
        // An older lifetime key's holder gets the upgrade code the service offered.
        var discount: String?
        if case .upgrade(_, _, let code) = pro { discount = code }
        purchaseError = nil
        // No webhook on the service: the key can only come by email, so don't
        // promise otherwise or wait for it.
        guard deliveryReady else {
            guard let url = CheckoutClient.checkoutURL(plan, claim: "", email: email, discount: discount) else { return }
            NSWorkspace.shared.open(url)
            purchaseNote = "When the checkout is done, paste the key from your receipt email below."
            return
        }
        guard let claim = CheckoutClient.makeClaim(),
              let url = CheckoutClient.checkoutURL(plan, claim: claim, email: email, discount: discount) else {
            purchaseError = "The checkout couldn't be opened."
            return
        }
        do {
            try ProStore.setPendingClaim(claim, file: InkwellPaths.proFile())
        } catch {
            purchaseError = "The purchase couldn't be prepared: \(error.localizedDescription)"
            return
        }
        purchaseNote = nil
        NSWorkspace.shared.open(url)
        waitForPurchase(claim, until: Date().addingTimeInterval(30 * 60))
    }

    /// Stops waiting. The key still arrives by email.
    func stopWaitingForPurchase() {
        purchaseTask?.cancel()
        purchaseTask = nil
        waitingForPurchase = false
        try? ProStore.setPendingClaim(nil, file: InkwellPaths.proFile())
    }

    // A checkout opened before the app quit: keep waiting for a while. The
    // service keeps an uncollected key for a day.
    private func resumePurchase() {
        guard let pending = ProStore.pendingClaim(InkwellPaths.proFile()) else { return }
        guard Date().timeIntervalSince(pending.at) < 24 * 60 * 60 else {
            try? ProStore.setPendingClaim(nil, file: InkwellPaths.proFile())
            return
        }
        waitForPurchase(pending.claim, until: Date().addingTimeInterval(30 * 60))
    }

    private func waitForPurchase(_ claim: String, until deadline: Date) {
        purchaseTask?.cancel()
        waitingForPurchase = true
        purchaseTask = Task {
            while !Task.isCancelled, Date() < deadline {
                if let client = self.checkoutClient() {
                    switch await client.claim(claim) {
                    case .key(let key):
                        guard !Task.isCancelled else { return }
                        try? ProStore.setPendingClaim(nil, file: InkwellPaths.proFile())
                        self.waitingForPurchase = false
                        self.purchaseTask = nil
                        self.activate(key)
                        return
                    case .pending, .failed:
                        break
                    }
                }
                try? await Task.sleep(for: .seconds(3))
            }
            guard !Task.isCancelled else { return }
            // Gave up for now; the claim stays, so the next launch tries again.
            self.waitingForPurchase = false
            self.purchaseTask = nil
        }
    }

    func removeLicense() {
        var next = desk
        next.license = ""
        deskStatus = [:]
        setDesk(next)
    }

    /// The desks service's address, from the Pro window's Advanced section.
    func setDeskService(_ url: String) {
        var next = desk
        next.proxyUrl = url.trimmingCharacters(in: .whitespacesAndNewlines)
        setDesk(next)
    }

    /// Each desk's connection, asked one at a time. The service allows two
    /// checks in flight per license, and a burst of five would refuse three
    /// of them as busy.
    func refreshDesks() {
        guard pro.isPro, let client = hostedClient() else { return }
        guard desksTask == nil else { return }
        desksTask = Task {
            for item in ProDesk.all {
                if Task.isCancelled { break }
                let status = await client.status(toolkit: item.id)
                if Task.isCancelled { break }
                self.deskStatus[item.id] = status
            }
            self.desksTask = nil
        }
    }

    /// Opens the provider's sign-in for one desk, then watches for it to
    /// finish (up to two minutes).
    func connectDesk(_ id: String) {
        guard connectingDesk == nil else { return }
        guard let client = hostedClient() else {
            deskStatus[id] = HostedDeskStatus(connected: false, status: "error", error: "Add your license key first.")
            return
        }
        connectingDesk = id
        Task {
            do {
                let url = try await client.connect(toolkit: id)
                NSWorkspace.shared.open(url)
                // Two minutes of watching, at five seconds apart: a check
                // every two seconds would spend the license's whole hourly
                // budget on one sign-in.
                for _ in 0..<24 {
                    try? await Task.sleep(for: .seconds(5))
                    let status = await client.status(toolkit: id)
                    self.deskStatus[id] = status
                    if status.connected { break }
                }
            } catch {
                self.deskStatus[id] = HostedDeskStatus(connected: false, status: "error", error: error.localizedDescription)
            }
            self.connectingDesk = nil
        }
    }

    func refreshLaunchAtLogin() {
        launchAtLogin = SMAppService.mainApp.status == .enabled
    }

    private func startRefreshing() {
        refreshTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(60))
                guard let self else { return }
                self.refresh()
                self.refreshConfig()
            }
        }
    }

    private func registerAtLoginIfInstalled() {
        // Only the installed app registers itself; a build run from dist or
        // ~/Applications would register a path that later disappears.
        guard Bundle.main.bundleURL.path.hasPrefix("/Applications/") else { return }
        guard !UserDefaults.standard.bool(forKey: "InkwellDidRegisterLoginItem") else { return }
        UserDefaults.standard.set(true, forKey: "InkwellDidRegisterLoginItem")
        try? SMAppService.mainApp.register()
        refreshLaunchAtLogin()
    }

    private func run(
        _ arguments: [String],
        completion: (@MainActor (Result<String, Error>) -> Void)? = nil
    ) {
        guard let cli else {
            lastError = "inkwell-daily was not found. Choose its location in Settings."
            completion?(.failure(InkwellCLIError(message: lastError ?? "")))
            return
        }

        cli.run(arguments) { result in
            switch result {
            case .success:
                self.lastError = nil
            case .failure(let error):
                self.lastError = error.localizedDescription
            }
            completion?(result)
        }
    }

    // The paper opens in its own window; the CLI marks the morning read and
    // says which file to show.
    func openPaper(_ date: String? = nil, activate: Bool = true) {
        run(["open", "--no-browser"] + (date.map { [$0] } ?? [])) { result in
            self.refresh()
            if case .success(let output) = result, let file = Self.path(output) {
                self.paper.show(file, activate: activate)
            }
        }
    }

    func openInBrowser() {
        run(["open"]) { _ in self.refresh() }
    }

    /// Turn the anonymous performance data on or off. Turning it on records
    /// the disclosure version through the CLI, so the consent is in one place.
    func setTelemetry(_ on: Bool) {
        run(["telemetry", on ? "on" : "off"] + (on ? ["--accept"] : [])) { _ in
            self.refreshConfig()
        }
    }

    /// An allowlisted event, only while the reader has opted in.
    func recordTelemetry(_ event: String, _ props: [String] = []) {
        guard telemetryEnabled else { return }
        run(["telemetry", "record", event] + props) { _ in }
    }

    /// What the setup probe found, for the first-run window.
    func loadSetup(completion: @escaping (SetupInfo?) -> Void) {
        run(["setup"]) { result in
            guard case .success(let output) = result,
                  let data = output.data(using: .utf8),
                  let info = try? JSONDecoder().decode(SetupInfo.self, from: data) else {
                completion(nil)
                return
            }
            completion(info)
        }
    }

    var isPaperVisible: Bool { paper.isVisible }

    func markOnboarded() {
        onboarded = true
        try? ConfigStore.set("onboarded", true, at: InkwellPaths.configFile())
    }

    /// The paper's Integrations page: the one list of apps, set by Pro.
    func integrationsPage() -> URL? {
        let url = InkwellPaths.dataDirectory().appendingPathComponent("editions/integrations.html")
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    /// Show the Integrations page in the paper window, scrolled to `anchor`'s
    /// card when one is given. False when Pro hasn't set the page yet, so the
    /// caller can fall back to the Pro window.
    @discardableResult
    func openIntegrations(anchor: String? = nil) -> Bool {
        guard var url = integrationsPage() else { return false }
        if let anchor, !anchor.isEmpty,
           var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) {
            parts.fragment = anchor
            if let withFragment = parts.url { url = withFragment }
        }
        paper.show(url)
        return true
    }

    private static func path(_ output: String) -> URL? {
        let line = output.trimmingCharacters(in: .whitespacesAndNewlines)
        return line.hasPrefix("/") && line.hasSuffix(".html") ? URL(fileURLWithPath: line) : nil
    }

    private var latestFile: URL? {
        status.latest.map { InkwellPaths.dataDirectory().appendingPathComponent("editions/\($0.date).html") }
    }

    func buildNow(completion: ((Bool) -> Void)? = nil) {
        guard !isBuilding else { return }
        isBuilding = true
        lastError = nil
        run(["build"]) { result in
            self.isBuilding = false
            // On failure, lastError is already set by run.
            self.refresh()
            var success = false
            if case .success = result {
                success = true
                self.paper.reload(self.latestFile)
            }
            completion?(success)
        }
    }

    func openIndex() {
        run(["index"])
    }

    // Which themes are earned yet, from `inkwell-daily theme --json`.
    func refreshThemeLocks() {
        run(["theme", "--json"]) { result in
            guard case .success(let output) = result, let data = output.data(using: .utf8),
                  let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let themes = json["themes"] as? [[String: Any]] else { return }
            var locks: [String: Int] = [:]
            for t in themes where (t["unlocked"] as? Bool) == false {
                if let id = t["id"] as? String { locks[id] = (t["remaining"] as? NSNumber)?.intValue ?? 0 }
            }
            self.themeLocks = locks
        }
    }

    // Like the font: set it, then reset the newest edition in it and open it.
    func setTheme(_ id: String) {
        guard id != theme, !isBuilding, themeLocks[id] == nil else { return }
        theme = id
        if !hasDraftInFlight { draftTheme = id }
        commitSettings()
    }

    // A new pairing is set, then the newest edition is reset in it and opened,
    // so the change shows at once instead of tomorrow morning.
    func setFont(_ id: String) {
        guard id != font, !isBuilding else { return }
        font = id
        if !hasDraftInFlight { draftFont = id }
        commitSettings()
    }

    // MARK: Previewing in the Paper window

    func previewTheme(_ id: String) {
        guard themeLocks[id] == nil else { return }
        draftTheme = id
        hasDraftInFlight = hasDraft
        showDraft()
    }

    func previewFont(_ id: String) {
        draftFont = id
        hasDraftInFlight = hasDraft
        showDraft()
    }

    func previewLook(_ id: String) {
        draftLook = id
        hasDraftInFlight = hasDraft
        showDraft()
    }

    // Settings sets the look at once, like the theme and font.
    // Settings: grain and creases are saved and applied like the look.
    func setGrain(_ on: Bool) {
        guard on != grain, !isBuilding else { return }
        grain = on
        commitSettings()
    }

    func setCreases(_ on: Bool) {
        guard on != creases, !isBuilding else { return }
        creases = on
        commitSettings()
    }

    func setLook(_ id: String) {
        guard id != look, !isBuilding else { return }
        look = id
        if !hasDraftInFlight { draftLook = id }
        commitSettings()
    }

    func revertDraft() {
        draftTheme = theme
        draftFont = font
        draftLook = look
        hasDraftInFlight = false
        showDraft()
    }

    // Saves the previewed theme and font, then restyles the file to match.
    func applyDraft() {
        guard hasDraft, !isApplying else { return }
        theme = draftTheme
        font = draftFont
        look = draftLook
        // Any preview still on its way is for what is being applied now.
        cancelPreview()
        commitSettings()
    }

    // Writes whatever differs from the config file, then restyles the newest
    // edition. Picks made meanwhile wait for one more pass, never dropped.
    private func commitSettings() {
        guard !isCommitting else { commitPending = true; return }
        isCommitting = true
        commitPending = false
        isApplying = true
        let saved = ConfigStore.read(InkwellPaths.configFile())
        var steps: [[String]] = []
        if (saved["theme"] as? String ?? "") != theme { steps.append(["theme", theme]) }
        if (saved["font"] as? String ?? "") != font { steps.append(["font", font]) }
        if (saved["style"] as? String ?? "table") != look { steps.append(["style", look]) }
        let texture = saved["texture"] as? [String: Any] ?? [:]
        if (texture["grain"] as? Bool == true) != grain { steps.append(["texture", "grain", grain ? "on" : "off"]) }
        if (texture["creases"] as? Bool == true) != creases { steps.append(["texture", "creases", creases ? "on" : "off"]) }
        save(steps)
    }

    private func save(_ steps: [[String]]) {
        guard let step = steps.first else {
            restyleLatest { self.finishCommit(ok: true) }
            return
        }
        run(step) { result in
            guard case .success = result else {
                // lastError says why; a preview stays so nothing is lost.
                self.finishCommit(ok: false)
                return
            }
            self.save(Array(steps.dropFirst()))
        }
    }

    private func finishCommit(ok: Bool) {
        if commitPending && ok {
            isCommitting = false
            commitSettings()
            return
        }
        isCommitting = false
        commitPending = false
        isApplying = false
        refreshConfig()
        // A preview picked while applying is still a preview; otherwise the
        // draft now matches what was saved.
        hasDraftInFlight = hasDraft
    }

    // A preview nobody applied doesn't outlive the window.
    func paperClosed() {
        cancelPreview()
        draftTheme = theme
        draftFont = font
        draftLook = look
        hasDraftInFlight = false
    }

    private func cancelPreview() {
        previewToken += 1
        previewPending = false
    }

    private func showDraft() {
        previewToken += 1
        guard !isPreviewing else { previewPending = true; return }
        isPreviewing = true
        let token = previewToken
        run(["restyle", "--preview", "--theme", draftTheme, "--font", draftFont, "--look", draftLook]) { result in
            self.isPreviewing = false
            if self.previewPending {
                // Something newer was picked while this ran: show that instead.
                self.previewPending = false
                self.showDraft()
                return
            }
            guard token == self.previewToken, case .success(let output) = result,
                  let style = Self.style(output) else { return }
            self.paper.apply(style: style)
        }
    }

    private static func style(_ output: String) -> [String: Any]? {
        guard let data = output.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        return json["style"] as? [String: Any]
    }

    // A theme or font only changes colours and type, so the newest edition is
    // restyled in place (a fraction of a second) rather than set again.
    // The caller (commitSettings) owns isApplying, so a second pass for a
    // newer pick doesn't flicker the spinner off and on.
    private func restyleLatest(_ done: @escaping () -> Void) {
        run(["restyle"]) { result in
            defer { done() }
            switch result {
            case .success(let output):
                // An open paper takes the new style without reloading.
                if self.paper.isVisible, Self.style(output) != nil {
                    // The file now carries today's whole stylesheet; a reload
                    // of a local page is instant and picks up any new look.
                    self.paper.reload(nil)
                } else {
                    self.openPaper(self.status.latest?.date)
                }
            case .failure: self.resetLatest() // an edition from before restyle: set it again
            }
        }
    }

    func resetLatest() {
        guard !isBuilding else { return }
        isBuilding = true
        var args = ["build"]
        if let date = status.latest?.date { args += ["--date", date] }
        run(args) { result in
            self.isBuilding = false
            self.refresh()
            guard case .success = result else { return }
            if self.paper.isVisible { self.paper.reload(self.latestFile) } else { self.openPaper(self.status.latest?.date) }
        }
    }

    func setHour(_ value: Int) {
        guard value != hour else { return }
        hour = value
        run(["install", "--hour", String(value)]) { _ in
            self.refreshConfig()
        }
    }

    func setNotify(_ value: Bool) {
        notify = value
        do {
            try ConfigStore.set("notify", value, at: InkwellPaths.configFile())
        } catch {
            lastError = error.localizedDescription
            refreshConfig()
        }
    }

    func setLaunchAtLogin(_ value: Bool) {
        do {
            if value {
                try SMAppService.mainApp.register()
            } else {
                try SMAppService.mainApp.unregister()
            }
            loginItemError = nil
        } catch {
            loginItemError = error.localizedDescription
        }
        refreshLaunchAtLogin()
    }

    func chooseCLI() {
        let panel = NSOpenPanel()
        panel.message = "Choose the inkwell-daily command"
        panel.prompt = "Choose"
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false

        guard panel.runModal() == .OK, let url = panel.url,
              FileManager.default.isExecutableFile(atPath: url.path) else { return }

        UserDefaults.standard.set(url.path, forKey: "InkwellCLIPath")
        cliURL = url
        cli = InkwellCLI(url: url)
        lastError = nil
    }

    // Make headlines: the headshots, and any image generator the reader picks.
    func setHeadlines(_ value: Headlines) {
        headlines = value
        do {
            try ConfigStore.set("headlines", value.json, at: InkwellPaths.configFile())
        } catch {
            lastError = error.localizedDescription
            refreshConfig()
        }
    }

    @ObservationIgnored private lazy var sharer = ShareWindow()

    // The card is written beside the edition when it's set; the PNG is kept
    // in share/ so it can be found again.
    func share(_ request: ShareRequest) {
        let data = InkwellPaths.dataDirectory()
        sharer.share(card: data.appendingPathComponent("editions/\(request.date)-share.html"),
                     png: data.appendingPathComponent("share/inkwell-\(request.date).png"))
    }

    func shareLatest() {
        guard let date = status.latest?.date, let url = URL(string: "inkwell-daily://share?date=\(date)"),
              let request = ShareRequest(url: url) else { return }
        share(request)
    }

    func ratePortrait(_ rating: PortraitRating) {
        run(rating.arguments)
    }

    // One run of the generator on a headshot, opened in Preview.
    func testGenerator() {
        generatorTest = .running
        run(["portrait", "test"]) { result in
            switch result {
            case .success(let output):
                guard let data = output.data(using: .utf8),
                      let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                      let path = json["path"] as? String else {
                    self.generatorTest = .failed("This inkwell-daily is too old for Test Generator. Choose a newer one under Command.")
                    return
                }
                self.generatorTest = .passed(json["photo"] as? String ?? "")
                NSWorkspace.shared.open(URL(fileURLWithPath: path))
            case .failure:
                // The CLI says why on stderr, which the runner hands back.
                self.generatorTest = .failed(self.lastError ?? "The generator didn't make a picture.")
                self.lastError = nil
            }
        }
    }

    // A new service starts without consent: it's a new place for your photos.
    func setService(_ id: String) {
        guard id != headlines.service else { return }
        var next = headlines
        next.service = id
        next.model = ""
        next.consent = false
        generatorTest = .idle
        hasServiceKey = Keychain.has(id)
        setHeadlines(next)
    }

    func saveServiceKey(_ key: String) {
        do {
            try Keychain.set(headlines.service, key: key)
            hasServiceKey = Keychain.has(headlines.service)
            generatorTest = .idle
            lastError = nil
        } catch {
            lastError = error.localizedDescription
        }
    }

    func removeServiceKey() {
        Keychain.remove(headlines.service)
        hasServiceKey = false
    }

    func chooseGenerator() {
        let panel = NSOpenPanel()
        panel.message = "Choose an image generator: any command that takes a photo and an output path"
        panel.prompt = "Choose"
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false

        guard panel.runModal() == .OK, let url = panel.url else { return }
        guard FileManager.default.isExecutableFile(atPath: url.path) else {
            lastError = "\(url.lastPathComponent) isn't executable. Run chmod +x on it first."
            return
        }
        var next = headlines
        next.service = "command"
        next.generator = url.path
        next.consent = false
        generatorTest = .idle
        setHeadlines(next)
    }

    func addHeadshots() {
        let panel = NSOpenPanel()
        panel.message = "Add headshots. Start a file's name with triumphant, steady, quiet or rough to match a day's mood."
        panel.prompt = "Add"
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = true
        panel.allowedContentTypes = [.jpeg, .png, .webP]

        guard panel.runModal() == .OK else { return }
        let folder = InkwellPaths.portraitsDirectory()
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
            for url in panel.urls {
                let target = folder.appendingPathComponent(url.lastPathComponent)
                if FileManager.default.fileExists(atPath: target.path) { try FileManager.default.removeItem(at: target) }
                try FileManager.default.copyItem(at: url, to: target)
                try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: target.path)
            }
            lastError = nil
        } catch {
            lastError = error.localizedDescription
        }
        headshotCount = InkwellPaths.headshotCount()
    }

    func revealHeadshots() {
        let folder = InkwellPaths.portraitsDirectory()
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        NSWorkspace.shared.activateFileViewerSelecting([folder])
    }

    func openConfig() {
        NSWorkspace.shared.open(InkwellPaths.configFile())
    }

    func revealData() {
        NSWorkspace.shared.activateFileViewerSelecting([InkwellPaths.dataDirectory()])
    }
}

/// config.json's "headlines": whether the paper makes them, and which
/// generator draws the portrait. Consent resets whenever the generator changes.
struct Headlines: Equatable {
    var enabled = true
    var service = ""
    var model = ""
    var generator = ""
    var consent = false

    init() {}

    init(_ json: [String: Any]) {
        enabled = json["enabled"] as? Bool ?? true
        generator = json["generator"] as? String ?? ""
        service = json["service"] as? String ?? (generator.isEmpty ? "" : "command")
        model = json["model"] as? String ?? ""
        consent = json["consent"] as? Bool ?? false
    }

    var json: [String: Any] {
        var out: [String: Any] = ["enabled": enabled, "consent": consent]
        if !service.isEmpty { out["service"] = service }
        if !model.isEmpty { out["model"] = model }
        if !generator.isEmpty { out["generator"] = generator }
        return out
    }
}

/// The image services Make headlines can draw with; lib/imagegen.js has the calls.
struct ImageService: Identifiable, Hashable {
    let id: String
    let name: String
    let modelHint: String
    let keyHint: String

    static let all: [ImageService] = [
        .init(id: "", name: "None · plain halftone", modelHint: "", keyHint: ""),
        .init(id: "openai", name: "OpenAI (GPT Image)", modelHint: "gpt-image-2", keyHint: "sk-…"),
        .init(id: "recraft", name: "Recraft", modelHint: "Recraft's default", keyHint: "Recraft API token"),
        .init(id: "higgsfield", name: "Higgsfield", modelHint: "higgsfield/ads-studio/v1.0", keyHint: "KEY_ID:KEY_SECRET"),
        .init(id: "command", name: "Your own command", modelHint: "", keyHint: ""),
    ]

    static func find(_ id: String) -> ImageService { all.first { $0.id == id } ?? all[0] }
}

enum GeneratorTest: Equatable {
    case idle, running
    case passed(String)
    case failed(String)
}
