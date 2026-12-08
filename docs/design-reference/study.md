# DockDoor Pro — design language study

Source: <https://pro.dockdoor.net> · captured 2026-12-05 · 1440 × 900 desktop,
834 tablet, 390 mobile.

**Method.** REA's MCP server is not connected in this environment, so the study
was made with the same evidence REA would collect, only with local tooling:
headless Chrome over the DevTools Protocol for full-page and viewport captures
at four widths, CSSOM walks for computed type/colour/spacing, and direct
inspection of both stylesheets and the three scripts. No value below is
estimated — each is what the browser computed or what the CSS declares.

Two evidence notes worth having up front:

- The display stack is `-apple-system, "SF Pro Display", "Inter", …`. On a Mac
  this renders **SF Pro**, not Inter. Inter is fetched from Google Fonts only
  as a fallback for other platforms. So the typography you are admiring is
  Apple's face at weight 600 with brutal negative tracking.
- The reveal-animation classes exist (`Layout.astro` still attaches an
  IntersectionObserver and adds `.in`), but the stylesheet sets
  `.reveal, .stagger > * { opacity: 1; transform: none }` — the entrance
  animations are switched **off**. Almost all perceived motion on the page is
  hover, press, and one floating icon.

---

## 1. The thesis in one line

> A warm-black room, one cream typeface set tight, and real product footage as
> the only colour in the room.

Everything else follows from that sentence. The page never uses a second
display face, never uses a saturated background, never decorates a heading with
a gradient, and never lets a graphic compete with a screenshot. The screenshots
are macOS on a blue wallpaper, so the product media supplies every saturated
pixel on the page.

---

## 2. Colour

Eleven colour tokens, three of which do 90% of the work.

| Token | Hex | Role |
|---|---|---|
| `--color-canvas` | `#0c0a08` | page ground — near-black, but **warm** (a trace of red/yellow, no blue) |
| `--color-surface` | `#110e0b` | interior of a media frame |
| `--color-elevated` | `#181410` | inset plate inside media |
| `--color-card` | `#1c1813` | raised card, glass base |
| `--color-hairline` | `#2c2620` | the 1px rule, everywhere |
| `--color-hairline-strong` | `#fff8ec26` | 15% cream rule, for dividers that must read |
| `--color-ink` | `#f6f1e8` | headings and primary type — **cream, not white** |
| `--color-body` | `#cbc2b3` | body copy, nav links |
| `--color-mute` | `#948b7c` | meta, captions, fine print |
| `--color-accent` | `#d9b483` | tan: numerals, icon strokes, CTA fill |
| `--color-accent-pink` / `-violet` | `#e6a79c` / `#a98fe0` | the other two stops of the brand ramp |

Functional colours are rationed: `#0a7aff` appears exactly once (the selected
row inside the fake settings browser), `#7ad08f` twice (live dots),
`#f2555a` once (the struck-through "never sent" pills).

**Why the warmth matters.** `#0c0a08` against `#f6f1e8` is a paper-and-lamp
pairing; a neutral `#0a0a0a` / `#ffffff` pairing would read as a developer tool.
The same warmth is carried into every translucent white — they are all
`#fff8ec` at 2–15% alpha, never `#ffffff`. That single decision is why the page
feels like a printed object lit from above rather than a dark UI.

**The one gradient.** `--grad-brand` is a 100° four-stop ramp
(`#f0d9b6 → #e6a79c → #cf9bd6 → #a98fe0`). It is used as a **1px rim** via
mask-composite, and as the top-of-page bloom — never as a text fill on body
copy, never as a button background (buttons use `--grad-cta`, a neutral tan
ramp).

---

## 3. Typography

One family, two optical cuts, four sizes that matter.

| Step | Computed | Weight | Tracking | Line-height | Use |
|---|---|---|---|---|---|
| Hero | 71.04px | 600 | **−0.04em** | 1.00 | one per page |
| Chapter | 57.6px | 600 | **−0.034em** | 1.02 | one per section, 10 total |
| Card head | 25.6px | 600 | −0.02em | 1.15 | inside feature cards |
| Fact head | 19.52px | 600 | −0.015em | 1.20 | 3-up item titles |
| Lead | 19.2px | 400 | normal | 1.55 | the paragraph beside a chapter head |
| Body | 17px | 400 | normal | 1.55 | everywhere (16px under 700px) |
| Nav / UI | 14px | 500 | normal | 1.55 | nav links, chips |
| Tag | 13px | 600 | **+0.02em** | 1.55 | `01 — Windows` |
| Mono | 12.5–13px | 500 | — | — | numerals, `Settings › …`, `brew install` |

The whole system is **two fluid clamps**:

```css
h1: clamp(2.6rem, 1.2rem + 3.6vw, 4.6rem);   /* 41.6 → 73.6px */
h2: clamp(2.2rem, 1.25rem + 3.1vw, 3.6rem);  /* 35.2 → 57.6px */
```

Below 700px the h1 clamp is swapped for a steeper one
(`clamp(2.35rem, .9rem + 7.4vw, 3.3rem)`, tracking loosened to −0.035em) so
the headline still fills the phone width. Line-height for display is
**1.00–1.06**; for body **1.55**. There is no in-between.

Weight does almost nothing: 400 body, 500 UI, 600 everything display, 700 only
in 11px uppercase micro-labels. There is no 800/900 anywhere, which is why the
page reads calm rather than loud.

Every heading has `text-wrap: balance` and every paragraph `text-wrap: pretty`.
That is a small thing that removes most of the ragged line endings.

**The tracking is the signature.** −0.034em on a 57.6px SF Pro Display is
roughly −2px of letter-space at that size. It makes the headline read as a
single engraved block instead of a row of words.

---

## 4. Layout

### The measure

```
--maxw: 1180px          content
--gutter: clamp(16px, 4vw, 40px)
.wrap { max-width: calc(1180px + gutter × 2); padding-inline: gutter; margin-inline: auto }
```

At 1440 the content sits at x = 130 → 1310. Nothing else on the page deviates
from that measure except the media frames, which break out to 1392
(`margin-inline: max(clamp(8px, 2vw, 24px), (100% − 1440px)/2)`) — a deliberate
1440-wide "reel" that overshoots the text column on both sides.

### The chapter split

```css
.chapter-head {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  align-items: end;
  gap: 24px 56px;
}
```

Computed: **576px · 56px gap · 548px**. The headline gets 5% more than the
paragraph, and the two columns are **bottom-aligned** — so a two-line h2 and a
four-line lead share a baseline at the bottom. There is no vertical centring,
no equal heights, no card. Just a hair of asymmetry and a bottom edge.

### The page skeleton

```
[fixed glass nav — 820 × 48, centred, top 12]
hero            pt 85.5        launch pill · h1 · lead · 2 CTAs · fine print · reel
chapter 01      pt 150         tag · h2/lead · full-bleed screen · 3 facts
chapter 02      pt 150         …
chapter 03      pt 150         …
chapter 04      pt 150         …
chapter 05      pt 150         "Everything else" — a fake settings browser instead of a screen shot
chapter         pt 150         guided tour — 16:9 player + chapter list
chapter         pt 150         privacy — copy left, "network activity" ledger right
chapter         pt 150         pricing — floating app icon left, offer right
chapter         pt 150         FAQ — two panels of <details>
footer          pt 48          brand + 4 link columns + base row
```

**150px is the beat.** `--chapter: clamp(80px, 11vw, 150px)` is applied as
`padding-top` on every section, then the section head adds 56px before its
media. So the eye gets 150px of nothing, a label, a headline, 56px, a picture.

### Inside a chapter

1. `.chapter-tag` — mono numeral `01`, a 28px gradient hairline, then the word
   `Windows`, all at 13px. It sits 18px above the headline.
2. `h2` — 2 lines, 57.6px, −0.034em.
3. `.chapter-lead` — right column, 19.2px, `max-width: 34em`.
4. The screen — full measure, radius 24, three glows.
5. `.facts` — 3 columns, `gap: 28px 40px`, `margin-top: clamp(36px, 4vw, 52px)`;
   each has a 38px icon chip, a 19.5px heading, and a 16px muted paragraph.

That is the entire page, repeated five times with different content. The
repetition is the design.

---

## 5. Surfaces, edges, depth

Three devices, used consistently, and nothing else.

**A. The cream hairline.** A `1px` `#2c2620` ring plus an inset top highlight
`inset 0 1px #fff8ec12`. Every card, chip, and panel has a lit top edge. Depth
is implied by an edge, not by a shadow.

**B. The 1px gradient rim.** Cards that must feel expensive use a masked
gradient border rather than `border-image`:

```css
.rim::before {
  content: ""; position: absolute; inset: 0; padding: 1px;
  border-radius: inherit;
  background: linear-gradient(150deg, #fff8ec52, #fff8ec0f 28%, #fff8ec05, #fff8ec0f 72%, #fff8ec33);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
}
```

The rim is brightest at two opposite corners (150°) and nearly absent at the
sides — it reads as a bevel catching a single overhead light. `.screen` uses
the same trick with a warmer ramp (`#f0d9b680 → #fff8ec08 → #a98fe066`), so
every product shot is wrapped in tan-to-violet glass.

**C. The three-glow shadow.** Media frames stack a black drop, a tan bloom, and
a violet bloom:

```css
--screen-shadow:
  0 50px 90px -50px #000000f2,     /* the drop that seats it */
  0 30px 80px -40px #d9b48338,     /* warm bloom, left */
  0 40px 120px -60px #a98fe040;    /* violet bloom, right */
```

Each is enormous and almost transparent (`-50px` / `-60px` spread). The result
isn't a shadow, it's the feeling of a projector behind the screen.

**D. Glass, once.** Only the fixed nav and two floating chips use
`backdrop-filter: blur(18px) saturate(1.6)` over `#1c181399`. The nav is the
only place on the page where you can see the page through a surface.

---

## 6. Components

| Component | Spec |
|---|---|
| **Nav** | fixed, top 12, centred, 820 × 48, radius pill, glass. Brand 16/600 with a 28px icon at radius 7. Links 14/500, `padding: 7px 12px`. A **sliding thumb** (gradient fill, `cubic-bezier(.3,1.35,.5,1)`, 450ms) follows hover. A 1px divider, then the CTA. Below 900px it collapses to brand + short CTA + a 2-bar hamburger. |
| **Launch pill** | radius pill, `#fff8ec0d`, inset highlight + hairline. Contains a 16px icon, a bold fragment, a tabular-numeral countdown with `border-inline` dividers, and a filled sub-pill. When "live", it gains a **1px brand-gradient rim** and a pulsing 7px red dot. |
| **Primary CTA** | 52px tall, pill, `--grad-cta` (`#e8cb9f → #d3a86f`), ink `#1b130a`, `inset 0 1px #ffffff80`, warm glow. Press: `scale(.97)` in 180ms. |
| **Secondary CTA** | same shape, `#fff8ec12`, cream text, no border. |
| **Screen** | radius `clamp(14px, 2vw, 24px)`, `overflow: hidden`, triple glow, gradient rim. Media is `.webp` loop posters + one AV1 `mp4`. |
| **Facts** | 3-up, 38px icon chip (radius 11, gradient fill, hairline ring, tan glow), 19.5/600 title, 16px muted body. |
| **Feature card** | 1.45fr : 1fr, radius 28, violet radial tint at top-right + white linear overlay, hairline ring. Flips its column order with `.is-flipped`. |
| **`.where` chip** | `⚙ Settings › Window Switcher` — 13/500, `#fff8ec0f`, pill, 14px masked gear icon. Tells the reader exactly where a feature lives. |
| **Ledger** | radius 20, window bar (13px, `#fff8ec08`), rows `34px | 1fr | auto`, mono sub-labels, green dot on the icon, and a footer strip of struck-through red pills for what is *never* sent. |
| **FAQ** | two panels, radius 20, native `<details>`; `summary` 1.02rem/600 radius 14, hover `#fff8ec0a`, chevron rotates 180° and turns tan on open. |
| **Footer** | `.8fr / 2fr` grid, 4 link columns at 24px gap, 14.5px muted, hairline top, base row at 13px. |

---

## 7. Motion

Deliberately thin.

| Motion | Value |
|---|---|
| Hover fills | 200ms, `#fff8ec0d → #fff8ec17` |
| Press | `scale(.97)`, 180ms `cubic-bezier(.22,1,.36,1)` |
| Nav thumb | 450ms `cubic-bezier(.3,1.35,.5,1)` — the only overshoot on the page |
| FAQ chevron | 300ms rotate |
| Pricing icon | 7s `ease-in-out` float, −14px + 1°; its floor shadow scales to .86 |
| Hero reel tabs | a 2px bar per tab, `scaleX(var(--p))`, autoplaying a 4-segment film |
| Hero bloom | static radial gradient, 720px tall, no animation |
| Scroll reveals | **disabled** (`opacity: 1; transform: none`) |
| Reduced motion | kills the float, the pulse, and smooth scroll |

The lesson: one moving object (the floating app icon) and one elastic detail
(the nav thumb) are enough. Everything else is a colour change.

---

## 8. Imagery

Every product claim is a **real screen recording**, served as a `.webp` poster
plus AV1, lazy, with a matching poster per segment. Twenty-two distinct clips,
named for what they show (`loop7-reel-windows`, `loop7-ex-magnify`,
`minimize-into-dock`). Nothing is a stock photo, a gradient mockup, or an
abstract shape. The macOS blue wallpaper inside those clips is the only
saturated colour on the page — which is exactly why the page's own palette can
stay black and cream.

The one illustration-free trick: where a screenshot can't say it (the privacy
ledger, the 217-feature browser) they **rebuild the UI in HTML** at real size,
with real type, real rows, and a real `<details>` element. It is not a picture
of software; it is software-shaped HTML. That is why it stays crisp at 2x and
why it can be searched.

---

## 9. Responsive

Three breakpoints, each doing one job.

**900px** — `.chapter-head` collapses to one column (headline, then lead);
feature cards un-flip; the fake settings browser loses its sidebar to a
scroll-snap chip row; pricing stacks with the icon *after* the copy; FAQ
becomes one column.

**780px** — the launch pill becomes a 3-column card (`auto 1fr auto`) with the
countdown on its own row and a 20px radius.
**760px** — the `.market` strip drops its link column to a second row.

**700px** — body drops 17 → 16px; h1 gets a steeper clamp; hero buttons go
`flex: 1 1 100%` (full-width stacked); the reel caption leaves the frame and
becomes a muted line under it; footer columns go 4 → 2.

The mobile result (screenshot 09) keeps the same hierarchy at phone width: the
nav is still one pill, the h1 still fills the measure, the CTAs are stacked and
full-width, and the media still breaks out to the gutters. Nothing is hidden
and nothing is re-ordered except the pricing icon.

---

## 10. The ten moves that make it feel expensive

1. **Warm, not neutral.** `#0c0a08` ground / `#f6f1e8` ink / `#fff8ec` at low
   alpha. No pure black, no pure white anywhere.
2. **One face, tight tracking, weight 600.** −0.034em on a 57.6px heading.
3. **Two clamps** drive the entire type scale.
4. **A 1.05 : 1 split, bottom-aligned.** Asymmetry of 5%, not 30%.
5. **150px between chapters.** Generous, consistent, non-negotiable.
6. **A 1px gradient rim instead of a border.** One light source, implied.
7. **Three glows under media** (black, tan, violet), each enormous and faint.
8. **Product footage is the only colour.** The palette stays out of its way.
9. **Micro-copy tells you where things are** (`⚙ Settings › …`), which builds
   trust faster than another feature bullet.
10. **Almost no motion.** One float, one spring, everything else a 200ms fill.

---

## 11. What I would not copy

- **The glass nav** and the two glow devices are exactly what Inkwell's
  `MASTER.md` rules out ("no glass, no glow"). They are the reference's
  signature and its least transferable idea.
- **24–28px radii** belong to a dark product shell; Inkwell's paper world runs
  2–11px.
- **The dark canvas itself** is a marketing decision (a dark room makes a
  screenshot glow). Paper does not need a dark room.
- **The 22 screen recordings.** Inkwell's product is a newspaper; its analogue
  is the printed page, not a video loop.

Everything above is measured, not guessed. `tokens.css` holds the values
verbatim; `mapping.md` is where the translation decisions for Inkwell live.
