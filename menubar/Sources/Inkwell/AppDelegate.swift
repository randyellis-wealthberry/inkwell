import AppKit
import InkwellCore
import SwiftUI

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    private let model = InkwellModel()
    private var statusItem: NSStatusItem?
    private lazy var panel: InkwellPanelController = {
        let controller = InkwellPanelController(model: model, actions: PanelActions(
            openPaper: { [weak self] in self?.openPaper() },
            share: { [weak self] in self?.shareLatest() },
            openInBrowser: { [weak self] in self?.openInBrowser() },
            buildNow: { [weak self] in self?.buildNow() },
            openIndex: { [weak self] in self?.openIndex() },
            chooseTheme: { [weak self] in self?.chooseTheme() },
            openIntegrations: { [weak self] in self?.openDesk(nil) },
            openSettings: { [weak self] in self?.openSettings() },
            chooseCLI: { [weak self] in self?.chooseCLI() },
            about: { [weak self] in self?.showAbout() },
            quit: { [weak self] in self?.quit() }
        ))
        controller.willShow = { [weak self] in self?.refreshForPanel() }
        controller.onClose = { [weak self] in self?.statusItem?.button?.highlight(false) }
        controller.statusButton = { [weak self] in self?.statusItem?.button }
        controller.onModeChange = { [weak self] mode in self?.updateDetachMenuItem(mode) }
        return controller
    }()
    private var settingsWindow: NSWindow?
    private var onboardingWindow: NSWindow?
    private var detachMenuItem: NSMenuItem?

    func applicationDidFinishLaunching(_ notification: Notification) {
        // The data folder may still carry its pre-2.0 name; move it before
        // anything reads an edition or the Pro key.
        InkwellPaths.migrateDataIfNeeded()
        NSApp.setActivationPolicy(.accessory)
        buildMainMenu()

        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = item.button {
            button.image = InkwellGlyph.menuBar(unread: model.status.unread)
            button.image?.isTemplate = true
            button.toolTip = "Inkwell"
            button.setAccessibilityLabel("Inkwell")
            // A click opens the front-page panel instead of a menu.
            button.target = self
            button.action = #selector(togglePanel)
            button.sendAction(on: [.leftMouseUp, .rightMouseUp])
        }
        statusItem = item

        model.onStatusChange = { [weak self] in
            self?.updateStatusItem()
        }
        model.onDeskAction = { [weak self] request in
            self?.openDesk(request)
        }
        model.onProAction = { [weak self] in
            self?.showSettings(.pro)
        }
        model.onOpenIntegrations = { [weak self] in
            guard let self else { return }
            if self.model.openIntegrations() { self.settingsWindow?.close() }
        }
        model.onRunSetup = { [weak self] in self?.showOnboarding() }

        PaperNotifier.shared.onOpenPaper = { [weak self] in self?.model.openPaper() }
        if model.notify { PaperNotifier.shared.requestAuthorization() }

        model.refreshConfig()
        if !model.onboarded {
            DispatchQueue.main.async { self.showOnboarding() }
        }
        if let directory = Screenshots.requestedDirectory {
            Task { @MainActor in await runScreenshots(into: directory) }
        }
    }

    /// Walks every surface the marketing page shows, captures each at 2×, and
    /// quits. Only runs with `--screenshots <dir>`.
    private func runScreenshots(into directory: URL) async {
        func wait(_ ms: UInt64 = 800) async {
            try? await Task.sleep(nanoseconds: ms * 1_000_000)
        }

        panel.present()
        await wait(1100)
        if let window = NSApp.windows.first(where: { $0 is InkwellPanelWindow }) {
            Screenshots.capture(window, as: "menu-bar-panel", into: directory)
        }
        panel.close()
        await wait(500)

        panel.detach()
        await wait(1100)
        if let window = NSApp.windows.first(where: {
            $0.isVisible && $0.canBecomeKey && !($0 is InkwellPanelWindow)
        }) {
            Screenshots.capture(window, as: "front-page-desktop", into: directory)
        }
        panel.attach()
        await wait(600)
        panel.close()
        await wait(500)

        showSettings(.general)
        await wait(1100)
        if let window = settingsWindow {
            Screenshots.capture(window, as: "settings", into: directory)
        }

        showSettings(.pro)
        await wait(900)
        if let window = settingsWindow {
            Screenshots.capture(window, as: "settings-pro", into: directory)
        }
        settingsWindow?.close()
        settingsWindow = nil
        await wait(400)

        showOnboarding()
        await wait(1100)
        if let window = onboardingWindow {
            Screenshots.capture(window, as: "first-run", into: directory)
        }
        closeOnboarding()
        await wait(400)

        NSApp.terminate(nil)
    }

    /// The first-run window: what it reads, the morning, the first paper, and
    /// the optional Pro offer. Shown once, or again from Settings.
    private func showOnboarding() {
        if onboardingWindow == nil {
            let window = NSWindow(
                contentRect: NSRect(x: 0, y: 0, width: 680, height: 620),
                styleMask: [.titled, .closable],
                backing: .buffered,
                defer: false
            )
            window.title = "Welcome to Inkwell"
            window.isReleasedWhenClosed = false
            window.titlebarAppearsTransparent = true
            window.titleVisibility = .hidden
            window.appearance = NSAppearance(named: .aqua)
            window.backgroundColor = NSColor(srgbRed: 0xE8 / 255, green: 0xE2 / 255, blue: 0xD3 / 255, alpha: 1)
            window.contentView = NSHostingView(rootView: OnboardingView(
                model: model,
                onFinish: { [weak self] in self?.closeOnboarding() },
                onOpenPro: { [weak self] in self?.finishOnboardingToPro() }
            ))
            window.center()
            onboardingWindow = window
        }
        NSApp.setActivationPolicy(.regular)
        NSApp.activate(ignoringOtherApps: true)
        onboardingWindow?.makeKeyAndOrderFront(nil)
    }

    private func closeOnboarding() {
        onboardingWindow?.close()
        onboardingWindow = nil
        if !model.isPaperVisible { NSApp.setActivationPolicy(.accessory) }
    }

    private func finishOnboardingToPro() {
        closeOnboarding()
        showSettings(.pro)
    }

    // A Dock icon appears while the front page is detached; clicking it brings
    // the front page back if no window is showing.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { panel.present() }
        return true
    }

    // The paper's good / bad buttons arrive as inkwell:// links.
    func application(_ application: NSApplication, open urls: [URL]) {
        for url in urls {
            if let rating = PortraitRating(url: url) { model.ratePortrait(rating) }
            if let request = ShareRequest(url: url) { model.share(request) }
            if let request = DeskRequest(url: url) {
                openDesk(request)
            } else if url.isInkwellLink, url.host == "desks" {
                openDesk(nil)
            } else if url.isInkwellLink, url.host == "pro" {
                showSettings(.pro)
            } else if url.isInkwellLink, url.host == "paper-ready" {
                let test = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                    .queryItems?.contains { $0.name == "test" } ?? false
                if test {
                    PaperNotifier.shared.postPaperReady(headline: "", minutes: nil, test: true)
                } else {
                    model.refresh()
                    let latest = model.status.latest
                    PaperNotifier.shared.postPaperReady(
                        headline: latest?.headline ?? "Your paper is ready",
                        minutes: latest?.minutes
                    )
                }
            }
        }
    }

    /// A desk link lands on the paper's Integrations page, where every app is
    /// connected. A paper without one (free, or no edition since activating)
    /// turns to the Pro page of Settings instead.
    private func openDesk(_ request: DeskRequest?) {
        if model.openIntegrations(anchor: request?.slug) { return }
        showSettings(.pro)
    }

    /// The one Settings window, turned to `page`. Every route into settings —
    /// the menu, ⌘,, a desk link, the paper's Plan & license — comes here.
    private func showSettings(_ page: SettingsPage = .general) {
        model.settingsPage = page
        if settingsWindow == nil {
            let window = NSWindow(
                contentRect: NSRect(x: 0, y: 0, width: 840, height: 720),
                styleMask: [.titled, .closable],
                backing: .buffered,
                defer: false
            )
            window.title = "Inkwell Settings"
            window.isReleasedWhenClosed = false
            // AHIG: a settings window is fixed. Keep the close button; no
            // minimize, no zoom, no resize.
            window.standardWindowButton(.miniaturizeButton)?.isHidden = true
            window.standardWindowButton(.zoomButton)?.isHidden = true
            // The paste-up: the desk is the paper's pressed tone, running under
            // the titlebar, so the chrome goes light and disappears; each flat
            // section sits on it inside a hairline rule. The masthead carries
            // the name, so the titlebar shows none.
            window.titlebarAppearsTransparent = true
            window.titleVisibility = .hidden
            window.appearance = NSAppearance(named: .aqua)
            window.backgroundColor = NSColor(srgbRed: 0xE8 / 255, green: 0xE2 / 255, blue: 0xD3 / 255, alpha: 1)
            window.contentView = NSHostingView(rootView: SettingsView(model: model))
            window.center()
            settingsWindow = window
        }
        NSApp.activate(ignoringOtherApps: true)
        settingsWindow?.makeKeyAndOrderFront(nil)
    }

    @objc private func togglePanel() {
        guard let button = statusItem?.button else { return }
        panel.toggle(from: button)
    }

    /// The View menu's one way between the menu bar and the desktop.
    @objc private func toggleDetached() {
        if panel.isOnDesktop {
            panel.attach()
        } else {
            panel.detach()
        }
    }

    private func updateDetachMenuItem(_ mode: PanelMode) {
        detachMenuItem?.title = mode == .detached ? "Attach to Menu Bar" : "Detach to Desktop"
    }

    // What the panel reads, fresh each time it opens.
    private func refreshForPanel() {
        model.refresh()
        model.refreshConfig()
        model.refreshLaunchAtLogin()
        model.refreshThemeLocks()
        model.refreshPro()
    }

    private func updateStatusItem() {
        statusItem?.button?.image = InkwellGlyph.menuBar(unread: model.status.unread)
        statusItem?.button?.image?.isTemplate = true
    }

    private func buildMainMenu() {
        let mainMenu = NSMenu()

        let appMenuItem = NSMenuItem()
        let appMenu = NSMenu(title: "Inkwell")
        appMenu.addItem(withTitle: "About Inkwell", action: #selector(showAbout), keyEquivalent: "")
        appMenu.addItem(.separator())
        let settings = NSMenuItem(title: "Settings…", action: #selector(openSettings), keyEquivalent: ",")
        settings.target = self
        appMenu.addItem(settings)
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Hide Inkwell", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let hideOthers = NSMenuItem(title: "Hide Others", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(hideOthers)
        appMenu.addItem(withTitle: "Show All", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Quit Inkwell", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu
        mainMenu.addItem(appMenuItem)

        let editMenuItem = NSMenuItem()
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu
        mainMenu.addItem(editMenuItem)

        let viewMenuItem = NSMenuItem()
        let viewMenu = NSMenu(title: "View")
        let fullScreen = NSMenuItem(title: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fullScreen.keyEquivalentModifierMask = [.control, .command]
        viewMenu.addItem(fullScreen)
        viewMenu.addItem(.separator())
        let detach = NSMenuItem(title: "Detach to Desktop", action: #selector(toggleDetached), keyEquivalent: "d")
        detach.keyEquivalentModifierMask = [.command, .shift]
        detach.target = self
        viewMenu.addItem(detach)
        detachMenuItem = detach
        viewMenuItem.submenu = viewMenu
        mainMenu.addItem(viewMenuItem)

        let windowMenuItem = NSMenuItem()
        let windowMenu = NSMenu(title: "Window")
        windowMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        windowMenu.addItem(.separator())
        windowMenu.addItem(withTitle: "Bring All to Front", action: #selector(NSApplication.arrangeInFront(_:)), keyEquivalent: "")
        windowMenuItem.submenu = windowMenu
        mainMenu.addItem(windowMenuItem)

        let helpMenuItem = NSMenuItem()
        let helpMenu = NSMenu(title: "Help")
        let help = NSMenuItem(title: "Inkwell Help", action: #selector(openHelp), keyEquivalent: "?")
        help.target = self
        helpMenu.addItem(help)
        helpMenuItem.submenu = helpMenu
        mainMenu.addItem(helpMenuItem)

        NSApp.mainMenu = mainMenu
        NSApp.windowsMenu = windowMenu
    }

    @objc private func openPaper() {
        model.openPaper()
    }

    @objc private func shareLatest() {
        model.shareLatest()
    }

    @objc private func openInBrowser() {
        model.openInBrowser()
    }

    @objc private func buildNow() {
        model.buildNow()
    }

    @objc private func openIndex() {
        model.openIndex()
    }

    @objc private func setTheme(_ sender: NSMenuItem) {
        guard let id = sender.representedObject as? String else { return }
        model.setTheme(id)
    }

    /// The themes as a native menu at the pointer, from the panel's Theme row.
    private func chooseTheme() {
        let menu = NSMenu(title: "Theme")
        for theme in InkwellTheme.all {
            let left = model.themeLocks[theme.id]
            let title = left.map { "\(theme.name) · \($0) more \($0 == 1 ? "morning" : "mornings")" } ?? theme.name
            let item = NSMenuItem(title: title, action: left == nil ? #selector(setTheme(_:)) : nil, keyEquivalent: "")
            item.target = self
            item.isEnabled = left == nil
            item.representedObject = theme.id
            item.state = model.theme == theme.id ? .on : .off
            menu.addItem(item)
        }
        menu.popUp(positioning: nil, at: NSEvent.mouseLocation, in: nil)
    }

    @objc private func chooseCLI() {
        model.chooseCLI()
    }

    @objc private func openSettings() {
        showSettings(model.settingsPage)
    }

    @objc private func showAbout() {
        NSApp.orderFrontStandardAboutPanel(nil)
    }

    @objc private func openHelp() {
        guard let url = URL(string: "https://github.com/randyellis-wealthberry/inkwell#readme") else { return }
        NSWorkspace.shared.open(url)
    }

    @objc private func quit() {
        NSApp.terminate(nil)
    }
}
