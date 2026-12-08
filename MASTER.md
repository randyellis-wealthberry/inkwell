# Inkwell — Design system (MASTER.md)

The paper's visual universe: a morning newspaper printed nightly from the
reader's own machine. Every surface is print matter. The one feeling: **the
quiet of a paper that was set overnight and is waiting on the desk.**

Validated theses (paint pipeline, Dec 2026):

- **Interaction thesis:** fast print-room motion — 120–160 ms ease-out fades,
  a 4 pt drop on open, hover presses into the paper (pressed ground, 120 ms,
  no scale), controls apply instantly. No bounce, no elastic, no scroll
  reveals, no glass, no glow. Reduce Motion keeps the fades and drops the
  offset.
- **Visual thesis (settings windows), "The Paste-up":** sections are
  newsprint clippings laid on the paste desk — the paper's own pressed tone
  as the desk, each section its own flat paper block with a small printed
  header, native controls on the paper. The front-page panel (InkwellPanel.swift) keeps its
  own flat-sheet look; the settings windows are the paste-up of the same
  brand. The one Settings window is fixed at 840 × 720 with a close button
  only — no minimize, zoom, resize or sidebar toggle (AHIG).

Allowed patterns (the deliberate devices): paper ground, blackletter
nameplate, mono kickers, hairline rules, dot leaders, stamps, numbered
items, form-box fields, flat ruled paper blocks with no shadow and no tilt,
a pressed-paper desk behind settings only.

## Tokens

SwiftUI constants live in `InkwellPanel.swift` (Paper, PaperType) and
`PaperSettingsKit.swift` (paste-up additions). This file is canonical.

### Color — the paper (light only; print is print in both appearances)

| Token | Hex | Role |
|---|---|---|
| `ground` | `#f4f0e6` | newsprint sheet |
| `pressed` | `#e8e2d3` | hover / press ground on paper |
| `ink` | `#151513` | type, ink band, ink buttons |
| `inkSoft` | `#3b3a34` | secondary type, row labels in the panel |
| `inkFaint` | `#66625a` | captions, kickers (5.3:1 on ground) |
| `rule` | `#a6a08f` | hairlines, dot leaders |
| `stamp` | `#8c2f27` | the red stamp: PRO, warnings, errors |
| `stampOnInk` | `#e8b4a6` | the stamp as it sits on the ink band |
| `dateOnInk` | ground @ 72% | dateline type on the ink band |
| `field` | `#fefbf2` | filled-in form boxes |
| `fieldRule` | `#8a8577` | a form box's outline (3.2:1 on ground, 3.6:1 on field; a hairline `rule` is only 2.3:1, too faint to mark an input) |

### Color — the paste desk (settings windows only)

| Token | Hex | Role |
|---|---|---|
| `desk` | `#e8e2d3` (= `pressed`) | the desk behind the clippings — light print throughout, no dark surface |
| `deskLabel` | `#66625a` (= `inkFaint`) | a label on the desk, should one ever print there (4.7:1) |

### Type

| Token | Face | Size | Use |
|---|---|---|---|
| `plate(n)` | UnifrakturCook Bold (bundled; falls back to New York bold) | 24–32 | nameplate, reversed out of the ink band |
| `serif(n)` | New York (system serif) | 13 | row labels |
| `serif(n).italic()` | New York italic | 11–13 | decks, captions, notes |
| `mono(n)` | SF Mono | 9–11 | kickers (semibold, tracked 1.1, uppercase), datelines, keys, counts |

macOS text floor: nothing under 9 pt, and 9 pt is only ever mono uppercase.

### Spacing (4 pt grid)

Window margins 20 · clip padding 12/16 · between clips 12 · between rows 8–12 ·
section head to first row 12 · caption offset 4.

### Radii

Window 9 · clip 3 · buttons and fields 5–6 · stamp 2.

### Elevation

Nothing is elevated: no shadows anywhere, panel or settings. A settings
section is a flat paper block, separated from the desk by a 1 pt hairline
rule at 50% `rule`, not by depth. A press fills with the pressed ground;
that is the only change of plane.

### Motion

| Token | Value |
|---|---|
| hover / press | 120 ms ease-out, pressed-ground fill, no scale |
| open | 160 ms ease-out fade + 4 pt drop (staggered lead, 120 ms later) |
| close | 100 ms ease-in fade |
| Reduce Motion | fades only, no offset, no stagger |

## Base components

- **Masthead** — the broadsheet header: blackletter nameplate in ink on the
  paper (Settings 40 pt, panel 64 pt), a thick–thin rule, the topic and
  dateline row beneath, and Pro as a tilted red rubber stamp (12 pt on the
  panel). Never a dark band. In the settings windows it sits in the first
  flat paper block; the menu-bar panel wears it directly on its ground.
- **Desk clip** — a flat paper block: mono kicker over a hairline, rows
  inside, optional italic footer; square, ruled by a 1 pt outline at 50%
  `rule`, no shadow and no tilt.
- **Theme panel** — the paper window's left panel: mono kicker over a
  hairline, themes, fonts and scenes as printed lists with square bullets
  (hollow off, inked on), Apply at the foot. It folds to a 46 pt rail and
  remembers that. A cream page tab (44 × 96) rides its trailing edge, 14 pt
  over the paper, floored with a 1 pt rule; its chevron points right when
  folded and flips left when open. Never a strip of pop-up menus.
- **Option card** — the menu-bar panel's "Inkwell hub" grid: 3 × 2,
  icon over a one- or two-word label, key or count set mono under it. Flat
  ground, 1 pt rule at 50%, pressed ground on hover; the full sentence is
  the accessibility label. Read keeps the one ink-filled button above the
  grid.
- **Icon button** — the panel's footer: gear (Settings), detach/attach
  (desktop window), info (About), power (Quit). No words on screen; a paper
  tooltip on hover and the accessibility name carry them, and the shortcuts
  are unchanged.
- **Tooltip** — a separate borderless window that never takes the mouse: one
  line of serif 11 on the paper ground inside a 4 pt radius and a 1 pt
  `rule`. It appears 650 ms after the pointer enters a card or icon, 6 pt
  under it (above when there is no room), and leaves with the pointer. Never
  SwiftUI's `.help`: its help tag resets SwiftUI's hover tracking and makes
  the control flash.
- **Desktop window** — the front page detached from the menu bar: a fixed
  340 pt sheet of newsprint with a transparent, title-less title bar, close
  only (no minimise, zoom or resize), the paper as the window ground and no
  bubble tail or outline. It opens where the panel was, can be dragged
  anywhere by its paper, and keeps its place for the rest of the run. The
  footer's attach button — or View ▸ Attach to Menu Bar — hangs it back
  under the icon. The same content, one window instead of two.
- **Names for assistive tech** — every control has one: text buttons from
  their titles, icon-only buttons from an explicit `.accessibilityLabel`,
  cards from the full action sentence, choices from the setting's name plus
  its value. Tooltipped cards and icon buttons drive their hover with the
  AppKit `HoverTracker` background and the shared paper tooltip window,
  never SwiftUI's `.onHover` or `.help`: the help tag resets the hover
  tracking and the control flashes.
- **Row** — serif 13 label left (caption italic 11 under it), control
  right, 8–12 gap. Hover presses into the paper. With a leader, a dot line
  runs from the name to the value (printed choices read as index entries).
- **Printed choice** — the current value in serif 12.5 with a small mono
  caret on a hover-pressed ground; opens the system menu underneath.
- **Paper switch** — a 37 × 21 capsule: ink track and ground knob when on,
  pressed-paper track (1 pt rule) and ink-soft knob when off; 120 ms
  ease-out. Replaces the stock green switch; Toggle a11y semantics stay.
- **Leader row** — title, dot leader, key/count; hover pressed ground.
- **Switch / picker** — native macOS controls; settings apply at once.
- **Stamp** — bordered mono chip, stamp red (stampOnInk on the ink band).
- **Integration mark** — a service's own glyph from Simple Icons (CC0), inked
  at 11–12 pt beside its name in a fold header or desk kicker, or reversed
  out of the accent square on a wire or library card. One colour,
  `currentColor`, never the brand's palette; a service the set has never
  carried keeps its printed monogram. The paths are vendored in
  `lib/brands.js`, so a page read offline still prints them.
- **Field** — plain text on the field ground, 1 pt `fieldRule` border, serif 13.
- **Ink button** — the one filled button (ink fill, ground text), for a
  completing action only (Activate, Save).
- **Quiet button** — serif 12.5 text, pressed ground on hover; destructive
  state in stamp red.
- **Notice** — serif 12 in stamp red, for what needs fixing.
