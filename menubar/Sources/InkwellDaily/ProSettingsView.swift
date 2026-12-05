import AppKit
import InkwellCore
import SwiftUI

// The Pro window, set as clippings on the paste desk (see PaperSettingsKit).
// A reader without Pro sees what it adds and where to put a key; a reader
// with Pro sees their five desks and connects each one. The desks service's
// address sits under Advanced: a customer never needs it.

struct ProSettingsView: View {
    let model: InkwellModel
    /// Set when a link in the paper opened this window for one desk.
    let request: DeskRequest?

    @State private var key = ""
    @State private var serviceURL: String
    @State private var changingKey = false
    @State private var confirmRemove = false
    @State private var showAdvanced = false

    init(model: InkwellModel, request: DeskRequest?) {
        self.model = model
        self.request = request
        _serviceURL = State(initialValue: model.desk.proxyUrl)
    }

    private var trimmedKey: String { key.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        PasteDesk {
            PasteMasthead(kicker: "Inkwell Pro", stamp: model.pro.isPro)
            if let request {
                DeskClip(title: "This desk", tilt: .right) {
                    Text(request.instruction)
                        .font(PaperType.serif(13))
                        .foregroundStyle(Paper.ink)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            planClip

            if model.pro.isPro && !changingKey {
                desksClip
                paperClip
                licenseClip
            } else {
                if !model.pro.isPro {
                    pitchClip
                }
                keyClip
            }

            advancedClip
        }
        .frame(width: 560)
        .onAppear {
            model.refreshPro()
            model.refreshDesks()
            model.loadPlans()
        }
        .onChange(of: model.pro) { _, now in
            // A key the service accepted: the form goes back to the desks.
            if now.isPro { key = ""; changingKey = false }
        }
    }

    // MARK: The plan

    private var planClip: some View {
        DeskClip(title: "Your plan", tilt: .left, footer: model.pro.detail) {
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
        DeskClip(title: "What Pro adds", tilt: .right) {
            ForEach(ProDesk.all) { item in
                PaperRow(label: item.product, caption: item.persona + " — " + item.line) {}
                    .accessibilityElement(children: .combine)
            }
            PaperRow(label: "The integrations library", caption: "Every app you've connected, on one page.") {}
            PaperRow(label: "The front-page photo", caption: "A new picture every morning.") {}
            buyRows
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
            tilt: .left,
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

    // MARK: The desks

    private var desksClip: some View {
        DeskClip(title: "Your desks", tilt: .right, footer: "Connect opens a read-only sign-in in your browser. Nothing is posted.") {
            ForEach(ProDesk.all) { item in
                deskRow(item)
            }
        }
    }

    private func deskRow(_ item: ProDesk) -> some View {
        let status = model.deskStatus[item.id]
        let connected = status?.connected ?? false
        let busy = model.connectingDesk == item.id
        return VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.product)
                        .font(PaperType.serif(13, weight: request?.desk == item.id ? .semibold : .regular))
                        .foregroundStyle(Paper.ink)
                    Text(item.persona)
                        .font(PaperType.serif(11).italic())
                        .foregroundStyle(Paper.inkFaint)
                }
                Spacer(minLength: 12)
                if busy { ProgressView().controlSize(.small) }
                Text(status.map { $0.label(for: item.product) } ?? "Checking…")
                    .font(PaperType.serif(12))
                    .foregroundStyle(connected ? Paper.inkSoft : Paper.inkFaint)
                PlainRowButton(connected ? "Reconnect" : "Connect") { model.connectDesk(item.id) }
                    .disabled(model.connectingDesk != nil)
            }
            if let error = status?.error, !connected {
                Text(error)
                    .font(PaperType.serif(11))
                    .foregroundStyle(Paper.stamp)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    // MARK: The paper

    private var paperClip: some View {
        DeskClip(title: "The paper", tilt: .left, footer: "A desk you've just connected prints on the next paper.") {
            PaperRow(label: "Set today's paper again", caption: resetCaption) {
                HStack(spacing: 6) {
                    if model.isBuilding { ProgressView().controlSize(.small) }
                    PlainRowButton("Reset") { model.resetLatest() }
                        .disabled(model.isBuilding)
                }
            }
        }
    }

    private var resetCaption: String {
        model.isBuilding ? "Resetting the paper…" : "Prints the newest edition with every desk you've connected"
    }

    // MARK: The license

    private var licenseClip: some View {
        DeskClip(title: "License", tilt: .right) {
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
            Text("The desks stop printing until a key is added again. Keep your receipt email: it has the key.")
        }
    }

    // MARK: Advanced

    private var advancedClip: some View {
        DeskClip(title: "Advanced", tilt: .left, footer: showAdvanced ? advancedFooter : nil) {
            HStack(spacing: 6) {
                Button {
                    withAnimation(.easeOut(duration: 0.12)) { showAdvanced.toggle() }
                } label: {
                    LeaderLabel(title: "Desks service", key: showAdvanced ? "▾" : "›")
                }
                .buttonStyle(LeaderButtonStyle())
                .accessibilityLabel("Desks service")
                .accessibilityHint("The service that checks the key and reads the desks")
                .accessibilityValue(showAdvanced ? "Expanded" : "Collapsed")
            }
            if showAdvanced {
                HStack(spacing: 8) {
                    PaperField(prompt: "Desks service", text: $serviceURL, width: 250)
                    PlainRowButton("Save") { model.setDeskService(serviceURL) }
                        .disabled(serviceURL.trimmingCharacters(in: .whitespaces) == model.desk.proxyUrl)
                    Spacer()
                }
            }
        }
    }

    private var advancedFooter: String {
        "The service that checks the key and reads the desks. Leave it as it is unless Inkwell support asks you to change it."
    }

    private func activate() {
        guard !trimmedKey.isEmpty, model.pro != .checking else { return }
        model.activate(trimmedKey)
    }
}
