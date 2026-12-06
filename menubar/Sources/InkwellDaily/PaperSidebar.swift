import InkwellCore
import SwiftUI

/// The paper's theme panel, down the left of the window: themes, fonts and
/// scenes as printed lists instead of a strip of pop-up menus, with Apply at
/// the foot. It folds to a narrow rail when the paper is what you want to
/// look at, and remembers that across windows.
struct PaperSidebar: View {
    let model: InkwellModel
    /// Told whenever the panel folds, so the window can give the width back.
    let onCollapsed: (Bool) -> Void

    @AppStorage("paperSidebarCollapsed") private var collapsed = false

    static let railWidth: CGFloat = 46
    static let panelWidth: CGFloat = 252

    static func width(collapsed: Bool) -> CGFloat {
        collapsed ? railWidth : panelWidth
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if collapsed {
                rail
            } else {
                panel
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(Paper.desk)
        .overlay(alignment: .trailing) {
            Rectangle().fill(Paper.rule).frame(width: 1)
        }
        .environment(\.colorScheme, .light)
        .onAppear { onCollapsed(collapsed) }
        .onChange(of: collapsed) { _, value in onCollapsed(value) }
    }

    // MARK: The open panel

    private var panel: some View {
        VStack(alignment: .leading, spacing: 0) {
            header
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    group("Theme") { themeRows }
                    group("Font") { fontRows }
                    group("Style") { styleRows }
                }
                .padding(.horizontal, 16)
                .padding(.top, 12)
                .padding(.bottom, 18)
            }
            footer
        }
    }

    private var header: some View {
        HStack(spacing: 8) {
            Text("The paper")
                .font(PaperType.mono(9.5, weight: .semibold))
                .tracking(1.1)
                .textCase(.uppercase)
                .foregroundStyle(Paper.inkFaint)
            Spacer(minLength: 4)
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .padding(.bottom, 10)
        .overlay(alignment: .bottom) {
            Rectangle().fill(Paper.rule.opacity(0.6)).frame(height: 1)
        }
    }

    private func group<Rows: View>(_ title: String, @ViewBuilder rows: () -> Rows) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(PaperType.mono(9.5, weight: .semibold))
                .tracking(1.1)
                .textCase(.uppercase)
                .foregroundStyle(Paper.inkFaint)
            Rectangle().fill(Paper.rule).frame(height: 1)
            VStack(alignment: .leading, spacing: 1) { rows() }
        }
    }

    // MARK: The lists

    private var themeRows: some View {
        ForEach(InkwellTheme.all) { theme in
            let locked = model.themeLocks[theme.id]
            row(
                title: theme.name,
                note: locked.map { "\($0) more \($0 == 1 ? "morning" : "mornings") to unlock" },
                selected: model.draftTheme == theme.id,
                enabled: locked == nil
            ) {
                model.previewTheme(theme.id)
            }
        }
    }

    private var fontRows: some View {
        ForEach(InkwellFont.all) { font in
            row(title: font.name, selected: model.draftFont == font.id) {
                model.previewFont(font.id)
            }
        }
    }

    private var styleRows: some View {
        ForEach(PaperLook.all) { look in
            row(title: look.name, selected: model.draftLook == look.id) {
                model.previewLook(look.id)
            }
        }
    }

    private func row(
        title: String,
        note: String? = nil,
        selected: Bool,
        enabled: Bool = true,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                SidebarMark(on: selected)
                    .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 1 }
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(PaperType.serif(12.5, weight: selected ? .semibold : .regular))
                        .foregroundStyle(enabled ? Paper.ink : Paper.inkFaint)
                    if let note {
                        Text(note)
                            .font(PaperType.serif(10.5).italic())
                            .foregroundStyle(Paper.inkFaint)
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(.vertical, 4)
            .padding(.horizontal, 6)
            .contentShape(Rectangle())
        }
        .buttonStyle(SidebarRowStyle(enabled: enabled))
        .disabled(!enabled)
        .accessibilityLabel(title)
        .accessibilityValue(selected ? "Selected" : (note ?? ""))
        .accessibilityHint(enabled ? "" : (note ?? "Not available yet"))
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    // MARK: The foot

    private var footer: some View {
        VStack(alignment: .leading, spacing: 10) {
            if model.isApplying {
                HStack(spacing: 6) {
                    ProgressView().controlSize(.small)
                    Text("Applying…")
                        .font(PaperType.serif(11).italic())
                        .foregroundStyle(Paper.inkFaint)
                }
            } else if model.hasDraft {
                HStack(spacing: 8) {
                    Text("Previewing")
                        .font(PaperType.serif(11).italic())
                        .foregroundStyle(Paper.inkFaint)
                    Spacer(minLength: 4)
                    Button("Revert") { model.revertDraft() }
                        .buttonStyle(.plain)
                        .font(PaperType.serif(11.5))
                        .foregroundStyle(Paper.inkSoft)
                }
            }

            InkActionButton(title: model.isApplying ? "Applying…" : "Apply theme") {
                model.applyDraft()
            }
            .disabled(!model.hasDraft || model.isApplying || model.isBuilding)

            HStack(spacing: 8) {
                Button {
                    model.shareLatest()
                } label: {
                    Label("Share card", systemImage: "square.and.arrow.up")
                        .font(PaperType.serif(11.5))
                        .foregroundStyle(Paper.inkSoft)
                }
                .buttonStyle(.plain)
                .help("Share a card of this edition")
                Spacer(minLength: 4)
                ProBadge(status: model.pro)
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .padding(.bottom, 14)
        .overlay(alignment: .top) {
            Rectangle().fill(Paper.rule.opacity(0.6)).frame(height: 1)
        }
    }

    // MARK: The folded rail

    // The rail is the tab's ground: the tab itself hangs off its trailing
    // edge (PaperPanelTab), so the rail stays empty.
    private var rail: some View {
        Color.clear
    }
}

/// The page tab on the theme panel's edge: a cream tab with a chevron that
/// points right to open and left to close. It rides the panel's trailing
/// edge, so it stays put while the panel slides.
struct PaperPanelTab: View {
    @AppStorage("paperSidebarCollapsed") private var collapsed = false
    @State private var hovering = false

    static let width: CGFloat = 44
    static let height: CGFloat = 96
    /// How much of the tab sits over the panel; the rest hangs over the paper.
    static let inset: CGFloat = 30

    var body: some View {
        Button(action: toggle) {
            label
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
        .animation(.easeOut(duration: 0.12), value: hovering)
        .accessibilityLabel(collapsed ? "Show the theme panel" : "Hide the theme panel")
    }

    private func toggle() {
        withAnimation(.easeOut(duration: 0.18)) { collapsed.toggle() }
    }

    private var label: some View {
        chevron
            .frame(width: Self.width, height: Self.height)
            .background(TabShape().fill(hovering ? Paper.pressed : Paper.ground))
            .overlay(TabShape().stroke(Paper.rule, lineWidth: 1))
            .contentShape(TabShape())
    }

    private var chevron: some View {
        Image(systemName: "chevron.right")
            .font(.system(size: 14, weight: .semibold))
            .foregroundStyle(Paper.ink)
            .rotationEffect(.degrees(collapsed ? 0 : 180))
            .animation(.easeOut(duration: 0.18), value: collapsed)
    }
}

/// A page tab: square at the panel, rounded on the two outward corners.
struct TabShape: Shape {
    var radius: CGFloat = 10

    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX - radius, y: rect.minY))
        path.addQuadCurve(
            to: CGPoint(x: rect.maxX, y: rect.minY + radius),
            control: CGPoint(x: rect.maxX, y: rect.minY)
        )
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - radius))
        path.addQuadCurve(
            to: CGPoint(x: rect.maxX - radius, y: rect.maxY),
            control: CGPoint(x: rect.maxX, y: rect.maxY)
        )
        path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
        path.closeSubpath()
        return path
    }
}

/// The printed bullet beside a choice: hollow when off, inked when on.
private struct SidebarMark: View {
    let on: Bool

    var body: some View {
        Rectangle()
            .fill(on ? Paper.ink : Color.clear)
            .overlay(Rectangle().strokeBorder(Paper.rule, lineWidth: 1))
            .frame(width: 6, height: 6)
    }
}

/// A row on the theme panel: quiet until hovered, pressed-flat when picked.
private struct SidebarRowStyle: ButtonStyle {
    let enabled: Bool

    func makeBody(configuration: Configuration) -> some View {
        Row(configuration: configuration, enabled: enabled)
    }

    private struct Row: View {
        let configuration: ButtonStyleConfiguration
        let enabled: Bool
        @State private var hovering = false

        var body: some View {
            configuration.label
                .background(
                    RoundedRectangle(cornerRadius: 3, style: .continuous)
                        .fill(hovering && enabled ? Paper.pressed : Color.clear)
                )
                .opacity(configuration.isPressed ? 0.7 : 1)
                .onHover { hovering = $0 }
        }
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
