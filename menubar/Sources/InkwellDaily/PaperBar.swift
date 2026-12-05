import InkwellCore
import SwiftUI

/// The strip above the paper: pick a theme and font to preview them on the
/// page, then Apply Theme to keep them. Nothing is saved until you apply.
struct PaperBar: View {
    let model: InkwellModel

    var body: some View {
        HStack(spacing: 12) {
            Picker("Theme", selection: Binding(get: { model.draftTheme }, set: { model.previewTheme($0) })) {
                ForEach(InkwellTheme.all) { theme in
                    if let left = model.themeLocks[theme.id] {
                        Text("\(theme.name) · \(left) more \(left == 1 ? "morning" : "mornings")").tag(theme.id).selectionDisabled()
                    } else {
                        Text(theme.name).tag(theme.id)
                    }
                }
            }
            .fixedSize()

            Picker("Font", selection: Binding(get: { model.draftFont }, set: { model.previewFont($0) })) {
                ForEach(InkwellFont.all) { font in
                    Text(font.name).tag(font.id)
                }
            }
            .fixedSize()

            Picker("Style", selection: Binding(get: { model.draftLook }, set: { model.previewLook($0) })) {
                ForEach(PaperLook.all) { look in
                    Text(look.name).tag(look.id)
                }
            }
            .fixedSize()

            Spacer()

            ProBadge(status: model.pro)

            if model.isApplying {
                ProgressView().controlSize(.small)
                Text("Applying…").foregroundStyle(.secondary)
            } else if model.hasDraft {
                Text("Previewing").foregroundStyle(.secondary)
                Button("Revert") { model.revertDraft() }
            }

            Button {
                model.shareLatest()
            } label: {
                Label("Share", systemImage: "square.and.arrow.up")
            }

            Button("Apply Theme") { model.applyDraft() }
                .buttonStyle(.borderedProminent)
                .keyboardShortcut(.defaultAction)
                .disabled(!model.hasDraft || model.isApplying || model.isBuilding)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background(.bar)
    }
}

/// "PRO" when the desks service has accepted the key; a short warning when
/// the key is saved but not working; nothing on the free paper.
struct ProBadge: View {
    let status: ProStatus

    var body: some View {
        switch status {
        case .active:
            Text("PRO")
                .font(.caption.weight(.bold))
                .tracking(1)
                .padding(.horizontal, 7)
                .padding(.vertical, 2)
                .foregroundStyle(.white)
                .background(Capsule().fill(Color.accentColor))
                .help(status.planLabel)
                .accessibilityLabel("Inkwell Pro, " + status.planLabel)
        case .expired, .refused, .upgrade, .unverified:
            Label(status.planLabel, systemImage: "exclamationmark.triangle")
                .font(.caption)
                .foregroundStyle(.orange)
                .help(status.detail ?? "")
        case .free, .checking:
            EmptyView()
        }
    }
}
