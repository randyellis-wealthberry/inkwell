import SwiftUI

/// What the setup probe found on this machine. Counts only; nothing else.
struct SetupInfo: Decodable {
    let claude: Int
    let codex: Int
    let opencode: Int
    let repos: Int
    let place: String
}

/// The first-run window: what Inkwell reads, the morning, the first paper, and
/// the optional Pro offer. Skippable at every step; the free paper is complete.
struct OnboardingView: View {
    let model: InkwellModel
    let onFinish: () -> Void
    let onOpenPro: () -> Void

    @State private var step = 0
    @State private var info: SetupInfo?
    @State private var building = false
    @State private var built = false
    @State private var openPaperAtEnd = false

    private let steps = 4

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            header
            Rectangle().fill(Paper.rule).frame(height: 1)
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    switch step {
                    case 0: sources
                    case 1: morning
                    case 2: firstPaper
                    default: proOffer
                    }
                }
                .padding(.horizontal, 28)
                .padding(.vertical, 22)
            }
            Rectangle().fill(Paper.rule).frame(height: 1)
            footer
        }
        .frame(width: 680, height: 620)
        .background(Paper.desk)
        .environment(\.colorScheme, .light)
        .onAppear {
            model.loadSetup { info = $0 }
            model.recordTelemetry("onboarding", ["step=1", "action=seen"])
        }
    }

    private var header: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text("Inkwell")
                .font(PaperType.plate(40))
                .foregroundStyle(Paper.ink)
            Spacer(minLength: 8)
            HStack(spacing: 6) {
                ForEach(0..<steps, id: \.self) { index in
                    Circle()
                        .fill(index == step ? Paper.ink : Paper.rule)
                        .frame(width: 6, height: 6)
                }
            }
            .accessibilityLabel("Step \(step + 1) of \(steps)")
            Button("Skip") { finish() }
                .buttonStyle(.plain)
                .font(PaperType.serif(12))
                .foregroundStyle(Paper.inkFaint)
                .accessibilityLabel("Skip setup")
        }
        .padding(.horizontal, 28)
        .padding(.top, 22)
        .padding(.bottom, 14)
    }

    // MARK: Step 1

    private var sources: some View {
        let place = info?.place ?? ""
        return VStack(alignment: .leading, spacing: 12) {
            Text("What Inkwell reads")
                .font(PaperType.serif(26, weight: .bold))
                .foregroundStyle(Paper.ink)
            Text("It sets a paper from what already happened on this machine. Nothing is posted.")
                .font(PaperType.serif(14).italic())
                .foregroundStyle(Paper.inkFaint)
                .fixedSize(horizontal: false, vertical: true)

            VStack(alignment: .leading, spacing: 0) {
                sourceRow("Claude Code", count: info?.claude, noun: "session")
                sourceRow("Codex", count: info?.codex, noun: "session")
                sourceRow("OpenCode", count: info?.opencode, noun: "record")
                sourceRow("Git", count: info?.repos, noun: "repo with commits", many: "repos with commits")
                sourceRow("Weather", text: place.isEmpty ? "Automatic" : place)
            }
            .padding(.top, 4)
        }
    }

    private func sourceRow(_ name: String, count: Int? = nil, noun: String = "", many: String? = nil, text: String? = nil) -> some View {
        let found = text != nil || (count ?? 0) > 0
        let detail: String = {
            if let text { return text }
            let n = count ?? 0
            guard n > 0 else { return "not found" }
            return "\(n) " + (n == 1 ? noun : (many ?? noun + "s"))
        }()
        return HStack(spacing: 10) {
            Image(systemName: found ? "checkmark.circle.fill" : "circle.dashed")
                .font(.system(size: 13))
                .foregroundStyle(found ? Color(red: 0x3F / 255, green: 0x6B / 255, blue: 0x2A / 255) : Paper.inkFaint)
            Text(name)
                .font(PaperType.serif(13, weight: .semibold))
                .foregroundStyle(Paper.ink)
            Spacer(minLength: 8)
            Text(detail)
                .font(PaperType.serif(12))
                .foregroundStyle(Paper.inkFaint)
        }
        .padding(.vertical, 7)
        .overlay(alignment: .bottom) { Rectangle().fill(Paper.rule.opacity(0.6)).frame(height: 1) }
    }

    // MARK: Step 2

    private var morning: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("The morning")
                .font(PaperType.serif(26, weight: .bold))
                .foregroundStyle(Paper.ink)
            Text("The paper is set before you wake. You can change any of this later.")
                .font(PaperType.serif(14).italic())
                .foregroundStyle(Paper.inkFaint)
                .fixedSize(horizontal: false, vertical: true)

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
                PaperRow(label: "Launch at login") {
                    Toggle("Launch at login", isOn: Binding(get: { model.launchAtLogin }, set: { model.setLaunchAtLogin($0) }))
                        .toggleStyle(PaperToggleStyle())
                        .labelsHidden()
                }
            }
        }
    }

    // MARK: Step 3

    private var firstPaper: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Your first paper")
                .font(PaperType.serif(26, weight: .bold))
                .foregroundStyle(Paper.ink)
            Text(built ? "It's ready. Open it at the end of setup, after the next step." : "It's being set while you finish setup.")
                .font(PaperType.serif(14).italic())
                .foregroundStyle(Paper.inkFaint)
                .fixedSize(horizontal: false, vertical: true)

            HStack(spacing: 10) {
                if building {
                    ProgressView().controlSize(.small)
                    Text("Setting your first paper…")
                        .font(PaperType.serif(12))
                        .foregroundStyle(Paper.inkFaint)
                } else if built {
                    InkActionButton(title: "Open the paper") {
                        openPaperAtEnd = true
                        go(to: 3)
                    }
                } else {
                    InkActionButton(title: "Set my first paper") { startFirstPaper() }
                        .disabled(model.cliURL == nil)
                    if model.cliURL == nil {
                        Text("The inkwell-daily command wasn't found. You can set it in Settings.")
                            .font(PaperType.serif(11.5).italic())
                            .foregroundStyle(Paper.stamp)
                    } else if let error = model.lastError {
                        Text(error)
                            .font(PaperType.serif(11.5).italic())
                            .foregroundStyle(Paper.stamp)
                            .lineLimit(3)
                    }
                }
                Spacer(minLength: 0)
            }
        }
    }

    // MARK: Step 4

    private var proOffer: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Put your apps in the paper.")
                .font(PaperType.serif(26, weight: .bold))
                .foregroundStyle(Paper.ink)
            Text("Inkwell Pro connects your apps: Gmail, Slack, Notion, Google Calendar, Basecamp and more from a library of 25+ integrations.")
                .font(PaperType.serif(14).italic())
                .foregroundStyle(Paper.inkFaint)
                .fixedSize(horizontal: false, vertical: true)

            VStack(alignment: .leading, spacing: 6) {
                benefit("25+ integrations in one library")
                benefit("Gmail, Slack, Notion, Google Calendar, Basecamp and more")
                benefit("A front-page photo every morning")
                benefit("Read-only. Nothing is posted.")
            }
            .padding(.vertical, 4)

            HStack(spacing: 12) {
                InkActionButton(title: "See Inkwell Pro") {
                    model.recordTelemetry("onboarding", ["step=4", "action=pro"])
                    model.markOnboarded()
                    if openPaperAtEnd { model.openPaper() }
                    onOpenPro()
                }
                Button("Continue with the free paper") {
                    model.recordTelemetry("onboarding", ["step=4", "action=skip"])
                    finish()
                }
                .buttonStyle(.plain)
                .font(PaperType.serif(12.5))
                .foregroundStyle(Paper.inkFaint)
            }
            .padding(.top, 4)

            Link(destination: URL(string: "https://buymeacoffee.com/randyellisk")!) {
                Label("Support the developer — Buy me a coffee", systemImage: "cup.and.saucer")
                    .font(PaperType.serif(11.5))
                    .foregroundStyle(Paper.inkFaint)
            }
            .buttonStyle(.plain)
            .padding(.top, 2)

            Text("The paper you just set is free forever. Pro is optional.")
                .font(PaperType.serif(11.5).italic())
                .foregroundStyle(Paper.inkFaint)
        }
    }

    private func benefit(_ text: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: "checkmark")
                .font(.system(size: 10, weight: .bold))
                .foregroundStyle(Paper.stamp)
            Text(text)
                .font(PaperType.serif(13))
                .foregroundStyle(Paper.inkSoft)
        }
    }

    private func startFirstPaper() {
        guard !building, !built, model.cliURL != nil else { return }
        building = true
        model.buildNow { ok in
            building = false
            built = ok
        }
    }

    // MARK: Footer

    private var footer: some View {
        HStack(spacing: 12) {
            if step > 0 {
                PlainRowButton("Back") { go(to: step - 1) }
            }
            Spacer(minLength: 0)
            if step < steps - 1 {
                InkActionButton(title: "Continue") { go(to: step + 1) }
            } else {
                InkActionButton(title: "Finish") { finish() }
            }
        }
        .padding(.horizontal, 28)
        .padding(.vertical, 14)
    }

    private func go(to next: Int) {
        let target = max(0, min(steps - 1, next))
        if step == 0 && target == 1 { startFirstPaper() }
        model.recordTelemetry("onboarding", ["step=\(step + 1)", "action=next"])
        step = target
        model.recordTelemetry("onboarding", ["step=\(step + 1)", "action=seen"])
    }

    private func finish() {
        if step < steps - 1 {
            model.recordTelemetry("onboarding", ["step=\(step + 1)", "action=skip"])
        }
        model.recordTelemetry("onboarding", ["step=4", "action=done"])
        model.markOnboarded()
        onFinish()
        if openPaperAtEnd { model.openPaper() }
    }
}
