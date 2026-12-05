import AppKit
import CoreText
import InkwellCore
import SwiftUI

// The menu bar panel: a clipping of the front page under the inkwell icon.
// A fixed Inkwell look whatever the paper's theme: newsprint, ink, a
// blackletter nameplate reversed out of an ink band, the lead story, an index
// with dot leaders, and Pro as a boxed classified.
//
// Motion is one moment: the panel fades and drops 4 pt into place in 160 ms
// (ease-out), the lead sets in 120 ms later, and nothing moves after that.
// Closing is a 100 ms fade (ease-in). Reduce Motion keeps the fades and drops
// the offset and the stagger.

// MARK: - The look

/// The panel's fixed palette (newsprint, from the paper's Sunday Paper).
enum Paper {
    static let ground = Color(red: 0xF4 / 255, green: 0xF0 / 255, blue: 0xE6 / 255)     // #f4f0e6
    static let pressed = Color(red: 0xE8 / 255, green: 0xE2 / 255, blue: 0xD3 / 255)    // #e8e2d3
    static let ink = Color(red: 0x15 / 255, green: 0x15 / 255, blue: 0x13 / 255)        // #151513
    static let inkSoft = Color(red: 0x3B / 255, green: 0x3A / 255, blue: 0x34 / 255)    // #3b3a34
    /// #66625a: 5.3:1 on the paper, 4.7:1 on a hovered row (small text needs 4.5).
    static let inkFaint = Color(red: 0x66 / 255, green: 0x62 / 255, blue: 0x5A / 255)   // #66625a
    static let rule = Color(red: 0xA6 / 255, green: 0xA0 / 255, blue: 0x8F / 255)       // #a6a08f
    static let stamp = Color(red: 0x8C / 255, green: 0x2F / 255, blue: 0x27 / 255)      // #8c2f27
    /// The PRO stamp and dateline as they sit on the ink band.
    static let stampOnInk = Color(red: 0xE8 / 255, green: 0xB4 / 255, blue: 0xA6 / 255) // #e8b4a6
    static let dateOnInk = Color(red: 0xF4 / 255, green: 0xF0 / 255, blue: 0xE6 / 255).opacity(0.72)
}

/// The panel's type: the bundled blackletter for the nameplate, Apple's
/// New York for the story, SF Mono for labels.
enum PaperType {
    /// UnifrakturCook, registered from the app bundle once. Falls back to New
    /// York bold when the font file is missing (a `swift run` build).
    static func plate(_ size: CGFloat) -> Font {
        if let name = plateName { return .custom(name, fixedSize: size) }
        return .system(size: size, weight: .bold, design: .serif)
    }

    static func serif(_ size: CGFloat, weight: Font.Weight = .regular) -> Font {
        .system(size: size, weight: weight, design: .serif)
    }

    static func mono(_ size: CGFloat, weight: Font.Weight = .medium) -> Font {
        .system(size: size, weight: weight, design: .monospaced)
    }

    private static let plateName: String? = {
        guard let url = Bundle.main.url(forResource: "UnifrakturCook-Bold", withExtension: "ttf", subdirectory: "Fonts") else { return nil }
        var error: Unmanaged<CFError>?
        // Already registered (a second panel in the same process) is fine.
        _ = CTFontManagerRegisterFontsForURL(url as CFURL, .process, &error)
        guard let descriptors = CTFontManagerCreateFontDescriptorsFromURL(url as CFURL) as? [CTFontDescriptor],
              let first = descriptors.first,
              let name = CTFontDescriptorCopyAttribute(first, kCTFontNameAttribute) as? String else { return nil }
        return name
    }()
}

// MARK: - What the panel can do

/// The panel's actions, wired by the app delegate to the same handlers the
/// old menu used.
struct PanelActions {
    var openPaper: () -> Void
    var share: () -> Void
    var openInBrowser: () -> Void
    var buildNow: () -> Void
    var openIndex: () -> Void
    /// Pops the list of themes (a native menu) at the pointer.
    var chooseTheme: () -> Void
    var openPro: () -> Void
    var openSettings: () -> Void
    var toggleLaunchAtLogin: () -> Void
    var chooseCLI: () -> Void
    var about: () -> Void
    var quit: () -> Void
}

/// Drives the open and close motion from the controller, and tells it when
/// the content's height changes (a build starts, an error appears).
@MainActor
@Observable
final class PanelPresentation {
    var shown = false
    var leadShown = false
    @ObservationIgnored var resized: (() -> Void)?
}

private struct PanelHeightKey: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}

// MARK: - The window

/// A borderless panel that can take the keyboard (for ⌘O, ⌘B, Tab and Esc)
/// without pulling the app forward.
final class InkwellPanelWindow: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
}

@MainActor
final class InkwellPanelController: NSObject, NSWindowDelegate {
    private let panel: InkwellPanelWindow
    private let hosting: NSHostingView<InkwellPanelView>
    private let presentation = PanelPresentation()
    private var outsideClick: Any?
    private var escapeKey: Any?
    private var closing = false
    /// Called just before the panel shows, to refresh what it reads.
    var willShow: (() -> Void)?

    var isOpen: Bool { panel.isVisible && !closing }

    init(model: InkwellModel, actions: PanelActions) {
        panel = InkwellPanelWindow(
            contentRect: NSRect(x: 0, y: 0, width: InkwellPanelView.width, height: 400),
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: true
        )
        hosting = NSHostingView(rootView: InkwellPanelView(model: model, actions: actions, presentation: presentation))
        super.init()
        panel.isFloatingPanel = true
        panel.level = .popUpMenu
        panel.backgroundColor = .clear
        panel.isOpaque = false
        panel.hasShadow = true
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.animationBehavior = .none
        // Like a status menu: on whichever Space is showing, full-screen apps included.
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .transient, .ignoresCycle]
        panel.contentView = hosting
        panel.delegate = self
        panel.setAccessibilityLabel("Inkwell")
        presentation.resized = { [weak self] in self?.fitContent() }
    }

    func toggle(from button: NSStatusBarButton) {
        isOpen ? close() : show(from: button)
    }

    func show(from button: NSStatusBarButton) {
        willShow?()
        closing = false
        let reduce = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion

        // Size to the content, then hang it under the icon, kept on screen.
        hosting.layoutSubtreeIfNeeded()
        let size = hosting.fittingSize
        guard let buttonWindow = button.window else { return }
        let anchor = buttonWindow.convertToScreen(button.convert(button.bounds, to: nil))
        let screen = buttonWindow.screen ?? NSScreen.main
        let visible = screen?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        var x = anchor.midX - size.width / 2
        x = min(max(x, visible.minX + 8), visible.maxX - size.width - 8)
        let y = anchor.minY - 6 - size.height
        panel.setFrame(NSRect(x: x, y: y, width: size.width, height: size.height), display: false)

        presentation.shown = false
        presentation.leadShown = false
        panel.alphaValue = 0
        panel.makeKeyAndOrderFront(nil)
        button.highlight(true)

        NSAnimationContext.runAnimationGroup { context in
            context.duration = 0.16
            context.timingFunction = CAMediaTimingFunction(name: .easeOut)
            panel.animator().alphaValue = 1
        }
        withAnimation(reduce ? nil : .easeOut(duration: 0.16)) { presentation.shown = true }
        if reduce {
            presentation.leadShown = true
        } else {
            withAnimation(.easeOut(duration: 0.16).delay(0.12)) { presentation.leadShown = true }
        }
        watchForDismissal(button: button)
    }

    func close() {
        guard panel.isVisible, !closing else { return }
        closing = true
        stopWatching()
        NSAnimationContext.runAnimationGroup({ context in
            context.duration = 0.1
            context.timingFunction = CAMediaTimingFunction(name: .easeIn)
            panel.animator().alphaValue = 0
        }, completionHandler: { [weak self] in
            Task { @MainActor in
                guard let self, self.closing else { return }
                self.panel.orderOut(nil)
                self.closing = false
                self.presentation.shown = false
                self.presentation.leadShown = false
                self.onClose?()
            }
        })
    }

    /// Called once the panel is gone (to un-highlight the icon).
    var onClose: (() -> Void)?

    /// Re-measures after the content changes size (an error line appears,
    /// building starts), keeping the top edge where it is.
    func fitContent() {
        guard panel.isVisible else { return }
        hosting.layoutSubtreeIfNeeded()
        let size = hosting.fittingSize
        var frame = panel.frame
        let top = frame.maxY
        frame.size = size
        frame.origin.y = top - size.height
        panel.setFrame(frame, display: true)
    }

    private func watchForDismissal(button: NSStatusBarButton) {
        stopWatching()
        // A click anywhere else closes it, like a menu.
        outsideClick = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown, .otherMouseDown]) { [weak self] _ in
            Task { @MainActor in self?.close() }
        }
        // Esc closes it while it has the keyboard.
        escapeKey = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            guard let self, self.panel.isKeyWindow, event.keyCode == 53 else { return event }
            self.close()
            return nil
        }
    }

    private func stopWatching() {
        if let outsideClick { NSEvent.removeMonitor(outsideClick) }
        if let escapeKey { NSEvent.removeMonitor(escapeKey) }
        outsideClick = nil
        escapeKey = nil
    }

    // Another of the app's windows (Settings, the paper) taking the keyboard
    // closes the panel, as a menu would.
    func windowDidResignKey(_ notification: Notification) {
        close()
    }
}

// MARK: - The front page

struct InkwellPanelView: View {
    static let width: CGFloat = 340

    let model: InkwellModel
    let actions: PanelActions
    let presentation: PanelPresentation
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var latest: Edition? { model.status.latest }
    private var hasPaper: Bool { latest != nil && !model.isBuilding }

    var body: some View {
        VStack(spacing: 0) {
            nameplate
            lead
            index
            classified
            notices
            footer
        }
        .frame(width: Self.width)
        .background(Paper.ground)
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(Color.black.opacity(0.18), lineWidth: 0.5))
        .background(GeometryReader { proxy in
            Color.clear.preference(key: PanelHeightKey.self, value: proxy.size.height)
        })
        .onPreferenceChange(PanelHeightKey.self) { _ in
            Task { @MainActor in presentation.resized?() }
        }
        .offset(y: presentation.shown || reduceMotion ? 0 : -4)
        .environment(\.colorScheme, .light)
    }

    // The reversed nameplate: blackletter out of an ink band, the dateline under a hairline.
    private var nameplate: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Inkwell")
                .font(PaperType.plate(32))
                .foregroundStyle(Paper.ground)
                .accessibilityAddTraits(.isHeader)
            Rectangle().fill(Paper.ground.opacity(0.35)).frame(height: 1).padding(.top, 9)
            HStack(spacing: 8) {
                Text(dateline).lineLimit(1)
                Spacer(minLength: 4)
                if model.status.editionCount > 0 {
                    Text("No. \(model.status.editionCount)")
                        .accessibilityLabel("Edition number \(model.status.editionCount)")
                }
                if model.pro.isPro {
                    Text("PRO")
                        .font(PaperType.mono(9, weight: .bold))
                        .tracking(1.3)
                        .foregroundStyle(Paper.stampOnInk)
                        .padding(.horizontal, 5).padding(.vertical, 2)
                        .overlay(RoundedRectangle(cornerRadius: 2).strokeBorder(Paper.stampOnInk, lineWidth: 1))
                        .accessibilityLabel("Inkwell Pro")
                }
            }
            .font(PaperType.mono(9.5))
            .tracking(1)
            .textCase(.uppercase)
            .foregroundStyle(Paper.dateOnInk)
            .padding(.top, 7)
        }
        .padding(.horizontal, 16)
        .padding(.top, 14)
        .padding(.bottom, 9)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Paper.ink)
    }

    private var dateline: String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "EEE · MMM d, yyyy"
        return formatter.string(from: Date())
    }

    // The lead story: today's edition, or what happens next when there isn't one.
    private var lead: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 6) {
                    if model.status.unread && latest != nil {
                        Circle().fill(Paper.stamp).frame(width: 6, height: 6)
                    }
                    Text(kicker)
                }
                .font(PaperType.mono(9.5, weight: .semibold))
                .tracking(1.1)
                .textCase(.uppercase)
                .foregroundStyle(Paper.inkFaint)
                .padding(.bottom, 8)
                .accessibilityElement(children: .combine)

                Text(headline)
                    .font(PaperType.serif(24, weight: .bold))
                    .foregroundStyle(Paper.ink)
                    .lineSpacing(-1)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.bottom, 5)
                    .accessibilityAddTraits(.isHeader)

                HStack(spacing: 6) {
                    if model.isBuilding { ProgressView().controlSize(.mini) }
                    Text(deck)
                }
                .font(PaperType.serif(13).italic())
                .foregroundStyle(Paper.inkFaint)
                .padding(.bottom, 14)
            }
            .opacity(presentation.leadShown ? 1 : 0)

            Button(action: actions.openPaper) {
                HStack {
                    Text(latest == nil ? "No paper yet" : "Read today's paper")
                    Spacer()
                    Text("⌘O").opacity(0.62)
                }
            }
            .buttonStyle(ReadButtonStyle())
            .keyboardShortcut("o", modifiers: .command)
            .disabled(!hasPaper)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .overlay(alignment: .bottom) { Rectangle().fill(Paper.rule).frame(height: 1) }
    }

    private var kicker: String {
        if model.isBuilding { return "Setting the edition" }
        guard latest != nil else { return "No edition yet" }
        return model.status.unread ? "Today's edition · Unread" : "Today's edition · Read"
    }

    private var headline: String {
        guard let latest else { return "The first paper sets at \(model.hour):00" }
        return latest.headline.isEmpty ? latest.title : latest.headline
    }

    private var deck: String {
        if model.isBuilding { return "Setting yesterday's edition…" }
        guard let latest else { return "Or set yesterday's edition now, below." }
        var parts: [String] = []
        if let minutes = latest.minutes, minutes > 0 { parts.append("A \(minutes)-minute read") }
        if let built = latest.builtAt {
            let formatter = DateFormatter()
            formatter.locale = Locale(identifier: "en_US_POSIX")
            formatter.dateFormat = "h:mm a"
            parts.append("set at " + formatter.string(from: Date(timeIntervalSince1970: built / 1000)))
        }
        guard !parts.isEmpty else { return EditionDate.display(latest.date) }
        let line = parts.joined(separator: ", ")
        return line.prefix(1).uppercased() + line.dropFirst()
    }

    // The index: each action with a dot leader running to its key or count.
    private var index: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("In this edition")
                .font(PaperType.mono(9.5, weight: .semibold))
                .tracking(1.1)
                .textCase(.uppercase)
                .foregroundStyle(Paper.inkFaint)
                .padding(.top, 4)
                .padding(.bottom, 4)

            LeaderRow(title: "Share today's paper", key: "…", action: actions.share)
                .disabled(!hasPaper)
            LeaderRow(title: "Open in browser", key: "↗", action: actions.openInBrowser)
                .disabled(!hasPaper)
            LeaderRow(title: "Every edition", key: model.status.editionCount > 0 ? "\(model.status.editionCount)" : "", action: actions.openIndex)
                .disabled(model.status.editionCount == 0 || model.cliURL == nil)
            LeaderRow(title: model.isBuilding ? "Setting yesterday's edition…" : "Set yesterday's edition", key: "⌘B", action: actions.buildNow)
                .keyboardShortcut("b", modifiers: .command)
                .disabled(model.isBuilding || model.cliURL == nil)
            themeRow
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 4)
    }

    private var themeRow: some View {
        LeaderRow(title: "Theme", key: (InkwellTheme.all.first { $0.id == model.theme }?.name ?? "") + " ›", action: actions.chooseTheme)
            .disabled(model.isBuilding)
    }

    // Pro, set as a boxed classified.
    private var classified: some View {
        Button(action: actions.openPro) {
            VStack(alignment: .leading, spacing: 5) {
                Text(classifiedLabel)
                    .font(PaperType.mono(9.5, weight: .semibold))
                    .tracking(1.1)
                    .textCase(.uppercase)
                    .foregroundStyle(Paper.stamp)
                Text(classifiedCopy)
                    .font(PaperType.serif(12.5))
                    .foregroundStyle(Paper.inkSoft)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .buttonStyle(ClassifiedButtonStyle())
        .padding(.horizontal, 16)
        .padding(.top, 6)
        .padding(.bottom, 10)
    }

    private var classifiedLabel: String {
        switch model.pro {
        case .active: return "Inkwell Pro · " + model.pro.planLabel
        case .expired: return "Inkwell Pro · Renew"
        case .upgrade: return "Inkwell Pro · Upgrade"
        case .refused, .unverified: return "Inkwell Pro · Check your key"
        case .checking: return "Inkwell Pro · Checking your key"
        case .free: return "Classified · Inkwell Pro"
        }
    }

    private var classifiedCopy: String {
        switch model.pro {
        case .active: return "Pro is on: five desks, the integrations library and the front-page photo. Manage Inkwell Pro…"
        case .free: return "Your mail, Slack, Notion, calendar and projects, set beside your agent work. Get Inkwell Pro…"
        case .checking: return "Asking the desks service about your key…"
        default: return (model.pro.detail ?? "") + " Open Inkwell Pro…"
        }
    }

    // What needs fixing: an error from the last run, or no command found.
    @ViewBuilder
    private var notices: some View {
        if let error = model.lastError {
            Text(error)
                .font(.system(size: 11.5))
                .foregroundStyle(Paper.stamp)
                .lineLimit(3)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 16)
                .padding(.bottom, 8)
                .help(error)
        }
        if model.cliURL == nil {
            LeaderRow(title: "Locate the inkwell-daily command…", key: "", action: actions.chooseCLI)
                .padding(.horizontal, 16)
                .padding(.bottom, 6)
        }
    }

    private var footer: some View {
        HStack(spacing: 12) {
            FooterButton(title: "Settings", key: "⌘,", action: actions.openSettings)
                .keyboardShortcut(",", modifiers: .command)
            Toggle(isOn: Binding(get: { model.launchAtLogin }, set: { _ in actions.toggleLaunchAtLogin() })) {
                Text("Launch at login")
            }
            .toggleStyle(.checkbox)
            .controlSize(.small)
            Spacer(minLength: 0)
            FooterButton(title: "About", key: "", action: actions.about)
            FooterButton(title: "Quit", key: "⌘Q", action: actions.quit)
                .keyboardShortcut("q", modifiers: .command)
        }
        .font(.system(size: 12))
        .foregroundStyle(Paper.inkFaint)
        .padding(.horizontal, 16)
        .padding(.top, 9)
        .padding(.bottom, 12)
        .overlay(alignment: .top) { Rectangle().fill(Paper.rule).frame(height: 1).padding(.horizontal, 16) }
    }
}

// MARK: - Rows and buttons

/// "Every edition ............ 26": the title, a dotted leader, the key.
private struct LeaderLabel: View {
    let title: String
    let key: String

    var body: some View {
        HStack(alignment: .lastTextBaseline, spacing: 6) {
            Text(title)
                .font(PaperType.serif(13))
                .foregroundStyle(Paper.inkSoft)
                .lineLimit(1)
            DotLeader()
                .frame(height: 1)
                .alignmentGuide(.lastTextBaseline) { d in d[.bottom] + 3 }
            if !key.isEmpty {
                Text(key)
                    .font(PaperType.mono(11))
                    .foregroundStyle(Paper.inkFaint)
                    .lineLimit(1)
            }
        }
        .padding(.vertical, 5)
        .padding(.horizontal, 6)
        .contentShape(Rectangle())
    }
}

private struct LeaderRow: View {
    let title: String
    let key: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            LeaderLabel(title: title, key: key)
        }
        .buttonStyle(LeaderButtonStyle())
        .accessibilityLabel(title)
    }
}

/// A dotted rule, drawn once (no animation).
private struct DotLeader: View {
    var body: some View {
        GeometryReader { proxy in
            Path { path in
                path.move(to: CGPoint(x: 0, y: 0.5))
                path.addLine(to: CGPoint(x: proxy.size.width, y: 0.5))
            }
            .stroke(Paper.rule, style: StrokeStyle(lineWidth: 1, dash: [1, 3]))
        }
        .accessibilityHidden(true)
    }
}

/// Index rows: a pressed-paper ground on hover (120 ms) and on press; faded when disabled.
private struct LeaderButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        LeaderButtonBody(configuration: configuration)
    }

    private struct LeaderButtonBody: View {
        let configuration: ButtonStyleConfiguration
        @Environment(\.isEnabled) private var isEnabled
        @State private var hovering = false

        var body: some View {
            configuration.label
                .background(
                    RoundedRectangle(cornerRadius: 5, style: .continuous)
                        .fill(Paper.pressed.opacity(configuration.isPressed ? 1 : (hovering && isEnabled ? 0.75 : 0)))
                )
                .padding(.horizontal, -6)
                .opacity(isEnabled ? 1 : 0.45)
                .onHover { hovering = $0 }
                .animation(.easeOut(duration: 0.12), value: hovering)
        }
    }
}

/// The one ink-filled button.
private struct ReadButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        ReadButtonBody(configuration: configuration)
    }

    private struct ReadButtonBody: View {
        let configuration: ButtonStyleConfiguration
        @Environment(\.isEnabled) private var isEnabled
        @State private var hovering = false

        var body: some View {
            configuration.label
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(Paper.ground)
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .frame(maxWidth: .infinity)
                .background(
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .fill(Paper.ink.opacity(configuration.isPressed ? 0.8 : (hovering ? 0.9 : 1)))
                )
                .opacity(isEnabled ? 1 : 0.4)
                .onHover { hovering = $0 }
                .animation(.easeOut(duration: 0.12), value: hovering)
        }
    }
}

/// The Pro classified: a ruled box that darkens its ground on hover.
private struct ClassifiedButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        ClassifiedBody(configuration: configuration)
    }

    private struct ClassifiedBody: View {
        let configuration: ButtonStyleConfiguration
        @State private var hovering = false

        var body: some View {
            configuration.label
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
                .background(Paper.pressed.opacity(configuration.isPressed ? 1 : (hovering ? 0.6 : 0)))
                .overlay(Rectangle().strokeBorder(Paper.ink, lineWidth: 1))
                .contentShape(Rectangle())
                .onHover { hovering = $0 }
                .animation(.easeOut(duration: 0.12), value: hovering)
        }
    }
}

private struct FooterButton: View {
    let title: String
    let key: String
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Text(title)
                if !key.isEmpty { Text(key).opacity(0.7) }
            }
            .foregroundStyle(hovering ? Paper.ink : Paper.inkFaint)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
        .animation(.easeOut(duration: 0.12), value: hovering)
        .accessibilityLabel(title)
    }
}
