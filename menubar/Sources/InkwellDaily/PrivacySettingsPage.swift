import SwiftUI

/// The Privacy page: the anonymous performance data opt-in, and the disclosure
/// it is consented under. Off by default; nothing is sent until the reader
/// turns it on and accepts.
struct PrivacySettingsPage: View {
    let model: InkwellModel
    @State private var showingDisclosure = false

    private var caption: String {
        model.telemetryEnabled
            ? "On. Sent at most once a day. No content, no identifiers."
            : "Off by default. No content, no identifiers."
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            DeskClip(title: "Anonymous performance data") {
                PaperRow(label: "Share anonymous performance data", caption: caption) {
                    Toggle("Share anonymous performance data", isOn: Binding(
                        get: { model.telemetryEnabled },
                        set: { value in
                            if value { showingDisclosure = true }
                            else { model.setTelemetry(false) }
                        }
                    ))
                    .toggleStyle(PaperToggleStyle())
                    .labelsHidden()
                }
                HStack(spacing: 6) {
                    Button {
                        showingDisclosure = true
                    } label: {
                        LeaderLabel(title: "What's shared…", key: "›")
                    }
                    .buttonStyle(LeaderButtonStyle())
                    .accessibilityLabel("What's shared")
                    Spacer(minLength: 0)
                }
                Text("A small, anonymous summary of how the app runs: app and OS version, build success and duration, settings pages, theme, Pro state and integration names. No prompts, files, mail, keys, location or identifier.")
                    .font(PaperType.serif(11.5).italic())
                    .foregroundStyle(Paper.inkFaint)
                    .fixedSize(horizontal: false, vertical: true)
            }

            DeskClip(title: "The paper stays yours") {
                Text("Inkwell reads your agent logs and git locally. Pro integrations are read-only. This setting only decides whether the anonymous performance summary above leaves the machine.")
                    .font(PaperType.serif(12.5))
                    .foregroundStyle(Paper.inkSoft)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .sheet(isPresented: $showingDisclosure) {
            TelemetryDisclosureSheet(
                on: model.telemetryEnabled,
                enable: {
                    model.setTelemetry(true)
                    showingDisclosure = false
                },
            )
        }
    }
}

/// The disclosure, shown before the opt-in and readable at any time after.
struct TelemetryDisclosureSheet: View {
    let on: Bool
    let enable: () -> Void
    @Environment(\.dismiss) private var dismiss

    private let sections: [(String, String)] = [
        ("What we collect", "App version, build channel, operating system and processor architecture. Whether a build or morning run succeeded, failed or was skipped, and how long it took, rounded to the nearest second. Which Settings page you opened, which theme you chose, and whether Pro is free, active, expired, refused or unverified. Which integrations are connected — Gmail, Slack, Notion, Google Calendar, Basecamp — by name only. The date of each event, to the day."),
        ("What we never collect", "Prompts, messages, mail, calendar events, pages, files, commit messages or repository names. File paths, folder names, machine name, user name or email address. Your licence key, API keys or any account credentials. Your location, IP address, advertising identifier or any persistent identifier. There is no install ID and no cookie, so the data cannot be tied back to you or your machine."),
        ("Why we collect it", "To see which platforms fail, which features are used, and where the app is slow — so we fix the failures that matter instead of guessing."),
        ("How it is sent", "Events are queued on your machine, sent at most once a day over HTTPS in a payload under 1 KB, and deleted from the queue after seven days whether or not they were sent. Nothing is sent while the setting is off. Turning it off stops collection immediately and clears the queue."),
        ("How long we keep it", "Aggregate counts are kept for up to 12 months. Because the data contains no identifier, we cannot retrieve or delete an individual record; turning the setting off stops all future collection."),
        ("Your choices", "Turning this on is your consent. You can withdraw it at any time in Settings or with `inkwell-daily telemetry off`. `inkwell-daily telemetry show` prints the exact payload before it leaves your machine."),
        ("Legal", "We do not sell, rent, trade or share this data with advertisers or data brokers. It is processed by our hosting provider only to receive and count events, under a data-processing agreement. If you are in the EEA or UK, our legal basis is your consent (GDPR Article 6(1)(a)), which you may withdraw at any time. If you are in California, we do not sell or share personal information as defined by the CCPA/CPRA. The data is not used for profiling, automated decision-making or advertising. The service is not directed at children under 13. We may update this disclosure; material changes will be shown in the app and require you to opt in again. Questions or requests: open an issue at github.com/randyellis-wealthberry/inkwell-daily, or use the contact in the About panel.")
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Anonymous performance data")
                .font(PaperType.plate(30))
                .foregroundStyle(Paper.ink)
            Text("Disclosure version 1.0 · effective 7 December 2026")
                .font(PaperType.mono(9.5))
                .tracking(1)
                .textCase(.uppercase)
                .foregroundStyle(Paper.inkFaint)
                .padding(.top, 4)
                .padding(.bottom, 12)
            Rectangle().fill(Paper.rule).frame(height: 1)

            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    ForEach(sections, id: \.0) { section in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(section.0)
                                .font(PaperType.mono(9.5, weight: .semibold))
                                .tracking(1.1)
                                .textCase(.uppercase)
                                .foregroundStyle(Paper.inkFaint)
                            Text(section.1)
                                .font(PaperType.serif(12.5))
                                .foregroundStyle(Paper.inkSoft)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                .padding(.vertical, 14)
            }

            Rectangle().fill(Paper.rule).frame(height: 1)
            HStack(spacing: 12) {
                if !on {
                    InkActionButton(title: "Turn on anonymous data") {
                        enable()
                        dismiss()
                    }
                }
                Spacer(minLength: 8)
                PlainRowButton(on ? "Close" : "Not now") { dismiss() }
            }
            .padding(.top, 12)
        }
        .padding(20)
        .frame(width: 580, height: 620)
        .background(Paper.desk)
        .environment(\.colorScheme, .light)
    }
}
