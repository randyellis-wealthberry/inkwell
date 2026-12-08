import AppKit
import InkwellCore
import SwiftUI
import WebKit

/// The paper in its own window instead of a browser tab: one window, reused.
/// It takes theme and font changes without reloading, reloads when a new
/// edition is set, and handles the portrait's good / bad buttons itself, so
/// no "Open Inkwell?" prompt appears.
@MainActor
final class PaperWindow: NSObject, WKNavigationDelegate, NSWindowDelegate {
    private let window: NSWindow
    private let webView: WKWebView
    private var current: URL?
    private var sidebarWidth: NSLayoutConstraint!
    private var sidebarHost: NSHostingView<PaperSidebar>!
    private var tabHost: NSHostingView<PaperPanelTab>!
    private var sidebarCollapsed = UserDefaults.standard.bool(forKey: "paperSidebarCollapsed")
    var onRate: ((PortraitRating) -> Void)?
    var onClose: (() -> Void)?
    var onShare: ((ShareRequest) -> Void)?
    var onDesk: ((DeskRequest?) -> Void)?
    var onPro: (() -> Void)?

    init(model: InkwellModel) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        webView = WKWebView(frame: .zero, configuration: config)
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsMagnification = true

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1100, height: 820),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        super.init()
        window.title = "Inkwell"
        window.isReleasedWhenClosed = false
        window.minSize = NSSize(width: 620, height: 400)
        // The theme panel on the left, the paper filling the rest. The panel
        // folds to a rail and tells us its width, so the paper gets it back.
        let sidebar = NSHostingView(rootView: PaperSidebar(model: model) { [weak self] collapsed in
            self?.setSidebar(collapsed: collapsed)
        })
        sidebar.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        sidebar.setContentHuggingPriority(.defaultLow, for: .horizontal)
        sidebar.translatesAutoresizingMaskIntoConstraints = false
        webView.translatesAutoresizingMaskIntoConstraints = false

        let content = NSView()
        content.addSubview(sidebar)
        content.addSubview(webView)

        // The page tab rides the panel's trailing edge, above the paper.
        let tab = NSHostingView(rootView: PaperPanelTab())
        tab.translatesAutoresizingMaskIntoConstraints = false
        content.addSubview(tab)
        tabHost = tab

        let width = sidebar.widthAnchor.constraint(
            equalToConstant: PaperSidebar.width(collapsed: sidebarCollapsed)
        )
        sidebarWidth = width
        sidebarHost = sidebar
        NSLayoutConstraint.activate([
            sidebar.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            sidebar.topAnchor.constraint(equalTo: content.topAnchor),
            sidebar.bottomAnchor.constraint(equalTo: content.bottomAnchor),
            width,
            webView.leadingAnchor.constraint(equalTo: sidebar.trailingAnchor),
            webView.topAnchor.constraint(equalTo: content.topAnchor),
            webView.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: content.bottomAnchor),
            tab.widthAnchor.constraint(equalToConstant: PaperPanelTab.width),
            tab.heightAnchor.constraint(equalToConstant: PaperPanelTab.height),
            tab.leadingAnchor.constraint(equalTo: sidebar.trailingAnchor, constant: -PaperPanelTab.inset),
            tab.centerYAnchor.constraint(equalTo: content.centerYAnchor)
        ])
        window.contentView = content
        window.delegate = self
        window.setFrameAutosaveName("InkwellPaper")
        if !window.setFrameUsingName("InkwellPaper") { window.center() }
        webView.navigationDelegate = self
    }

    /// Give the sidebar its width back, or take it away, easing the paper in.
    private func setSidebar(collapsed: Bool) {
        sidebarCollapsed = collapsed
        guard !sidebarHost.isHidden else { return }
        setSidebarWidth(PaperSidebar.width(collapsed: collapsed), animated: true)
    }

    /// The theme panel belongs to an edition; the index and the integrations
    /// page get the whole window.
    private func setSidebarVisible(_ visible: Bool, animated: Bool) {
        sidebarHost.isHidden = !visible
        tabHost.isHidden = !visible
        setSidebarWidth(visible ? PaperSidebar.width(collapsed: sidebarCollapsed) : 0, animated: animated)
    }

    private func setSidebarWidth(_ width: CGFloat, animated: Bool) {
        guard sidebarWidth.constant != width else { return }
        if animated {
            NSAnimationContext.runAnimationGroup { context in
                context.duration = 0.18
                context.timingFunction = CAMediaTimingFunction(name: .easeOut)
                context.allowsImplicitAnimation = true
                sidebarWidth.animator().constant = width
            }
        } else {
            sidebarWidth.constant = width
        }
    }

    private static func isEdition(_ url: URL) -> Bool {
        url.lastPathComponent.range(
            of: #"^\d{4}-\d{2}-\d{2}\.html$"#,
            options: .regularExpression
        ) != nil
    }

    var isVisible: Bool { window.isVisible }

    func show(_ file: URL, activate: Bool = true) {
        current = file
        setSidebarVisible(Self.isEdition(file), animated: false)
        // Back issues sit beside it, so the whole editions folder is readable.
        webView.loadFileURL(file, allowingReadAccessTo: file.deletingLastPathComponent())
        if activate {
            NSApp.setActivationPolicy(.regular)
            NSApp.activate(ignoringOtherApps: true)
            window.makeKeyAndOrderFront(nil)
        } else {
            // The first-run window stays in front; the paper waits behind it.
            window.orderFront(nil)
        }
    }

    /// A new edition was set: show it if the window is open.
    func reload(_ file: URL?) {
        guard window.isVisible else { return }
        if let file, file != current { show(file) } else { webView.reloadFromOrigin() }
    }

    /// The new theme and font, applied to the page on screen. The file is
    /// restyled too, so a reload or the browser shows the same.
    func apply(style: [String: Any]) {
        guard window.isVisible,
              let data = try? JSONSerialization.data(withJSONObject: style),
              let json = String(data: data, encoding: .utf8) else { return }
        let script = """
        (function (s) {
          var root = document.documentElement.style;
          for (var k in s.vars) root.setProperty(k, s.vars[k]);
          if (s.look) document.documentElement.setAttribute("data-style", s.look);
          // The tone picks the dark or light grain and creases.
          if (s.vars && s.vars["color-scheme"] === "dark") document.documentElement.setAttribute("data-tone", "dark");
          else if (s.vars && s.vars["color-scheme"]) document.documentElement.removeAttribute("data-tone");
          if (s.texture) {
            var html = document.documentElement;
            if (s.texture.grain) html.setAttribute("data-grain", "on"); else html.removeAttribute("data-grain");
            if (s.texture.creases) html.setAttribute("data-creases", "on"); else html.removeAttribute("data-creases");
          }
          var link = document.querySelector('link[rel="stylesheet"]');
          if (link && s.fontUrl) link.href = s.fontUrl;
        })(\(json));
        """
        webView.evaluateJavaScript(script)
    }

    // MARK: - Navigation

    func webView(
        _ webView: WKWebView,
        decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        switch url.scheme {
        case "inkwell", "inkwell-daily":
            // The rating buttons; the same strict check as the URL scheme.
            if let rating = PortraitRating(url: url) { onRate?(rating) }
            if let request = ShareRequest(url: url) { onShare?(request) }
            if let request = DeskRequest(url: url) { onDesk?(request) }
            else if url.host == "desks" { onDesk?(nil) }
            else if url.host == "pro" { onPro?() }
            decisionHandler(.cancel)
        case "file":
            // Only the editions folder; anything else goes nowhere.
            let folder = current?.deletingLastPathComponent().standardizedFileURL.path ?? ""
            let allowed = !folder.isEmpty && url.standardizedFileURL.path.hasPrefix(folder + "/")
            if allowed && action.targetFrame?.isMainFrame != false {
                current = url
                setSidebarVisible(Self.isEdition(url), animated: true)
            }
            decisionHandler(allowed ? .allow : .cancel)
        case "https", "http":
            // The page's fonts load; links a person clicks open in the browser.
            if action.navigationType == .linkActivated {
                NSWorkspace.shared.open(url)
                decisionHandler(.cancel)
            } else {
                decisionHandler(.allow)
            }
        case "data", "about":
            decisionHandler(.allow)
        default:
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        window.title = webView.title ?? "Inkwell"
    }

    // A menu bar app goes back to having no Dock icon when its window closes.
    func windowWillClose(_ notification: Notification) {
        onClose?()
        NSApp.setActivationPolicy(.accessory)
    }
}
