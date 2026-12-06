# Inkwell — the site

A single static page. No build step, no dependencies, no framework: `index.html`
plus the app icon. It exists to show the paper and to get someone to install it.

```
site/
  index.html                 the page — inline CSS, inline JS
  assets/inkwell-icon.svg    the app icon, rebuilt as one SVG with its tile
  assets/inkwell.svg         the icon's parts, as shipped with the app icon
```

## Preview

```bash
cd site
python3 -m http.server 8421
# http://127.0.0.1:8421/
```

Any static server works. Opening `index.html` from the filesystem also renders,
but the Google Fonts pairing is what makes the newspaper mock look like the
product, so serve it over HTTP.

Add `?shot` to the URL to force every scroll-reveal visible and freeze the reel
on its first pane — used for screenshots and print.

## What is on it

| Section | What it argues |
|---|---|
| Hero | Yesterday, set in ink. A launch pill, the one-line promise, two CTAs, and the reel. |
| Reel | Four real surfaces — the front page, back issues, themes, install — switching on a 7s timer with progress bars. Hover pauses, click jumps, arrow keys move. |
| 01 Front page | The paper, ranked by outcome. |
| 02 The desks | Six folds, priced honestly, quiet when empty. |
| 03 Themes | Seven palettes and pairings, earned by mornings. |
| 04 Pro | Five read-only desks, and the dotted preview when there is no key. |
| 05 Everything else | Contents, back issues, reading time, real classifieds. |
| Privacy | A ledger of the four connections it makes, and a struck-through list of what it never sends. |
| Pricing | Free forever; Pro priced in the app. |
| Install | The one-line installer, and the brew command with a copy button. |
| FAQ | Ten questions in two panels of native `<details>`. |
| Footer | Four columns and the colophon. |

## Design

The palette, the type scale and the vertical beat are DockDoor Pro's, studied in
`../docs/design-reference/` and measured at 1440: warm-black ground `#0c0a08`,
cream ink `#f6f1e8`, one tan accent `#d9b483`, a 1180px measure, a 1.15 : 0.85
bottom-aligned head split, a 150px chapter beat, and a display scale that runs
from 96px in the hero to 73.6px on a chapter head.

The first build applied that system whole. It read as a competent recreation —
numbered eyebrows, five identical icon-card triplets, a glass pill nav, 24px
app-window corners and an entrance fade on every section. A later pass stripped
the scaffolding and kept the material:

| Removed | Because |
|---|---|
| `01 — Front page` numbered tags | A kicker above a heading is the landing-page tell. The heading carries its own weight, and the chapters are not a sequence the reader needs. |
| The 3-up icon / heading / text cards | The same container five times is a page scaffold, not structure. Replaced by a ruled *notes* strip: three clauses, no icons, no boxes. |
| The floating glass nav | Glass as decoration. It is now a top bar that only takes on a background once you leave the masthead. |
| 24–28px radii and 1px gradient rims | The sheet is paper: square corners, one real shadow. The dark panels sit at 14px. |
| Uniform scroll reveals | One authored moment instead: the edition prints down the sheet once, on load, in 1.15s. Nothing else moves on scroll. |

Two things stay deliberately Inkwell's:

1. **The brand ramp runs tan → apricot → terracotta** (`#f0d9b6 → #e8b98f →
   #dd8f6d → #c9704f`) rather than tan → pink → violet — the app icon's finial,
   not a SaaS violet.
2. **The product surface is a newspaper built in HTML**, not a screen recording.
   It stays sharp at any density and is labelled *sample edition* wherever it
   appears. The hero sheet bleeds to the window edge; the chapter sheets sit on
   the measure.

Checked with Impeccable's detector: no `dark-glow`, no kicker, no low-contrast
chrome, no skipped heading levels. What remains is inside the paper mock — 8px
datelines and a repeating rule standing in for text lines on the theme
thumbnails — where small type is the subject, not the interface.

## Type

Display and UI are `-apple-system` (SF Pro on a Mac; Inter is the fallback, and
the only family fetched for non-Apple platforms). The paper adds Newsreader for
body and UnifrakturCook for the nameplate, both from Google Fonts, which is the
same pairing Inkwell's `inkwell` font setting uses.

## Accessibility

- Skip-free single-page anchors, `:focus-visible` rings, 44px minimum targets.
- The reel is a real tablist: buttons with `aria-selected`, panels with
  `role="tabpanel"`, arrow-key navigation, and hover pauses autoplay.
- `prefers-reduced-motion` sets the sheet to fully printed, stops the reel's
  autoplay and the floating icon; every control still works.
- `prefers-reduced-transparency` swaps the nav's blur for a solid fill.
- Content is visible and complete without JavaScript: the clip-path falls back
  to `--print: 1`, so the sheet is printed with no script at all.

## Not wired up

The CTAs point at the GitHub install guide, the releases page, and the anchors
on this page. There is no analytics, no cookie banner, no form — matching what
the product itself promises.
