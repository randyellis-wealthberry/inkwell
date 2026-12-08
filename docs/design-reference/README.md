# Design reference — DockDoor Pro

A study of <https://pro.dockdoor.net> made 2026-12-05, and the Inkwell page built
from it.

| File | What it is |
|---|---|
| [`study.md`](study.md) | The teardown: colour, type, grid, rhythm, surfaces, components, motion, imagery, responsive, and the ten moves that make it feel expensive. Measurements are computed values, not estimates. |
| [`tokens.css`](tokens.css) | The reference's own tokens and load-bearing component rules, verbatim, plus the measured type scale. Reference only — not wired into Inkwell. |
| [`mapping.md`](mapping.md) | The decision layer: where DockDoor collides with `MASTER.md`, what ratios are portable, a component-by-component translation, and three target options (A/B/C) with a recommendation. |
| [`screenshots/`](screenshots) | Nine captures of the reference: hero, four chapters, privacy + pricing, FAQ, footer, mobile. |
| [`screenshots/inkwell/`](screenshots/inkwell) | Three captures of the built page. |
| [`paper/`](paper) | Option C, tested against the real newspaper: a fixture-rendered edition and the verdict (no payload — the paper already has the reference's grammar). |

**Short version.** The reference is a warm-black room with one cream typeface
set very tight, where real screen recordings are the only colour. Its best
portable ideas are structural, not chromatic: the numbered chapter tag with a
28px rule, the 1.05 : 1 bottom-aligned head split, the 150px vertical beat, and
the `Settings › …` location chip. Its signature devices (glass nav, brand-
gradient rims, three-glow shadows, 24px radii) are precisely what Inkwell's
`MASTER.md` forbids — which is why the language was applied to a **new surface**
(option A below) rather than to the paper.

## What was built

`site/index.html` — one static page, no build step. It keeps DockDoor's
material (warm-black ground, cream ink, one tan accent, the measured type scale
and the 150px beat) and its product surface (a newspaper built in HTML at real
size, labelled *sample edition*), then drops the template scaffolding the
reference leans on: the numbered eyebrow above every heading, the repeated
icon-card triplets, the floating glass nav, the 24px app-window corners and the
gradient rims. The result is asymmetric and editorial — an oversized hero with a
colophon rail, a square paper sheet that bleeds to the window edge and prints
itself once on load, chapter heads that carry their own weight, and ruled notes
strips instead of cards.

The palette ramp runs tan → apricot → terracotta (the app icon's finial), not
the reference's tan → pink → violet. See [`../../site/README.md`](../../site/README.md)
for the page's own notes and the table of what was removed and why, and
[`mapping.md`](mapping.md) §5 for options B (night edition) and C (editorial
logic only), which remain unexplored.

## What was built

`site/index.html` — one static page, no build step. It takes DockDoor's system
whole (palette, clamps, measure, beat, rims, glows, glass nav, reel) and sets
Inkwell's own product inside it: a newspaper built in HTML at real size,
labelled *sample edition*. Two departures, both to keep it Inkwell's:

- the brand ramp runs tan → apricot → terracotta, matching the app icon's
  burnt-orange finial rather than borrowing the reference's SaaS violet;
- the product proof is a printed page, not a video loop.

See [`../../site/README.md`](../../site/README.md) for the page's own notes, and
[`mapping.md`](mapping.md) §5 if you want to pursue options B (night edition) or
C (editorial logic only) as well.

Method note: REA's MCP server was not connected in this session, so captures and
extraction were done with headless Chrome over the DevTools Protocol. Same
evidence class, no MCP dependency.
