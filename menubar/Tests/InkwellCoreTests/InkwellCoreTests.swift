import Foundation
import Testing

@testable import InkwellCore

private func temporaryDirectory() throws -> URL {
    let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
    try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
    return url
}

@Test("An edition index decodes the fields the menu needs")
func editionIndexDecodes() throws {
    let json = """
    {
      "version": 1,
      "editions": [
        {"date":"2026-11-07","title":"Randy's Inkwell Sunday","headline":"1 commit landed in mussel",
         "deck":"A long session.","kicker":"Agent desk","minutes":3,"weekend":true,"late":true,
         "builtAt":1794080250306,"path":"/tmp/2026-11-07.html"},
        {"date":"2026-11-06","title":"Randy's Inkwell","headline":"A quiet Friday","minutes":2,
         "weekend":false,"late":false,"builtAt":1794080509911,"path":"/tmp/2026-11-06.html"}
      ]
    }
    """
    let index = try JSONDecoder().decode(EditionIndex.self, from: Data(json.utf8))
    #expect(index.version == 1)
    #expect(index.editions.count == 2)
    #expect(index.editions[0].date == "2026-11-07")
    #expect(index.editions[0].headline == "1 commit landed in mussel")
    #expect(index.editions[1].deck == nil)
}

@Test("The newest edition wins and the read file decides unread")
func statusLoadsLatestAndUnread() throws {
    let directory = try temporaryDirectory()
    defer { try? FileManager.default.removeItem(at: directory) }

    let json = """
    {"version":1,"editions":[
      {"date":"2026-11-05","title":"Old","headline":"Old news"},
      {"date":"2026-11-07","title":"New","headline":"New news"}
    ]}
    """
    try Data(json.utf8).write(to: directory.appendingPathComponent("editions.json"))

    try "2026-11-06".write(to: directory.appendingPathComponent("read"), atomically: true, encoding: .utf8)
    let unread = InkwellStatus.load(dataDirectory: directory)
    #expect(unread.latest?.date == "2026-11-07")
    #expect(unread.unread)
    #expect(unread.editionCount == 2)

    try "2026-11-07".write(to: directory.appendingPathComponent("read"), atomically: true, encoding: .utf8)
    let read = InkwellStatus.load(dataDirectory: directory)
    #expect(!read.unread)
}

@Test("An empty data folder has no edition and is not unread")
func statusEmpty() throws {
    let directory = try temporaryDirectory()
    defer { try? FileManager.default.removeItem(at: directory) }
    let status = InkwellStatus.load(dataDirectory: directory)
    #expect(status.latest == nil)
    #expect(!status.unread)
    #expect(status.editionCount == 0)
}

@Test("Edition dates read like a newspaper dateline")
func editionDateDisplay() {
    #expect(EditionDate.display("2026-11-07") == "Saturday, 7 November")
    #expect(EditionDate.display("not-a-date") == "not-a-date")
}

@Test("The command is found without a login shell PATH")
func locatesCLI() throws {
    let home = try temporaryDirectory()
    defer { try? FileManager.default.removeItem(at: home) }

    let bin = home.appendingPathComponent(".local/bin", isDirectory: true)
    try FileManager.default.createDirectory(at: bin, withIntermediateDirectories: true)
    let command = bin.appendingPathComponent("inkwell-daily")
    try "#!/bin/sh\n".write(to: command, atomically: true, encoding: .utf8)
    try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: command.path)

    let found = InkwellPaths.locateCLI(home: home, environment: [:], fixedPaths: [])
    #expect(found?.resolvingSymlinksInPath().path == command.resolvingSymlinksInPath().path)
}

@Test("An explicit INKWELL_CLI wins")
func explicitCommandWins() throws {
    let home = try temporaryDirectory()
    defer { try? FileManager.default.removeItem(at: home) }

    let command = home.appendingPathComponent("custom-inkwell")
    try "#!/bin/sh\n".write(to: command, atomically: true, encoding: .utf8)
    try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: command.path)

    let found = InkwellPaths.locateCLI(home: home, environment: ["INKWELL_CLI": command.path])
    #expect(found?.resolvingSymlinksInPath().path == command.resolvingSymlinksInPath().path)
}

@Test("A portrait link carries only an exact verdict and date")
func portraitRatingLinks() {
    let good = PortraitRating(url: URL(string: "inkwell-daily://portrait?verdict=good&date=2026-11-06")!)
    #expect(good?.arguments == ["portrait", "good", "2026-11-06"])
    #expect(PortraitRating(url: URL(string: "inkwell-daily://portrait?verdict=bad&date=2026-11-06")!)?.verdict == "bad")
    #expect(PortraitRating(url: URL(string: "inkwell-daily://portrait?verdict=test&date=2026-11-06")!) == nil)
    #expect(PortraitRating(url: URL(string: "inkwell-daily://portrait?verdict=good&date=--help")!) == nil)
    #expect(PortraitRating(url: URL(string: "inkwell-daily://other?verdict=good&date=2026-11-06")!) == nil)
    #expect(PortraitRating(url: URL(string: "https://portrait?verdict=good&date=2026-11-06")!) == nil)
}

@Test("A share link carries only a real date")
func shareLinks() {
    #expect(ShareRequest(url: URL(string: "inkwell-daily://share?date=2026-11-06")!)?.date == "2026-11-06")
    #expect(ShareRequest(url: URL(string: "inkwell-daily://share?date=../../etc")!) == nil)
    #expect(ShareRequest(url: URL(string: "inkwell-daily://portrait?date=2026-11-06")!) == nil)
    #expect(PortraitRating(url: URL(string: "inkwell-daily://share?date=2026-11-06")!) == nil)
}

@Test("A desk link carries only a known desk and action")
func deskLinks() {
    let manage = DeskRequest(url: URL(string: "inkwell-daily://desk?desk=gmail")!)
    #expect(manage?.desk == "gmail")
    #expect(manage?.slug == "gmail")
    #expect(manage?.action == "manage")
    #expect(manage?.name == "Gmail · The Mail Bag")
    #expect(manage?.instruction.contains("Integrations page") == true)

    let reconnect = DeskRequest(url: URL(string: "inkwell-daily://desk?desk=slack&action=reconnect")!)
    #expect(reconnect?.desk == "slack")
    #expect(reconnect?.action == "reconnect")
    #expect(reconnect?.name == "Slack · The City Desk")

    // The paper's card is named for Composio's toolkit, not our slot.
    #expect(DeskRequest(url: URL(string: "inkwell-daily://desk?desk=calendar")!)?.slug == "googlecalendar")
    #expect(DeskRequest(url: URL(string: "inkwell-daily://desk?desk=project")!)?.slug == "basecamp")

    #expect(DeskRequest(url: URL(string: "inkwell-daily://desk?desk=mail&action=manage")!)?.desk == "gmail", "the slot id maps to the product")
    #expect(DeskRequest(url: URL(string: "inkwell-daily://desk?desk=../../etc")!) == nil)
    #expect(DeskRequest(url: URL(string: "inkwell-daily://desk?desk=gmail&action=drop")!) == nil)
    #expect(DeskRequest(url: URL(string: "https://desk?desk=gmail")!) == nil)
}

private final class RequestBox: @unchecked Sendable {
    var request: URLRequest?
}

@Test("The hosted desk reads its status and returns a Connect Link")
func hostedDeskClient() async throws {
    let base = URL(string: "http://127.0.0.1:8787")!
    let box = RequestBox()
    let client = HostedDeskClient(base: base, license: "dev") { request in
        box.request = request
        if request.url?.path == "/status" {
            return (Data(#"{"ok":true,"connected":true,"status":"ACTIVE"}"#.utf8), 200)
        }
        return (Data(#"{"ok":true,"url":"https://connect.composio.dev/link/ln_1"}"#.utf8), 200)
    }

    let status = await client.status()
    #expect(status.connected)
    #expect(status.label == "Connected")

    let url = try await client.connect()
    #expect(url.absoluteString == "https://connect.composio.dev/link/ln_1")
    #expect(box.request?.value(forHTTPHeaderField: "authorization") == "Bearer dev")
    #expect(box.request?.httpMethod == "POST")
    #expect(box.request?.url?.path == "/connect")
}

@Test("The hosted desk reports a missing connection and a failed proxy")
func hostedDeskMissing() async {
    let base = URL(string: "http://127.0.0.1:8787")!
    let missing = HostedDeskClient(base: base, license: "dev") { _ in
        (Data(#"{"ok":true,"connected":false,"status":"missing"}"#.utf8), 200)
    }
    #expect(await missing.status().label == "Not connected")

    let failed = HostedDeskClient(base: base, license: "dev") { _ in (Data(), 500) }
    let result = await failed.status()
    #expect(result.label == "Couldn't check")
    #expect(result.connected == false)
    #expect(result.canRetry)

    let busy = HostedDeskClient(base: base, license: "dev") { _ in (Data(#"{"ok":false,"error":"busy"}"#.utf8), 429) }
    let refused = await busy.status()
    #expect(refused.status == "busy")
    #expect(refused.label == "Service busy")
    #expect(refused.error?.contains("busy") == true)
    #expect(refused.canRetry)

    let limited = HostedDeskClient(base: base, license: "dev") { _ in (Data(#"{"ok":false,"error":"rate limited"}"#.utf8), 429) }
    let throttled = await limited.status()
    #expect(throttled.label == "Service busy")
    #expect(throttled.error?.contains("too many checks") == true)
    #expect(throttled.canRetry)

    let off = HostedDeskClient(base: base, license: "dev") { _ in throw URLError(.cannotConnectToHost) }
    let unreachable = await off.status()
    #expect(unreachable.status == "unreachable")
    #expect(unreachable.label == "Can't reach the service")
    #expect(unreachable.canRetry)

    // The service's own desk error keeps its message, and asks for a reconnect.
    let reported = HostedDeskClient(base: base, license: "dev") { _ in
        (Data(#"{"ok":true,"connected":false,"status":"error","error":"Composio refused the token."}"#.utf8), 200)
    }
    let deskError = await reported.status()
    #expect(deskError.label == "Couldn't check")
    #expect(deskError.error == "Composio refused the token.")
    #expect(!deskError.canRetry)
}

@Test("The hosted desk tells an ended subscription, a refused key and an unavailable check apart")
func hostedDeskLicenseRefusals() async {
    let base = URL(string: "http://127.0.0.1:8787")!

    let expired = HostedDeskClient(base: base, license: "k") { _ in (Data(#"{"ok":false,"error":"expired"}"#.utf8), 401) }
    let ended = await expired.status()
    #expect(ended.status == "expired")
    #expect(ended.label == "Subscription ended")
    #expect(ended.error?.contains("Renew") == true)

    let refused = HostedDeskClient(base: base, license: "k") { _ in (Data(#"{"ok":false,"error":"license"}"#.utf8), 401) }
    #expect(await refused.status().label == "Key not accepted")

    let garbled = HostedDeskClient(base: base, license: "k") { _ in (Data("nope".utf8), 401) }
    #expect(await garbled.status().status == "license")

    let down = HostedDeskClient(base: base, license: "k") { _ in (Data(), 503) }
    let checking = await down.status()
    #expect(checking.label == "License check unavailable")

    do {
        _ = try await expired.connect()
        Issue.record("connect should refuse an ended subscription")
    } catch {
        #expect(error.localizedDescription.contains("subscription has ended"))
    }
}

@Test("The desks service's answer puts the app in Pro mode, or says why not")
func proStatusFromService() async {
    let base = URL(string: "http://127.0.0.1:8787")!
    let box = RequestBox()
    let life = HostedDeskClient(base: base, license: "k") { request in
        box.request = request
        return (Data(#"{"ok":true,"plan":"lifetime","major":1}"#.utf8), 200)
    }
    let status = await life.license()
    #expect(status == .active(plan: "lifetime", major: 1))
    let withEmail = HostedDeskClient(base: base, license: "k") { _ in (Data(#"{"ok":true,"plan":"subscription","major":null,"email":"owner@example.com"}"#.utf8), 200) }
    let details = await withEmail.licenseDetails()
    #expect(details.email == "owner@example.com")
    #expect(await ended_email_free(base) == "")
    #expect(status.isPro)
    #expect(status.menuTitle == "Inkwell Pro · Lifetime · version 1")
    #expect(box.request?.url?.path == "/license")
    #expect(box.request?.value(forHTTPHeaderField: "authorization") == "Bearer k")

    let sub = HostedDeskClient(base: base, license: "k") { _ in (Data(#"{"ok":true,"plan":"subscription","major":null}"#.utf8), 200) }
    #expect(await sub.license() == .active(plan: "subscription", major: nil))

    let comp = HostedDeskClient(base: base, license: "k") { _ in (Data(#"{"ok":true,"plan":"comp","major":null}"#.utf8), 200) }
    let unlocked = await comp.license()
    #expect(unlocked == .active(plan: "comp", major: nil))
    #expect(unlocked.planLabel == "Complimentary", "the Pro window keeps the plain plan word")
    #expect(unlocked.planMenuLabel == "Unlocked", "settings and the menu bar say unlocked")
    #expect(unlocked.menuTitle == "Inkwell Pro · Unlocked")

    let ended = HostedDeskClient(base: base, license: "k") { _ in (Data(#"{"ok":false,"error":"expired"}"#.utf8), 401) }
    let expired = await ended.license()
    #expect(expired == .expired)
    #expect(!expired.isPro)
    #expect(expired.menuTitle.contains("Renew"))

    let wrong = HostedDeskClient(base: base, license: "k") { _ in (Data(#"{"ok":false,"error":"license"}"#.utf8), 401) }
    #expect(await wrong.license() == .refused)

    let busy = HostedDeskClient(base: base, license: "k") { _ in (Data(), 503) }
    if case .unverified = await busy.license() {} else { Issue.record("a 503 is unverified, not refused") }

    let dead = HostedDeskClient(base: base, license: "k") { _ in throw URLError(.cannotConnectToHost) }
    let offline = await dead.license()
    #expect(!offline.isPro)
    #expect(offline.planLabel == "Key saved, not verified")

    #expect(ProStatus.free.menuTitle == "Get Inkwell Pro…")
}

@Test("Each Pro desk asks the service about its own toolkit")
func deskStatusPerToolkit() async {
    let base = URL(string: "http://127.0.0.1:8787")!
    let box = RequestBox()
    let client = HostedDeskClient(base: base, license: "k") { request in
        box.request = request
        return (Data(#"{"ok":true,"connected":false,"status":"INITIATED"}"#.utf8), 200)
    }
    let status = await client.status(toolkit: "calendar")
    #expect(box.request?.url?.path == "/status")
    #expect(box.request?.url?.query == "toolkit=calendar")
    #expect(status.label(for: "Google Calendar") == "Waiting for Google Calendar…")
    #expect(ProDesk.all.map(\.id) == ["gmail", "slack", "notion", "calendar", "basecamp"])
}

@Test("A checkout carries a fresh one-time claim, and the bought key is collected once")
func checkoutAndClaim() async throws {
    let one = try #require(CheckoutClient.makeClaim())
    let two = try #require(CheckoutClient.makeClaim())
    #expect(one.count == 43)
    #expect(one != two)
    #expect(one.range(of: "^[A-Za-z0-9_-]+$", options: .regularExpression) != nil)

    let plan = CheckoutPlan(id: "yearly", url: URL(string: "https://inkwell.lemonsqueezy.com/checkout/buy/abc")!)
    let url = try #require(CheckoutClient.checkoutURL(plan, claim: one, email: "reader@example.com"))
    let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
    #expect(items.first { $0.name == "checkout[custom][claim]" }?.value == one)
    #expect(items.first { $0.name == "checkout[email]" }?.value == "reader@example.com")
    #expect(url.host == "inkwell.lemonsqueezy.com")

    let base = URL(string: "http://127.0.0.1:8787")!
    let box = RequestBox()
    let ready = CheckoutClient(base: base) { request in
        box.request = request
        return (Data(#"{"ok":true,"key":"bought-key"}"#.utf8), 200)
    }
    #expect(await ready.claim(one) == .key("bought-key"))
    #expect(box.request?.url?.path == "/claim")
    #expect(box.request?.value(forHTTPHeaderField: "x-inkwell-claim") == one)
    #expect(box.request?.url?.query == nil, "the claim never goes in the URL")
    #expect(box.request?.value(forHTTPHeaderField: "authorization") == nil, "no license is sent")

    let waiting = CheckoutClient(base: base) { _ in (Data(#"{"ok":false,"pending":true}"#.utf8), 404) }
    #expect(await waiting.claim(one) == .pending)

    let broken = CheckoutClient(base: base) { _ in (Data(), 500) }
    if case .failed = await broken.claim(one) {} else { Issue.record("a 500 is a failure, not a key") }
}

@Test("Only https checkout links from the service become Buy buttons")
func checkoutPlans() async throws {
    let base = URL(string: "http://127.0.0.1:8787")!
    let client = CheckoutClient(base: base) { _ in
        (Data(#"{"ok":true,"delivery":true,"plans":[{"id":"monthly","url":"https://s.lemonsqueezy.com/checkout/buy/a"},{"id":"yearly","url":"http://s.lemonsqueezy.com/checkout/buy/b"},{"id":"other","url":"https://x"},{"id":"lifetime","url":"https://s.lemonsqueezy.com/checkout/buy/c"}]}"#.utf8), 200)
    }
    let offer = try await client.plans()
    #expect(offer.plans.map(\.id) == ["monthly", "lifetime"])
    #expect(offer.plans.map(\.title) == ["Monthly", "Lifetime"])
    #expect(offer.delivery)

    let noHook = CheckoutClient(base: base) { _ in (Data(#"{"ok":true,"plans":[]}"#.utf8), 200) }
    #expect(try await noHook.plans().delivery == false, "no delivery unless the service says so")

    let plain = try #require(CheckoutClient.checkoutURL(CheckoutPlan(id: "monthly", url: URL(string: "https://s.lemonsqueezy.com/checkout/buy/a")!), claim: ""))
    #expect(plain.query == nil, "no claim and no email: the link is left as it is")
}

@Test("A pending checkout claim is kept beside the license, and cleared")
func pendingClaimStore() throws {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("inkwell-claim-\(UUID().uuidString)")
    defer { try? FileManager.default.removeItem(at: dir) }
    let file = dir.appendingPathComponent("pro.json")
    try ProStore.setLicense("k", at: file)
    let when = Date(timeIntervalSince1970: 1_800_000_000)
    try ProStore.setPendingClaim("c".padding(toLength: 43, withPad: "c", startingAt: 0), at: when, file: file)
    let pending = try #require(ProStore.pendingClaim(file))
    #expect(pending.claim.count == 43)
    #expect(pending.at == when)
    #expect(ProStore.license(file) == "k", "the license is kept")
    let mode = (try FileManager.default.attributesOfItem(atPath: file.path)[.posixPermissions] as? NSNumber)?.intValue
    #expect(mode == 0o600)
    try ProStore.setPendingClaim(nil, file: file)
    #expect(ProStore.pendingClaim(file) == nil)
    #expect(ProStore.license(file) == "k")
    try ProStore.setEmail("owner@example.com", at: file)
    #expect(ProStore.email(file) == "owner@example.com")
    #expect(ProStore.license(file) == "k")
}

private func ended_email_free(_ base: URL) async -> String {
    await HostedDeskClient(base: base, license: "k") { _ in (Data(#"{"ok":false,"error":"expired"}"#.utf8), 401) }.licenseDetails().email
}

@Test("The app says which version it is, and an older lifetime key reads as an upgrade")
func versionGate() async throws {
    let base = URL(string: "http://127.0.0.1:8787")!
    let box = RequestBox()
    let old = HostedDeskClient(base: base, license: "k", version: "2.0.1") { request in
        box.request = request
        return (Data(#"{"ok":true,"plan":"lifetime","major":1,"email":"","allowed":false,"needed":2,"discount":"PRO2HALF"}"#.utf8), 200)
    }
    let status = await old.license()
    #expect(box.request?.value(forHTTPHeaderField: "x-inkwell-version") == "2.0.1")
    #expect(status == .upgrade(licensed: 1, needed: 2, discount: "PRO2HALF"))
    #expect(!status.isPro)
    #expect(status.menuTitle == "Inkwell Pro · Upgrade to keep your integrations…")
    #expect(status.detail?.contains("covers Inkwell 1, and this is Inkwell 2") == true)

    let unversioned = HostedDeskClient(base: base, license: "k") { request in
        box.request = request
        return (Data(#"{"ok":true,"plan":"lifetime","major":1}"#.utf8), 200)
    }
    #expect(await unversioned.license() == .active(plan: "lifetime", major: 1), "no allowed field: an older service, still Pro")
    #expect(box.request?.value(forHTTPHeaderField: "x-inkwell-version") == nil)

    let desk = HostedDeskClient(base: base, license: "k", version: "2.0.0") { _ in (Data(#"{"ok":false,"error":"upgrade","licensed":1,"needed":2}"#.utf8), 403) }
    let row = await desk.status()
    #expect(row.status == "upgrade")
    #expect(row.error?.contains("Upgrade") == true)

    let plan = CheckoutPlan(id: "lifetime", url: URL(string: "https://s.lemonsqueezy.com/checkout/buy/c")!)
    let url = try #require(CheckoutClient.checkoutURL(plan, claim: "", email: "o@example.com", discount: "PRO2HALF"))
    let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
    #expect(items.first { $0.name == "checkout[discount_code]" }?.value == "PRO2HALF")
}
