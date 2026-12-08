import AppKit
import Foundation
import Security
import UserNotifications

/// Local notifications for the paper. The app owns the banner, so it carries
/// the Inkwell name and opens the paper when clicked. The CLI-only path keeps
/// its osascript fallback; this is the path used whenever the app is installed.
final class PaperNotifier: NSObject, UNUserNotificationCenterDelegate, @unchecked Sendable {
    static let shared = PaperNotifier()

    /// Called on the main thread when the reader clicks a paper notification.
    var onOpenPaper: (() -> Void)?

    private override init() {
        super.init()
        UNUserNotificationCenter.current().delegate = self
    }

    func requestAuthorization() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    func isDenied() async -> Bool {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        return settings.authorizationStatus == .denied
    }

    /// A local, ad-hoc build cannot deliver a native notification on current
    /// macOS: authorization is granted and `add` succeeds, but nothing is
    /// presented. Signed release builds use the native path; this fallback
    /// keeps the feature working on a development build.
    private var isAdHocSigned: Bool {
        var code: SecCode?
        guard SecCodeCopySelf([], &code) == errSecSuccess, let code else { return true }
        var staticCode: SecStaticCode?
        guard SecCodeCopyStaticCode(code, [], &staticCode) == errSecSuccess, let staticCode else { return true }
        var info: CFDictionary?
        guard SecCodeCopySigningInformation(staticCode, SecCSFlags(rawValue: kSecCSSigningInformation), &info) == errSecSuccess,
              let dict = info as? [String: Any],
              let flags = dict[kSecCodeInfoFlags as String] as? NSNumber else { return true }
        return (flags.uint32Value & 0x2) != 0
    }

    func postPaperReady(headline: String, minutes: Int?, test: Bool = false) {
        if isAdHocSigned {
            osascriptDeliver(headline: headline, minutes: minutes, test: test)
            return
        }
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in

            switch settings.authorizationStatus {
            case .notDetermined:
                center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
                    if granted { self.deliver(headline: headline, minutes: minutes, test: test) }
                }
            case .authorized, .provisional, .ephemeral:
                self.deliver(headline: headline, minutes: minutes, test: test)
            default:
                break
            }
        }
    }

    private func osascriptDeliver(headline: String, minutes: Int?, test: Bool) {
        let title = test ? "Inkwell notifications are on" : "Your paper is here"
        let body: String
        if test {
            body = "This is how a new edition will announce itself."
        } else {
            var parts = [headline]
            if let minutes, minutes > 0 { parts.append("\(minutes)-minute read") }
            body = parts.joined(separator: " · ")
        }
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
        process.arguments = ["-e", "display notification (system attribute \"QD_BODY\") with title (system attribute \"QD_TITLE\")"]
        var env = ProcessInfo.processInfo.environment
        env["QD_TITLE"] = title
        env["QD_BODY"] = body
        process.environment = env
        try? process.run()
    }

    private func deliver(headline: String, minutes: Int?, test: Bool) {
        let content = UNMutableNotificationContent()
        content.title = test ? "Inkwell notifications are on" : "Your paper is here"
        if test {
            content.body = "This is how a new edition will announce itself."
        } else {
            var parts = [headline]
            if let minutes, minutes > 0 { parts.append("\(minutes)-minute read") }
            content.body = parts.joined(separator: " · ")
        }
        content.sound = .default
        content.userInfo = ["paper": true]
        let request = UNNotificationRequest(
            identifier: "inkwell.paper.\(UUID().uuidString)",
            content: content,
            trigger: nil
        )
        UNUserNotificationCenter.current().add(request)
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .sound])
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        DispatchQueue.main.async { [weak self] in self?.onOpenPaper?() }
        completionHandler()
    }
}
