import SwiftUI

// The settings windows, set as clippings on the paste desk ("The Paste-up").
// The same newsprint, ink and type as the front-page panel (Paper and
// PaperType live in InkwellPanel.swift); a section is its own lifted paper
// block on the light paste desk, and the rows keep the system's switches,
// pickers and fields so the settings still behave like settings. Both windows
// are print in light and dark appearance alike, so their roots force the
// light scheme and their windows the light (aqua) appearance.

// MARK: - Desk tokens (MASTER.md, "the paste desk")

extension Paper {
    /// The paste desk: the paper's own pressed tone, so the whole window is
    /// light print and the clippings lift off it on shadow alone.
    static let desk = pressed
    /// A quieter label for the desk, should one ever be printed there:
    /// 4.7:1 on the desk.
    static let deskLabel = inkFaint
    /// A filled-in form box on the sheet: a whisker brighter than the ground.
    static let field = Color(red: 0.996, green: 0.99, blue: 0.965)                    // #fefbf2
    /// A form box's outline: 3.2:1 on the paper, 3.6:1 on the field, so the
    /// box reads as an input (a hairline rule is only 2.3:1).
    static let fieldRule = Color(red: 0x8A / 255, green: 0x85 / 255, blue: 0x77 / 255) // #8a8577
    /// The lift shadows of a clipping (MASTER.md, "Elevation"): soft, so they
    /// read as paper thickness on the light desk, never as a drop shadow.
    static let lift = Color.black.opacity(0.20)
    static let liftSoft = Color.black.opacity(0.10)
}

/// How a clip lies on the desk: a whisker off square, never more.
enum ClipTilt {
    case none
    case left    // −0.3°
    case right   // +0.3°
    /// The masthead clip, a touch further off square than the sections.
    case masthead  // −0.35°
}

// MARK: - The desk

/// A settings page: the desk, the clippings on it, nothing else. Forces the
/// light scheme, because print is print in both appearances.
struct PasteDesk<Content: View>: View {
    @ViewBuilder var content: () -> Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) { content() }
                .padding(.horizontal, 14)
                .padding(.top, 12)
                .padding(.bottom, 20)
        }
        .background(Paper.desk)
        .environment(\.colorScheme, .light)
    }
}

// MARK: - The clippings

/// The first clip: the broadsheet masthead — the blackletter nameplate in
/// ink, a thick–thin rule under it, the topic and dateline, and Pro as a
/// rubber stamp instead of a band or a chip.
struct PasteMasthead: View {
    /// The window's topic, as a dateline label: "Settings", "Inkwell Pro".
    let kicker: String
    /// The PRO rubber stamp, when the reader is Pro.
    var stamp = false

    var body: some View {
        DeskClip(title: "", tilt: .masthead) {
            VStack(alignment: .leading, spacing: 0) {
                Text("Inkwell")
                    .font(PaperType.plate(40))
                    .foregroundStyle(Paper.ink)
                    .frame(maxWidth: .infinity, alignment: .center)
                    .padding(.leading, 30)
                    .padding(.trailing, 30)
                    .padding(.top, 2)
                    .overlay(alignment: .topTrailing) {
                        if stamp {
                            RubberStamp(text: "PRO")
                                .accessibilityLabel("Inkwell Pro")
                                .padding(.top, -2)
                        }
                    }
                    .accessibilityAddTraits(.isHeader)
                DoubleRule().padding(.top, 10)
                HStack(spacing: 8) {
                    Text(kicker)
                    Spacer(minLength: 4)
                    Text(dateline)
                }
                .font(PaperType.mono(9.5))
                .tracking(1)
                .textCase(.uppercase)
                .foregroundStyle(Paper.inkFaint)
                .padding(.top, 7)
            }
            .padding(.horizontal, 2)
        }
    }

    private var dateline: String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "EEE · MMM d, yyyy"
        return formatter.string(from: Date())
    }
}

/// The masthead's rule: a thick line and a thin, a breath apart.
struct DoubleRule: View {
    var body: some View {
        VStack(spacing: 2.5) {
            Rectangle().fill(Paper.ink).frame(height: 2)
            Rectangle().fill(Paper.ink).frame(height: 0.75)
        }
    }
}

/// A rubber stamp: red border, mono caps, set a whisker off square.
struct RubberStamp: View {
    let text: String
    var small = false
    var angle: Double = -2.5

    var body: some View {
        Text(text)
            .font(PaperType.mono(small ? 7.5 : 9, weight: .bold))
            .tracking(1.4)
            .foregroundStyle(Paper.stamp)
            .padding(.horizontal, small ? 5 : 7)
            .padding(.vertical, small ? 3 : 4)
            .overlay(Rectangle().strokeBorder(Paper.stamp, lineWidth: small ? 1 : 1.5))
            .rotationEffect(.degrees(angle))
    }
}

/// One section: a paper block lifted off the desk, its printed header a mono
/// kicker over a hairline, its rows inside, an optional italic note under.
struct DeskClip<Content: View>: View {
    let title: String
    var tilt: ClipTilt = .none
    var footer: String? = nil
    @ViewBuilder var content: () -> Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if !title.isEmpty {
                Text(title)
                    .font(PaperType.mono(9.5, weight: .semibold))
                    .tracking(1.1)
                    .textCase(.uppercase)
                    .foregroundStyle(Paper.inkFaint)
                    .accessibilityAddTraits(.isHeader)
                Rectangle().fill(Paper.rule).frame(height: 1).padding(.top, 5)
            }
            VStack(alignment: .leading, spacing: 10) { content() }
                .padding(.top, title.isEmpty ? 0 : 11)
            if let footer {
                Text(footer)
                    .font(PaperType.serif(11.5).italic())
                    .foregroundStyle(Paper.inkFaint)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 9)
            }
        }
        .padding(.horizontal, 14)
        .padding(.top, title.isEmpty ? 0 : 12)
        .padding(.bottom, 13)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: 4, style: .continuous)
                .fill(Paper.ground)
                .shadow(color: Paper.lift, radius: 8, x: 0, y: 3)
                .shadow(color: Paper.liftSoft, radius: 2, x: 0, y: 1)
        )
        .rotationEffect(.degrees(angle))
        .accessibilityElement(children: .contain)
    }

    private var angle: Double {
        switch tilt {
        case .none: return 0
        case .left: return -0.3
        case .right: return 0.3
        case .masthead: return -0.35
        }
    }
}

// MARK: - Rows

/// A settings row: the setting's name on the left, its control on the right,
/// an optional note under the name. With `leader`, a dot leader runs from
/// the name to the control, so a printed choice reads like an index entry.
struct PaperRow<Control: View>: View {
    let label: String
    var caption: String? = nil
    /// A failing state's note prints in the stamp red.
    var captionColor: Color = Paper.inkFaint
    var leader = false
    @ViewBuilder var control: () -> Control

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            VStack(alignment: .leading, spacing: 3) {
                Text(label)
                    .font(PaperType.serif(13))
                    .foregroundStyle(Paper.ink)
                if let caption {
                    Text(caption)
                        .font(PaperType.serif(11).italic())
                        .foregroundStyle(captionColor)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            if leader {
                DotLeader()
                    .frame(maxWidth: .infinity)
                    .frame(height: 1)
            } else {
                Spacer(minLength: 12)
            }
            control()
        }
    }
}

/// A paper switch: an ink track when on, a ruled pressed-paper track when
/// off. Replaces the stock green control; Toggle semantics (and VoiceOver's
/// switch state) stay intact through the accessibility representation.
struct PaperToggleStyle: ToggleStyle {
    func makeBody(configuration: Configuration) -> some View {
        PaperSwitch(configuration: configuration)
    }

    private struct PaperSwitch: View {
        let configuration: ToggleStyleConfiguration
        // Reduce Motion: the knob jumps and the track changes colour, no slide.
        @Environment(\.accessibilityReduceMotion) private var reduceMotion

        var body: some View {
            Button {
                configuration.isOn.toggle()
            } label: {
                Capsule()
                    .fill(configuration.isOn ? Paper.ink : Paper.pressed)
                    .overlay(Capsule().strokeBorder(configuration.isOn ? Color.clear : Paper.rule, lineWidth: 1))
                    .frame(width: 37, height: 21)
                    .overlay(alignment: configuration.isOn ? .trailing : .leading) {
                        Circle()
                            .fill(configuration.isOn ? Paper.ground : Paper.inkSoft)
                            .frame(width: 17, height: 17)
                            .padding(.horizontal, 2)
                            .shadow(color: Color.black.opacity(0.18), radius: 1.5, y: 0.5)
                    }
            }
            .buttonStyle(.plain)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.12), value: configuration.isOn)
            .accessibilityRepresentation {
                Toggle(isOn: configuration.$isOn) { configuration.label }
            }
        }
    }
}

// MARK: - Controls

/// A bordered stamp: the PRO mark, plan states, anything the paper stamps.
struct PaperStamp: View {
    let text: String
    /// The stamp as it sits on the ink band.
    var onInk = false

    var body: some View {
        Text(text)
            .font(PaperType.mono(9, weight: .bold))
            .tracking(1.3)
            .foregroundStyle(onInk ? Paper.stampOnInk : Paper.stamp)
            .padding(.horizontal, 5)
            .padding(.vertical, 2)
            .overlay(RoundedRectangle(cornerRadius: 2).strokeBorder(onInk ? Paper.stampOnInk : Paper.stamp, lineWidth: 1))
    }
}

/// A filled-in form box: a plain field on the paper's brighter ground.
struct PaperField: View {
    var prompt: String
    @Binding var text: String
    var width: CGFloat = 200
    var onSubmit: (() -> Void)? = nil

    var body: some View {
        TextField(prompt, text: $text, onEditingChanged: { _ in }, onCommit: { onSubmit?() })
            .textFieldStyle(.plain)
            .font(PaperType.serif(13))
            .foregroundStyle(Paper.ink)
            .padding(.horizontal, 8)
            .padding(.vertical, 6)
            .frame(width: width)
            .background(RoundedRectangle(cornerRadius: 5, style: .continuous).fill(Paper.field))
            .overlay(RoundedRectangle(cornerRadius: 5, style: .continuous).strokeBorder(Paper.fieldRule, lineWidth: 1))
            .multilineTextAlignment(.leading)
    }
}

/// The one ink-filled button, small: the row's main action.
struct InkActionButton: View {
    let title: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
        }
        .buttonStyle(InkButtonStyle())
    }
}

/// Ink fill that darkens on hover and presses down on click (120 ms).
struct InkButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        InkButtonBody(configuration: configuration)
    }

    private struct InkButtonBody: View {
        let configuration: ButtonStyleConfiguration
        @Environment(\.isEnabled) private var isEnabled
        @State private var hovering = false

        var body: some View {
            configuration.label
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(Paper.ground)
                .padding(.horizontal, 12)
                .padding(.vertical, 7)
                .background(RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .fill(Paper.ink.opacity(configuration.isPressed ? 0.78 : (hovering ? 0.88 : 1))))
                .opacity(isEnabled ? 1 : 0.4)
                .onHover { hovering = $0 }
                .animation(.easeOut(duration: 0.12), value: hovering)
        }
    }
}

/// A quiet text button that darkens on hover and presses into the paper.
struct PlainRowButton: View {
    let title: String
    /// Warns in the stamp red instead of the ink.
    var destructive = false
    let action: () -> Void

    init(_ title: String, destructive: Bool = false, action: @escaping () -> Void) {
        self.title = title
        self.destructive = destructive
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Text(title)
        }
        .buttonStyle(PlainRowButtonStyle(destructive: destructive))
    }
}

/// Serif text that presses into the paper on hover and click (120 ms).
struct PlainRowButtonStyle: ButtonStyle {
    var destructive = false

    func makeBody(configuration: Configuration) -> some View {
        PlainRowButtonBody(configuration: configuration, destructive: destructive)
    }

    private struct PlainRowButtonBody: View {
        let configuration: ButtonStyleConfiguration
        let destructive: Bool
        @State private var hovering = false

        var body: some View {
            configuration.label
                .font(PaperType.serif(12.5, weight: .medium))
                .foregroundStyle(destructive ? Paper.stamp : (hovering ? Paper.ink : Paper.inkSoft))
                .padding(.horizontal, 8)
                .padding(.vertical, 5)
                .background(RoundedRectangle(cornerRadius: 5, style: .continuous)
                    .fill(Paper.pressed.opacity(hovering || configuration.isPressed ? 0.75 : 0)))
                .contentShape(Rectangle())
                .onHover { hovering = $0 }
                .animation(.easeOut(duration: 0.12), value: hovering)
        }
    }
}

/// A printed choice: the current value with a small caret, pressing into the
/// paper on hover, opening the system's own menu. The menu stays native so
/// keyboard and VoiceOver keep working; only the closed state is printed.
struct PaperChoice<Content: View>: View {
    /// The current value, as it reads on the paper: "Sunday Paper", "9:00".
    let value: String
    /// The setting's name for assistive tech: "Theme", "Set the paper at".
    var accessibility: String? = nil
    var disabled = false
    @ViewBuilder var content: () -> Content

    var body: some View {
        Menu {
            content()
                .pickerStyle(.inline)
                .labelsHidden()
        } label: {
            PaperChoiceLabel(value: value)
        }
        .menuStyle(.button)
        .menuIndicator(.hidden)
        .fixedSize()
        .disabled(disabled)
        .opacity(disabled ? 0.4 : 1)
        .accessibilityLabel(accessibility ?? value)
        .accessibilityValue(value)
    }
}

private struct PaperChoiceLabel: View {
    let value: String
    @State private var hovering = false

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 5) {
            Text(value)
                .font(PaperType.serif(12.5))
                .foregroundStyle(Paper.ink)
                .lineLimit(1)
            Text("▾")
                .font(PaperType.mono(9))
                .foregroundStyle(Paper.inkFaint)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 5)
        .background(RoundedRectangle(cornerRadius: 5, style: .continuous).fill(Paper.pressed.opacity(hovering ? 0.75 : 0)))
        .contentShape(Rectangle())
        .onHover { hovering = $0 }
        .animation(.easeOut(duration: 0.12), value: hovering)
    }
}

// MARK: - Notices

/// What needs fixing, printed in the stamp red on its own clipping.
struct PaperNotice: View {
    let text: String

    var body: some View {
        DeskClip(title: "Notice", tilt: .right) {
            Text(text)
                .font(PaperType.serif(12))
                .foregroundStyle(Paper.stamp)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
