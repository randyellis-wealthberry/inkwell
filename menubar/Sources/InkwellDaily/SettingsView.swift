import AppKit
import Foundation
import InkwellCore
import SwiftUI

// The settings, set as clippings on the paste desk (see PaperSettingsKit),
// with a sidebar that turns to one page at a time. Pro's plan, licence and
// integrations live here too: one window, one list down the left.

struct SettingsView: View {
    let model: InkwellModel
    @State private var apiKey = ""
    @State private var modelName = ""
    @State private var notificationsDenied = false
    @State private var testNotificationSent = false
    @FocusState private var modelFocused: Bool
    private let showHeadshots = false

    // The model is saved when you're done typing, not on every key.
    private func saveModel() {
        let value = modelName.trimmingCharacters(in: .whitespaces)
        guard value != model.headlines.model else { return }
        var next = model.headlines
        next.model = value
        model.setHeadlines(next)
    }

    private func saveKey() {
        guard !apiKey.isEmpty else { return }
        model.saveServiceKey(apiKey)
        apiKey = ""
    }

    private func headline(_ key: WritableKeyPath<Headlines, Bool>) -> Binding<Bool> {
        Binding(get: { model.headlines[keyPath: key] }, set: { value in
            var next = model.headlines
            next[keyPath: key] = value
            model.setHeadlines(next)
        })
    }

    var body: some View {
        // A fixed window with its own rail: no split-view toolbar and no
        // sidebar toggle, so the titlebar keeps only the close button (AHIG
        // for a settings window).
        HStack(spacing: 0) {
            List(SettingsPage.allCases, selection: selection) { page in
                Label(page.title, systemImage: page.icon)
                    .tag(page)
            }
            .listStyle(.sidebar)
            .scrollContentBackground(.hidden)
            .background(Paper.desk)
            .frame(width: 200)

            Rectangle().fill(Paper.rule).frame(width: 1)

            PasteDesk {
                PasteMasthead(kicker: model.settingsPage.kicker, stamp: model.pro.isPro)
                pageBody
                if let error = model.lastError {
                    PaperNotice(text: error)
                }
            }
        }
        .environment(\.colorScheme, .light)
        .frame(width: 840, height: 720)
        .onAppear {
            model.headshotCount = InkwellPaths.headshotCount()
            model.refreshThemeLocks()
            Task { notificationsDenied = await PaperNotifier.shared.isDenied() }
        }
        .onChange(of: model.settingsPage) { _, page in
            model.recordTelemetry("settings", ["page=\(page.rawValue)"])
        }
    }

    private var selection: Binding<SettingsPage?> {
        Binding(get: { model.settingsPage }, set: { if let page = $0 { model.settingsPage = page } })
    }

    @ViewBuilder
    private var pageBody: some View {
        switch model.settingsPage {
        case .general:
            morningClip
            generalClip
            commandClip
            filesClip
        case .appearance:
            appearanceClip
        case .headlines:
            headlinesClip
            if model.headlines.enabled { imageClip }
        case .pro:
            ProSettingsPage(model: model)
        case .privacy:
            PrivacySettingsPage(model: model)
        }
    }

    // MARK: Morning

    private var morningClip: some View {
        DeskClip(title: "Morning") {
            PaperRow(label: "Set the paper at", leader: true) {
                PaperChoice(value: String(format: "%d:00", model.hour), accessibility: "Set the paper at") {
                    Picker("Set the paper at", selection: Binding(get: { model.hour }, set: { model.setHour($0) })) {
                        ForEach(0..<24, id: \.self) { hour in
                            Text(String(format: "%d:00", hour)).tag(hour)
                        }
                    }
                }
            }

            PaperRow(label: "Notify when the paper arrives") {
                Toggle("Notify when the paper arrives", isOn: Binding(
                    get: { model.notify },
                    set: { value in
                        model.setNotify(value)
                        if value { PaperNotifier.shared.requestAuthorization() }
                    }
                ))
                .toggleStyle(PaperToggleStyle())
                .labelsHidden()
            }
            PaperRow(
                label: "Send a test notification",
                caption: notificationsDenied
                    ? "Notifications are off in System Settings"
                    : (testNotificationSent ? "Sent. Check Notification Center." : "Shows how a new edition will announce itself"),
                captionColor: notificationsDenied ? Paper.stamp : Paper.inkFaint
            ) {
                PlainRowButton("Send") {
                    testNotificationSent = true
                    PaperNotifier.shared.postPaperReady(headline: "", minutes: nil, test: true)
                }
            }
        }
    }

    // MARK: Appearance

    private var appearanceClip: some View {
        DeskClip(title: "Paper", footer: textureFooter) {
            PaperRow(label: "Theme", leader: true) {
                PaperChoice(value: themeName, accessibility: "Theme", disabled: model.isBuilding) {
                    Picker("Theme", selection: Binding(get: { model.theme }, set: { model.setTheme($0) })) {
                        ForEach(InkwellTheme.all) { theme in
                            if let left = model.themeLocks[theme.id] {
                                Text("\(theme.name) · \(left) more \(left == 1 ? "morning" : "mornings")").tag(theme.id).selectionDisabled()
                            } else {
                                Text(theme.name).tag(theme.id)
                            }
                        }
                    }
                }
            }

            PaperRow(label: "Style", leader: true) {
                PaperChoice(value: lookName, accessibility: "Style", disabled: model.isBuilding) {
                    Picker("Style", selection: Binding(get: { model.look }, set: { model.setLook($0) })) {
                        ForEach(PaperLook.all) { look in
                            Text(look.name).tag(look.id)
                        }
                    }
                }
            }

            PaperRow(label: "Paper grain") {
                Toggle("Paper grain", isOn: Binding(get: { model.grain }, set: { model.setGrain($0) }))
                    .toggleStyle(PaperToggleStyle())
                    .labelsHidden()
                    .disabled(model.isBuilding)
            }

            PaperRow(label: "Creases") {
                Toggle("Creases", isOn: Binding(get: { model.creases }, set: { model.setCreases($0) }))
                    .toggleStyle(PaperToggleStyle())
                    .labelsHidden()
                    .disabled(model.isBuilding)
            }

            PaperRow(label: "Font", leader: true) {
                PaperChoice(value: fontName, accessibility: "Font", disabled: model.isBuilding) {
                    Picker("Font", selection: Binding(get: { model.font }, set: { model.setFont($0) })) {
                        ForEach(InkwellFont.all) { font in
                            Text(font.name).tag(font.id)
                        }
                    }
                }
            }

            PaperRow(label: "Reset paper", caption: resetCaption) {
                HStack(spacing: 6) {
                    if model.isApplying || model.isBuilding {
                        ProgressView().controlSize(.small)
                    }
                    PlainRowButton("Reset", action: { model.resetLatest() })
                        .disabled(model.isBuilding)
                }
            }
        }
    }

    private var textureFooter: String {
        "Grain lays a fine noise over the whole sheet; creases add the folds and handling marks of a paper that's been read. Both sit under the type, in every style, and leave a printed copy plain."
    }

    private var resetCaption: String {
        if model.isApplying { return "Applying…" }
        if model.isBuilding { return "Resetting the paper…" }
        return "Set the newest edition again with these settings"
    }

    // The printed values of the choices.
    private var themeName: String {
        InkwellTheme.all.first { $0.id == model.theme }?.name ?? model.theme
    }

    private var lookName: String {
        PaperLook.all.first { $0.id == model.look }?.name ?? model.look
    }

    private var fontName: String {
        InkwellFont.all.first { $0.id == model.font }?.name ?? model.font
    }

    private var serviceName: String {
        ImageService.find(model.headlines.service).name
    }

    // MARK: Make headlines

    private var headlinesClip: some View {
        DeskClip(title: "Make headlines", footer: "Inkwell Pro puts a photograph and an inspirational quote under the day's headline.") {
            PaperRow(label: "Make headlines") {
                Toggle("Make headlines", isOn: headline(\.enabled))
                    .toggleStyle(PaperToggleStyle())
                    .labelsHidden()
            }
            // Headshots are parked for now; the front page gets a made
            // photograph and a quote instead.
            if model.headlines.enabled && showHeadshots {
                PaperRow(label: "Headshots", caption: model.headshotCount == 0 ? "None yet" : "\(model.headshotCount)") {
                    HStack(spacing: 4) {
                        PlainRowButton("Show Folder") { model.revealHeadshots() }
                        PlainRowButton("Add…") { model.addHeadshots() }
                    }
                }
            }
        }
    }

    // MARK: Image service

    private var imageClip: some View {
        let service = ImageService.find(model.headlines.service)
        return DeskClip(
            title: "Image service",
            footer: "Recraft makes a fresh photograph each morning from a scene Inkwell picks; the quote is set over it in the paper's own type. If Recraft fails, the paper prints without it."
        ) {
            PaperRow(label: "Image service", leader: true) {
                PaperChoice(value: serviceName, accessibility: "Image service") {
                    Picker("Image service", selection: Binding(get: { model.headlines.service }, set: { model.setService($0) })) {
                        ForEach(ImageService.all.filter { ["", "recraft"].contains($0.id) }) { service in
                            Text(service.name).tag(service.id)
                        }
                    }
                }
            }

            if service.id == "command" {
                PaperRow(label: "Command") {
                    HStack(spacing: 4) {
                        Text(model.headlines.generator.isEmpty ? "None chosen" : (model.headlines.generator as NSString).lastPathComponent)
                            .font(PaperType.serif(12))
                            .foregroundStyle(Paper.inkFaint)
                            .lineLimit(1)
                            .truncationMode(.middle)
                            .help(model.headlines.generator)
                        PlainRowButton("Choose…") { model.chooseGenerator() }
                    }
                }
            } else if !service.id.isEmpty {
                PaperRow(label: "API key") {
                    HStack(spacing: 4) {
                        PaperField(prompt: model.hasServiceKey ? "Saved in Keychain" : service.keyHint, text: $apiKey, width: 170) {
                            saveKey()
                        }
                        keyButton
                    }
                }
                PaperRow(label: "Model") {
                    PaperField(prompt: service.modelHint, text: $modelName, width: 170) {
                        saveModel()
                    }
                    // Keeps the field lined up with the key field's button.
                    Color.clear.frame(width: 62, height: 1)
                }
            }

            if !service.id.isEmpty {
                PaperRow(label: "Test", caption: testCaption, captionColor: testCaptionColor) {
                    HStack(spacing: 6) {
                        if model.generatorTest == .running {
                            ProgressView().controlSize(.small)
                        }
                        PlainRowButton("Test") { model.testGenerator() }
                            .disabled(model.generatorTest == .running || !model.hasServiceKey)
                    }
                }
            }
        }
        .onAppear { modelName = model.headlines.model }
        .onChange(of: model.headlines.service) { _, _ in modelName = model.headlines.model; apiKey = "" }
    }

    @ViewBuilder
    private var keyButton: some View {
        if model.hasServiceKey && apiKey.isEmpty {
            PlainRowButton("Remove") { model.removeServiceKey() }
        } else {
            PlainRowButton("Save") { saveKey() }
                .disabled(apiKey.isEmpty)
        }
    }

    private var testCaption: String? {
        switch model.generatorTest {
        case .idle: return nil
        case .running: return "Drawing…"
        case .passed(let scene): return "✓ " + (scene.isEmpty ? "Opened in Preview" : scene)
        case .failed(let message): return message
        }
    }

    private var testCaptionColor: Color {
        switch model.generatorTest {
        case .failed: return Paper.stamp
        default: return Paper.inkFaint
        }
    }

    // MARK: General, command, files

    private var generalClip: some View {
        DeskClip(title: "General", footer: model.loginItemError) {
            PaperRow(label: "Launch at login") {
                Toggle("Launch at login", isOn: Binding(get: { model.launchAtLogin }, set: { model.setLaunchAtLogin($0) }))
                    .toggleStyle(PaperToggleStyle())
                    .labelsHidden()
            }
            PaperRow(label: "Run setup again", caption: "Detect sources, set the morning, set a paper") {
                PlainRowButton("Run") { model.onRunSetup?() }
            }
        }
    }

    private var commandClip: some View {
        DeskClip(title: "Command") {
            if let url = model.cliURL {
                Text(url.path)
                    .font(PaperType.mono(10))
                    .foregroundStyle(Paper.inkFaint)
                    .textSelection(.enabled)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                Text("inkwell-daily was not found.")
                    .font(PaperType.serif(12))
                    .foregroundStyle(Paper.stamp)
            }
            HStack(spacing: 6) {
                Button {
                    model.chooseCLI()
                } label: {
                    LeaderLabel(title: "Choose the inkwell-daily command…", key: "›")
                }
                .buttonStyle(LeaderButtonStyle())
                .accessibilityLabel("Choose the inkwell-daily command")
            }
        }
    }

    private var filesClip: some View {
        DeskClip(title: "The files") {
            HStack(spacing: 6) {
                Button { model.openConfig() } label: {
                    LeaderLabel(title: "Open settings file", key: "")
                }
                .buttonStyle(LeaderButtonStyle())
                .accessibilityLabel("Open settings file")
            }
            HStack(spacing: 6) {
                Button { model.revealData() } label: {
                    LeaderLabel(title: "Reveal editions folder", key: "")
                }
                .buttonStyle(LeaderButtonStyle())
                .accessibilityLabel("Reveal editions folder")
            }
        }
    }
}
