import AppKit
import InkwellCore
import SwiftUI

/// The Pro window. A reader without Pro sees what it adds and where to put
/// a key; a reader with Pro sees their five desks and connects each one.
/// The desks service's address sits under Advanced: a customer never needs it.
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
        Form {
            if let request {
                Section {
                    Label(request.instruction, systemImage: "arrow.turn.down.right")
                }
            }

            statusSection

            if model.pro.isPro && !changingKey {
                desksSection
                paperSection
                licenseSection
            } else {
                if !model.pro.isPro { pitchSection }
                keySection
            }

            advancedSection
        }
        .formStyle(.grouped)
        .frame(width: 520, height: 540)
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

    // MARK: Sections

    private var statusSection: some View {
        Section {
            HStack(spacing: 10) {
                ProBadge(status: model.pro)
                Text(model.pro == .free ? "Inkwell" : model.pro.planLabel)
                    .font(.headline)
                if model.pro == .checking { ProgressView().controlSize(.small) }
                Spacer()
            }
            if let detail = model.pro.detail {
                Text(detail)
                    .font(.callout)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var pitchSection: some View {
        Section("What Pro adds") {
            ForEach(ProDesk.all) { item in
                LabeledContent {
                    Text(item.line).foregroundStyle(.secondary)
                } label: {
                    Text(item.persona)
                    Text(item.product)
                }
            }
            LabeledContent("The integrations library") {
                Text("Every app you've connected, on one page.").foregroundStyle(.secondary)
            }
            LabeledContent("The front-page photo") {
                Text("A new picture every morning.").foregroundStyle(.secondary)
            }
            buyRow
        }
    }

    @ViewBuilder
    private var buyRow: some View {
        if model.waitingForPurchase {
            HStack {
                ProgressView().controlSize(.small)
                Text("Waiting for your purchase to finish…")
                Spacer()
                Button("Stop Waiting") { model.stopWaitingForPurchase() }
            }
            Text("Finish the checkout in your browser. Pro turns on here by itself; the key is also in your receipt email.")
                .font(.caption)
                .foregroundStyle(.secondary)
        } else if model.plans.isEmpty {
            HStack {
                Button(buyLabel == "Buy Pro:" ? "Buy Inkwell Pro" : String(buyLabel.dropLast()) + " Inkwell Pro") {}
                    .disabled(true)
                Text("Checkout opens soon.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        } else {
            HStack {
                Text(buyLabel)
                ForEach(model.plans) { plan in
                    Button(plan.title) { model.buy(plan) }
                        .buttonStyle(.borderedProminent)
                }
                Spacer()
            }
            Text(model.deliveryReady
                 ? "Checkout opens in your browser. When it's done, Pro turns on here by itself."
                 : "Checkout opens in your browser. Your key comes in the receipt email; paste it below.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        if let note = model.purchaseNote {
            Text(note).font(.caption).foregroundStyle(.primary)
        }
        if let error = model.purchaseError {
            Text(error).font(.caption).foregroundStyle(.red)
        }
    }

    private var buyLabel: String {
        switch model.pro {
        case .expired: return "Renew:"
        case .upgrade: return "Upgrade:"
        default: return "Buy Pro:"
        }
    }

    private var keySection: some View {
        Section(model.pro == .free ? "Already have a key?" : "License key") {
            TextField("Paste your license key", text: $key)
                .textFieldStyle(.roundedBorder)
                .onSubmit { activate() }
            HStack {
                Button("Activate") { activate() }
                    .buttonStyle(.borderedProminent)
                    .disabled(trimmedKey.isEmpty || model.pro == .checking)
                if changingKey {
                    Button("Cancel") { key = ""; changingKey = false }
                }
                Spacer()
            }
            Text("Your key is in the receipt email. It's kept on this Mac only, readable by you alone.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
    }

    private var desksSection: some View {
        Section("Your desks") {
            ForEach(ProDesk.all) { item in
                deskRow(item)
            }
            Text("Connect opens a read-only sign-in in your browser. Nothing is posted.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
    }

    private func deskRow(_ item: ProDesk) -> some View {
        let status = model.deskStatus[item.id]
        let connected = status?.connected ?? false
        let busy = model.connectingDesk == item.id
        return VStack(alignment: .leading, spacing: 4) {
            HStack {
                VStack(alignment: .leading, spacing: 1) {
                    Text(item.product).fontWeight(request?.desk == item.id ? .semibold : .regular)
                    Text(item.persona).font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                if busy { ProgressView().controlSize(.small) }
                Text(status.map { $0.label(for: item.product) } ?? "Checking…")
                    .foregroundStyle(connected ? Color.green : Color.secondary)
                Button(connected ? "Reconnect" : "Connect") { model.connectDesk(item.id) }
                    .disabled(model.connectingDesk != nil)
            }
            if let error = status?.error, !connected {
                Text(error).font(.caption).foregroundStyle(.red)
            }
        }
    }

    private var paperSection: some View {
        Section {
            HStack {
                Button("Set Today's Paper Again") { model.resetLatest() }
                    .disabled(model.isBuilding)
                if model.isBuilding { ProgressView().controlSize(.small) }
                Spacer()
            }
            Text("A desk you've just connected prints on the next paper.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
    }

    private var licenseSection: some View {
        Section("License") {
            LabeledContent("Key", value: "Saved on this Mac")
            HStack {
                Button("Change Key…") { changingKey = true }
                Button("Remove Key…", role: .destructive) { confirmRemove = true }
                Spacer()
            }
        }
        .confirmationDialog("Remove the Pro key from this Mac?", isPresented: $confirmRemove) {
            Button("Remove Key", role: .destructive) { model.removeLicense() }
        } message: {
            Text("The desks stop printing until a key is added again. Keep your receipt email: it has the key.")
        }
    }

    private var advancedSection: some View {
        Section {
            DisclosureGroup("Advanced", isExpanded: $showAdvanced) {
                TextField("Desks service", text: $serviceURL)
                    .textFieldStyle(.roundedBorder)
                HStack {
                    Button("Save") { model.setDeskService(serviceURL) }
                        .disabled(serviceURL.trimmingCharacters(in: .whitespaces) == model.desk.proxyUrl)
                    Spacer()
                }
                Text("The service that checks the key and reads the desks. Leave it as it is unless Inkwell support asks you to change it.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private func activate() {
        guard !trimmedKey.isEmpty, model.pro != .checking else { return }
        model.activate(trimmedKey)
    }
}
