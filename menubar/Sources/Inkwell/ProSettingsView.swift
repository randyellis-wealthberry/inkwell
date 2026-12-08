import AppKit
import InkwellCore
import SwiftUI

// The Pro page of the one Settings window: plan, licence, and a pointer to
// the paper's Integrations page, where every app is connected. It lives in
// the settings sidebar instead of a window of its own.

struct ProSettingsPage: View {
    let model: InkwellModel

    @State private var key = ""
    @State private var serviceURL: String
    @State private var changingKey = false
    @State private var confirmRemove = false
    @State private var showAdvanced = false

    init(model: InkwellModel) {
        self.model = model
        _serviceURL = State(initialValue: model.desk.proxyUrl)
    }

    private var trimmedKey: String { key.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            planClip

            if model.pro.isPro && !changingKey {
                integrationsClip
                licenseClip
            } else {
                if !model.pro.isPro {
                    pitchClip
                }
                keyClip
            }

            advancedClip
        }
        .onAppear {
            model.refreshPro()
            model.loadPlans()
        }
        .onChange(of: model.pro) { _, now in
            // A key the service accepted: the form goes back to the desks.
            if now.isPro { key = ""; changingKey = false }
        }
    }

    // MARK: The plan

    private var planClip: some View {
        DeskClip(title: "Your plan", footer: model.pro.detail) {
            HStack(spacing: 8) {
                if model.pro.isPro {
                    PaperStamp(text: "PRO").help(model.pro.planLabel)
                }
                Text(model.pro == .free ? "Inkwell" : model.pro.planLabel)
                    .font(PaperType.serif(15, weight: .semibold))
                    .foregroundStyle(Paper.ink)
                if model.pro == .checking {
                    ProgressView().controlSize(.small)
                }
                Spacer()
            }
            .accessibilityElement(children: .combine)
        }
    }

    // MARK: What Pro adds

    private var pitchClip: some View {
        DeskClip(title: "What Pro adds") {
            ForEach(ProDesk.all) { item in
                PaperRow(label: item.product, caption: item.persona + " — " + item.line) {}
                    .accessibilityElement(children: .combine)
            }
            PaperRow(label: "The integrations library", caption: "25+ apps you've connected, on one page.") {}
            PaperRow(label: "The front-page photo", caption: "A new picture every morning.") {}
            buyRows
            Link(destination: URL(string: "https://buymeacoffee.com/randyellisk")!) {
                Label("Support the developer — Buy me a coffee", systemImage: "cup.and.saucer")
                    .font(PaperType.serif(11.5))
                    .foregroundStyle(Paper.inkFaint)
            }
            .buttonStyle(.plain)
        }
    }

    @ViewBuilder
    private var buyRows: some View {
        if model.waitingForPurchase {
            PaperRow(label: "Waiting for your purchase to finish…") {
                HStack(spacing: 6) {
                    ProgressView().controlSize(.small)
                    PlainRowButton("Stop Waiting") { model.stopWaitingForPurchase() }
                }
            }
        } else if model.plans.isEmpty {
            HStack(spacing: 8) {
                InkActionButton(title: buyLabel == "Buy Pro:" ? "Buy Inkwell Pro" : String(buyLabel.dropLast()) + " Inkwell Pro", action: {})
                    .disabled(true)
                Text("Checkout opens soon.")
                    .font(PaperType.serif(11.5).italic())
                    .foregroundStyle(Paper.inkFaint)
            }
        } else {
            HStack(spacing: 8) {
                Text(buyLabel)
                    .font(PaperType.serif(12))
                    .foregroundStyle(Paper.inkFaint)
                ForEach(model.plans) { plan in
                    InkActionButton(title: plan.title) { model.buy(plan) }
                }
                Spacer()
            }
        }
        Text(model.deliveryReady
             ? "Checkout opens in your browser. When it's done, Pro turns on here by itself."
             : "Checkout opens in your browser. Your key comes in the receipt email; paste it below.")
            .font(PaperType.serif(11.5).italic())
            .foregroundStyle(Paper.inkFaint)
            .fixedSize(horizontal: false, vertical: true)
        if let note = model.purchaseNote {
            Text(note)
                .font(PaperType.serif(11.5))
                .foregroundStyle(Paper.ink)
                .fixedSize(horizontal: false, vertical: true)
        }
        if let error = model.purchaseError {
            Text(error)
                .font(PaperType.serif(11.5))
                .foregroundStyle(Paper.stamp)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var buyLabel: String {
        switch model.pro {
        case .expired: return "Renew:"
        case .upgrade: return "Upgrade:"
        default: return "Buy Pro:"
        }
    }

    // MARK: The key

    private var keyClip: some View {
        DeskClip(
            title: model.pro == .free ? "Already have a key?" : "License key",
            footer: "Your key is in the receipt email. It's kept on this Mac only, readable by you alone."
        ) {
            HStack(spacing: 8) {
                PaperField(prompt: "Paste your license key", text: $key, width: 250) {
                    activate()
                }
                InkActionButton(title: "Activate") { activate() }
                    .disabled(trimmedKey.isEmpty || model.pro == .checking)
                if changingKey {
                    PlainRowButton("Cancel") { key = ""; changingKey = false }
                }
                Spacer()
            }
        }
    }

    // MARK: The integrations

    // One list for every app, on the paper's Integrations page: the Pro window
    // keeps the plan, the key and the service, and points there for the rest.
    private var integrationsClip: some View {
        DeskClip(title: "Your integrations", footer: "Connect and Manage live on the paper's Integrations page.") {
            Text("Gmail, Slack, Notion, Google Calendar, Basecamp and every other app Inkwell can read sit on one page in the paper, marked with what's connected.")
                .font(PaperType.serif(13))
                .foregroundStyle(Paper.inkSoft)
                .fixedSize(horizontal: false, vertical: true)
            HStack {
                PlainRowButton("Open the integrations page") { model.onOpenIntegrations?() }
                Spacer()
            }
            if model.integrationsPage() == nil {
                Text("The page is set with the next edition.")
                    .font(PaperType.serif(11.5).italic())
                    .foregroundStyle(Paper.inkFaint)
            }
        }
    }

    // MARK: The license

    private var licenseClip: some View {
        DeskClip(title: "License") {
            PaperRow(label: "Key", caption: "Saved on this Mac") {}
                .accessibilityElement(children: .combine)
            HStack(spacing: 4) {
                PlainRowButton("Change Key…") { changingKey = true }
                PlainRowButton("Remove Key…", destructive: true) { confirmRemove = true }
                Spacer()
            }
        }
        .confirmationDialog("Remove the Pro key from this Mac?", isPresented: $confirmRemove) {
            Button("Remove Key", role: .destructive) { model.removeLicense() }
        } message: {
            Text("Your integrations stop printing until a key is added again. Keep your receipt email: it has the key.")
        }
    }

    // MARK: Advanced

    private var advancedClip: some View {
        DeskClip(title: "Advanced", footer: showAdvanced ? advancedFooter : nil) {
            HStack(spacing: 6) {
                Button {
                    withAnimation(.easeOut(duration: 0.12)) { showAdvanced.toggle() }
                } label: {
                    LeaderLabel(title: "Integrations service", key: showAdvanced ? "▾" : "›")
                }
                .buttonStyle(LeaderButtonStyle())
                .accessibilityLabel("Integrations service")
                .accessibilityHint("The service that checks the key and reads your integrations")
                .accessibilityValue(showAdvanced ? "Expanded" : "Collapsed")
            }
            if showAdvanced {
                HStack(spacing: 8) {
                    PaperField(prompt: "Integrations service", text: $serviceURL, width: 250)
                    PlainRowButton("Save") { model.setDeskService(serviceURL) }
                        .disabled(serviceURL.trimmingCharacters(in: .whitespaces) == model.desk.proxyUrl)
                    Spacer()
                }
            }
        }
    }

    private var advancedFooter: String {
        "The service that checks the key and reads your integrations. Leave it as it is unless Inkwell support asks you to change it."
    }

    private func activate() {
        guard !trimmedKey.isEmpty, model.pro != .checking else { return }
        model.activate(trimmedKey)
    }
}
