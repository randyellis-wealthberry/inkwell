import AppKit
import CoreText
import InkwellCore
import SwiftUI

// The menu bar panel: a clipping of the front page under the inkwell icon.
// A fixed Inkwell look whatever the paper's theme: newsprint, ink, a
// blackletter nameplate over a thick–thin rule, the lead story, and the
// hub's flat option cards.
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
    var openIntegrations: () -> Void
    var openSettings: () -> Void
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
    /// Where the bubble's tail points, in the panel's own coordinates: the
    /// middle of the menu bar icon, unless the panel was nudged off the edge.
    var pointerX: CGFloat = InkwellPanelView.width / 2
    @ObservationIgnored var resized: (() -> Void)?
}

private struct PanelHeightKey: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}

/// The panel's talk bubble: a rounded card with a tail on its top edge,
/// pointing at the menu bar icon. One continuous outline, so the fill and the
/// hairline rule run round the tail instead of sitting on top of it.
struct BubbleShape: Shape {
    var tipX: CGFloat
    var radius: CGFloat = 10
    var tailWidth: CGFloat = 14
    var tailHeight: CGFloat = 10

    func path(in rect: CGRect) -> Path {
        let body = CGRect(
            x: rect.minX,
            y: rect.minY + tailHeight,
            width: rect.width,
            height: max(0, rect.height - tailHeight)
        )
        let r = min(radius, min(body.width, body.height) / 2)
        let half = tailWidth / 2
        let tip = min(
            max(tipX, body.minX + r + half + 2),
            body.maxX - r - half - 2
        )

        var path = Path()
        path.move(to: CGPoint(x: body.minX + r, y: body.minY))
        path.addLine(to: CGPoint(x: tip - half, y: body.minY))
        path.addLine(to: CGPoint(x: tip, y: rect.minY))
        path.addLine(to: CGPoint(x: tip + half, y: body.minY))
        path.addLine(to: CGPoint(x: body.maxX - r, y: body.minY))
        path.addArc(
            center: CGPoint(x: body.maxX - r, y: body.minY + r), radius: r,
            startAngle: .degrees(-90), endAngle: .degrees(0), clockwise: false
        )
        path.addLine(to: CGPoint(x: body.maxX, y: body.maxY - r))
        path.addArc(
            center: CGPoint(x: body.maxX - r, y: body.maxY - r), radius: r,
            startAngle: .degrees(0), endAngle: .degrees(90), clockwise: false
        )
        path.addLine(to: CGPoint(x: body.minX + r, y: body.maxY))
        path.addArc(
            center: CGPoint(x: body.minX + r, y: body.maxY - r), radius: r,
            startAngle: .degrees(90), endAngle: .degrees(180), clockwise: false
        )
        path.addLine(to: CGPoint(x: body.minX, y: body.minY + r))
        path.addArc(
            center: CGPoint(x: body.minX + r, y: body.minY + r), radius: r,
            startAngle: .degrees(180), endAngle: .degrees(270), clockwise: false
        )
        path.closeSubpath()
        return path
    }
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
        // The tail hangs from the panel's top edge to just under the icon.
        let y = anchor.minY - 4 - size.height
        presentation.pointerX = anchor.midX - x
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
    /// The talk-bubble tail above the card, pointing at the menu bar icon.
    static let tailHeight: CGFloat = 10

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
            notices
            footer
        }
        .padding(.top, Self.tailHeight)
        .frame(width: Self.width)
        .background(
            BubbleShape(tipX: presentation.pointerX)
                .fill(Paper.ground)
        )
        .overlay(
            BubbleShape(tipX: presentation.pointerX)
                .stroke(Color.black.opacity(0.18), lineWidth: 0.5)
        )
        .background(GeometryReader { proxy in
            Color.clear.preference(key: PanelHeightKey.self, value: proxy.size.height)
        })
        .onPreferenceChange(PanelHeightKey.self) { _ in
            Task { @MainActor in presentation.resized?() }
        }
        .offset(y: presentation.shown || reduceMotion ? 0 : -4)
        .environment(\.colorScheme, .light)
    }

    // The broadsheet masthead, the same construction as the settings windows:
    // the blackletter in ink, a thick–thin rule, the dateline, and Pro as a
    // rubber stamp rather than a reversed band.
    private var nameplate: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 8) {
                Text("Inkwell")
                    .font(PaperType.plate(64))
                    .foregroundStyle(Paper.ink)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 4)
                if model.pro.isPro {
                    RubberStamp(text: "PRO", large: true)
                        .accessibilityLabel("Inkwell Pro")
                }
            }
            DoubleRule().padding(.top, 12)
            HStack(spacing: 8) {
                Text(dateline).lineLimit(1)
                Spacer(minLength: 4)
                if model.status.editionCount > 0 {
                    Text("No. \(model.status.editionCount)")
                        .accessibilityLabel("Edition number \(model.status.editionCount)")
                }
            }
            .font(PaperType.mono(9.5))
            .tracking(1)
            .textCase(.uppercase)
            .foregroundStyle(Paper.inkFaint)
            .padding(.top, 9)
        }
        .padding(.horizontal, 16)
        .padding(.top, 16)
        .padding(.bottom, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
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
            .accessibilityLabel(latest == nil ? "No paper yet" : "Read today's paper")
            .accessibilityHint("Opens today's edition in the paper window")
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

    // The edition's options, as flat cards: an icon, a word, and the key or
    // count. Read stays the big button above; these are the rest.
    private var index: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Inkwell hub")
                .font(PaperType.mono(9.5, weight: .semibold))
                .tracking(1.1)
                .textCase(.uppercase)
                .foregroundStyle(Paper.inkFaint)
                .padding(.top, 4)
                .padding(.bottom, 6)

            VStack(spacing: 8) {
                HStack(spacing: 8) {
                    OptionCard(
                        symbol: "square.and.arrow.up",
                        title: "Share",
                        hint: "Share today's paper",
                        enabled: hasPaper,
                        action: actions.share
                    )
                    OptionCard(
                        symbol: "safari",
                        title: "Browser",
                        hint: "Open in browser",
                        enabled: hasPaper,
                        action: actions.openInBrowser
                    )
                    OptionCard(
                        symbol: "books.vertical",
                        title: "Editions",
                        caption: model.status.editionCount > 0 ? "\(model.status.editionCount)" : "",
                        hint: "Every edition",
                        enabled: model.status.editionCount > 0 && model.cliURL != nil,
                        action: actions.openIndex
                    )
                }
                HStack(spacing: 8) {
                    OptionCard(
                        symbol: "arrow.clockwise",
                        title: model.isBuilding ? "Setting…" : "Set edition",
                        caption: "⌘B",
                        hint: model.isBuilding ? "Setting yesterday's edition…" : "Set yesterday's edition",
                        shortcut: "b",
                        enabled: !model.isBuilding && model.cliURL != nil,
                        action: actions.buildNow
                    )
                    OptionCard(
                        symbol: "paintpalette",
                        title: "Theme",
                        caption: themeName,
                        hint: "Theme",
                        enabled: !model.isBuilding,
                        action: actions.chooseTheme
                    )
                    OptionCard(
                        symbol: "puzzlepiece.extension",
                        title: "Integrations",
                        hint: "Integrations",
                        action: actions.openIntegrations
                    )
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 4)
    }

    private var themeName: String {
        InkwellTheme.all.first { $0.id == model.theme }?.name ?? model.theme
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
        HStack(spacing: 6) {
            IconButton(symbol: "gearshape", label: "Settings", shortcut: ",", action: actions.openSettings)
            Spacer(minLength: 0)
            IconButton(symbol: "info.circle", label: "About", action: actions.about)
            IconButton(symbol: "power", label: "Quit", shortcut: "q", action: actions.quit)
        }
        .padding(.horizontal, 16)
        .padding(.top, 7)
        .padding(.bottom, 9)
        .overlay(alignment: .top) { Rectangle().fill(Paper.rule).frame(height: 1).padding(.horizontal, 16) }
    }
}

// MARK: - Rows and buttons

/// "Every edition ............ 26": the title, a dotted leader, the key.
/// Shared with the settings windows (PaperSettingsKit.swift).
struct LeaderLabel: View {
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

struct LeaderRow: View {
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
struct DotLeader: View {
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
/// Shared with the settings windows (PaperSettingsKit.swift).
struct LeaderButtonStyle: ButtonStyle {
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

/// An option in the panel's "Inkwell hub" grid: an icon, a word, and the
/// key or count under it. Flat, ruled, pressed on hover.
private struct OptionCard: View {
    let symbol: String
    let title: String
    var caption: String = ""
    let hint: String
    var shortcut: KeyEquivalent? = nil
    var enabled = true
    let action: () -> Void
    @State private var hovering = false

    @ViewBuilder
    var body: some View {
        if let shortcut {
            card.keyboardShortcut(shortcut, modifiers: .command)
        } else {
            card
        }
    }

    private var card: some View {
        Button(action: action) {
            VStack(spacing: 5) {
                Image(systemName: symbol)
                    .font(.system(size: 15, weight: .regular))
                    .foregroundStyle(Paper.ink)
                Text(title)
                    .font(PaperType.serif(11, weight: .semibold))
                    .foregroundStyle(Paper.ink)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
                    .minimumScaleFactor(0.9)
                if !caption.isEmpty {
                    Text(caption)
                        .font(PaperType.mono(8.5))
                        .foregroundStyle(Paper.inkFaint)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
            }
            .padding(.horizontal, 4)
            .frame(maxWidth: .infinity)
            .frame(height: 76)
            .background(
                RoundedRectangle(cornerRadius: 4, style: .continuous)
                    .fill(hovering && enabled ? Paper.pressed : Color.clear)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 4, style: .continuous)
                    .strokeBorder(Paper.rule.opacity(hovering && enabled ? 1 : 0.5), lineWidth: 1)
            )
            .contentShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.4)
        .onHover { hovering = $0 }
        .animation(.easeOut(duration: 0.12), value: hovering)
        .accessibilityLabel(hint)
        .accessibilityValue(caption)
    }
}

/// A footer control with no words: the label is the tooltip and the
/// accessibility name, and the shortcut still works.
private struct IconButton: View {
    let symbol: String
    let label: String
    var hint: String? = nil
    var shortcut: KeyEquivalent? = nil
    let action: () -> Void
    @State private var hovering = false

    @ViewBuilder
    var body: some View {
        if let shortcut {
            button.keyboardShortcut(shortcut, modifiers: .command)
        } else {
            button
        }
    }

    private var button: some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: 13, weight: .medium))
                .foregroundStyle(hovering ? Paper.ink : Paper.inkFaint)
                .frame(width: 26, height: 26)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
        .animation(.easeOut(duration: 0.12), value: hovering)
        .accessibilityLabel(label)
        .accessibilityHint(hint ?? label)
    }
}
