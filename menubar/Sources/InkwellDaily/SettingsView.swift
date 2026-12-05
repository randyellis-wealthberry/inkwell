import AppKit
import Foundation
import InkwellCore
import SwiftUI

// The settings, set as clippings on the paste desk (see PaperSettingsKit).
// The sections keep the order the settings have always had; every control
// applies at once, as before.

struct SettingsView: View {
    let model: InkwellModel
    @State private var apiKey = ""
    @State private var modelName = ""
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
        PasteDesk {
            PasteMasthead(kicker: "Settings", stamp: model.pro.isPro)
            planClip
            morningClip
            paperClip
            headlinesClip
            if model.headlines.enabled {
                imageClip
            }
            generalClip
            commandClip
            filesClip
            if let error = model.lastError {
                PaperNotice(text: error)
            }
        }
        .frame(width: 560)
        .onAppear {
            model.headshotCount = InkwellPaths.headshotCount()
            model.refreshThemeLocks()
        }
    }

    // MARK: Plan

    private var planClip: some View {
        DeskClip(title: "Plan", tilt: .right, footer: model.pro.detail) {
            PaperRow(label: "Plan") {
                HStack(spacing: 8) {
                    if model.pro.isPro {
                        PaperStamp(text: "PRO").help(model.pro.planLabel)
                    }
                    Text(model.pro.planLabel)
                        .font(PaperType.serif(12))
                        .foregroundStyle(Paper.inkFaint)
                    if model.pro == .checking {
                        ProgressView().controlSize(.small)
                    }
                }
            }
            .accessibilityElement(children: .combine)
            HStack(spacing: 6) {
                Button {
                    model.onDeskAction?(nil)
                } label: {
                    LeaderLabel(title: model.pro == .free ? "Add a license key…" : "Manage Inkwell Pro…", key: "›")
                }
                .buttonStyle(LeaderButtonStyle())
                .accessibilityLabel(model.pro == .free ? "Add a license key" : "Manage Inkwell Pro")
            }
        }
    }

    // MARK: Morning

    private var morningClip: some View {
        DeskClip(title: "Morning", tilt: .left) {
            PaperRow(label: "Set the paper at", leader: true) {
                PaperChoice(value: String(format: "%d:00", model.hour), accessibility: "Set the paper at") {
                    Picker("Set the paper at", selection: Binding(get: { model.hour }, set: { model.setHour($0) })) {
                        ForEach(0..<24, id: \.self) { hour in
                            Text(String(format: "%d:00", hour)).tag(hour)
                        }
                    }
                }
            }
        }
    }

    // MARK: Paper

    private var paperClip: some View {
        DeskClip(title: "Paper", tilt: .right, footer: textureFooter) {
            PaperRow(label: "Notify when the paper arrives") {
                Toggle("Notify when the paper arrives", isOn: Binding(get: { model.notify }, set: { model.setNotify($0) }))
                    .toggleStyle(PaperToggleStyle())
                    .labelsHidden()
            }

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
        DeskClip(title: "Make headlines", tilt: .left, footer: "Inkwell Pro puts a photograph and an inspirational quote under the day's headline.") {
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
            tilt: .right,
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
        DeskClip(title: "General", tilt: .left, footer: model.loginItemError) {
            PaperRow(label: "Launch at login") {
                Toggle("Launch at login", isOn: Binding(get: { model.launchAtLogin }, set: { model.setLaunchAtLogin($0) }))
                    .toggleStyle(PaperToggleStyle())
                    .labelsHidden()
            }
        }
    }

    private var commandClip: some View {
        DeskClip(title: "Command", tilt: .right) {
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
        DeskClip(title: "The files", tilt: .left) {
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
