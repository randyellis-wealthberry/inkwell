# Translating DockDoor Pro into Inkwell

Read `study.md` first. This file is the decision layer: what of that system can
actually become Inkwell, and what would break it.

---

## 0. The conflict you need to see before anything else

`MASTER.md` states Inkwell's position in three lines:

> **Interaction thesis:** fast print-room motion — 120–160 ms ease-out fades, a
> 4 pt drop on open, hover presses into the paper … **No bounce, no elastic, no
> scroll reveals, no glass, no glow.**

> **Color — the paper (light only; print is print in both appearances)**

> The paper lies flat (panel: no shadows). On the paste desk only, a clip
> lifts…

DockDoor Pro is, device for device, the opposite: dark canvas, glass nav,
brand-gradient rims, three-glow shadows, elastic nav thumb, 24px radii. Its
entire persuasion comes from a dark room around a lit product shot.

So "mimic DockDoor's design language for Inkwell" cannot be a straight port
into the app or the printed newspaper — that would delete the theses that make
Inkwell Inkwell. It has to be a **target decision**. Three honest targets:

| | Target | Verdict |
|---|---|---|
| **A** | A marketing / landing page for Inkwell (a new web surface) | Cleanest fit. DockDoor's system is *built* for this job. Minimal conflict because it isn't the paper. |
| **B** | "Night edition" — invert the newspaper to warm black, keep every print device | Coherent but contradicts `MASTER.md`'s "print is print in both appearances". Needs an explicit amendment. |
| **C** | Borrow only the editorial logic (chapters, split, rhythm, ratios) into the existing light paper | Safest, highest value per line of change, no thesis broken. |

**My recommendation: C for the product, A if you're shipping a site.** B only
if you're consciously rewriting the design doc.

Everything below supports all three.

---

## 1. What is portable regardless of target

These are **ratios and behaviours**, not pixels. They survive a colour inversion
and a change of typeface, which is why they're the real find.

### The type ratio ladder

| Step | Reference px | ÷ body (19.2 lead / 17 body) | Inkwell equivalent |
|---|---|---|---|
| Hero | 71.04 | 4.18 × body | Nameplate, 32pt |
| Chapter | 57.6 | 3.39 × body | Section head, 13pt serif bold |
| Card head | 25.6 | 1.51 × body | Topic head, 11pt |
| Fact head | 19.52 | 1.15 × body | Row label, 10pt |
| Lead | 19.2 | 1.13 × body | Deck, 11–13pt italic |
| Body | 17 | 1.00 | Body, 9–11pt |

Inkwell's own floor is the constraint: 9pt mono is the minimum, 13pt serif is
the row-label size. Compress the ratios into that band, don't copy the px.

### The tracking ladder

```
display   −0.034 to −0.040 em   (large: engrave it)
subhead   −0.020 em
ui        −0.005 em
body       0
kicker    +0.020 em
micro     +0.060 to +0.080 em, uppercase
```

Inkwell already lives at the right end (`mono(9–11) semibold, tracked 1.1,
uppercase`). What DockDoor adds is the **negative** half — and that is the one
typographic idea worth importing: a display face set tighter than feels
comfortable, and a kicker set looser.

### Measure

- Headline column: **576px of a 1180 measure** (48.8%) — 5% more than the
  paragraph beside it.
- Paragraph column: **548px** (46.4%), capped at `34em`.
- Bottom-aligned baselines, not vertically centred.
- Gap: **56px** (4.7% of measure).

For the paper: a two-column head where the headline takes 52% and the deck 44%,
with 2 en of gutter, bottom-aligned, is the same device at print scale.

### Vertical beat

`150px` between chapters on a 1440 stage. As a proportion of the measure that's
**12.7%**. In print terms, a 150px web gap ≈ **32pt** of space above a section.
DockDoor is generous because scrolling is cheap; paper is denser. Use 24–32pt,
not 150px.

### Structural pattern (this is the real import)

```
numeral + rule + label        (13/600, mono numeral in accent, 28px rule)
headline                      (2 lines max)
deck, right column            (aligned to the headline's last baseline)
media plate                   (full measure, framed)
three supporting facts        (icon chip, 1.15× head, muted body)
```

Inkwell's newspaper has a head, a deck, and a picture — but it does **not** have
the numbered chapter tag with a rule, the bottom-aligned split, or the 3-up
fact row. Those three are worth taking.

---

## 2. Component-by-component translation, light paper (Option C)

| DockDoor | Inkwell translation | Notes |
|---|---|---|
| `--color-canvas #0c0a08` | `ground #f4f0e6` | Same *job*, inverted. Don't import the hex; import "warm, never neutral". |
| `--color-ink #f6f1e8` (cream) | `ink #151513` | Inkwell's ink is warm-black on warm-white — same warmth logic, mirrored. |
| `--color-body #cbc2b3` | `inkSoft #3b3a34` | |
| `--color-mute #948b7c` | `inkFaint #66625a` | |
| `--color-hairline #2c2620` | `rule #a6a08f` | Hairline stays a hairline. |
| `--color-accent #d9b483` | `stamp #8c2f27` | One accent only. Tan→red. Never both. |
| `--grad-brand` rim | **a printed rule**, not a gradient | A 1px gradient rim cannot survive on paper. Replace with a thick–thin double rule, or a 2pt stamp-red tick at one corner. |
| `--screen-shadow` (3 glows) | the clip lift (`black 20% r8 y3` + `black 10% r2 y1`) | Already specified in `MASTER.md`. Do not add a bloom. |
| radius 24–28 | `clip 4`, `window 9` | |
| `.chapter-tag` (mono numeral + 28px gradient rule) | **adopt** — mono numeral in `stamp`, a 28px `rule` hairline, then the section word in mono uppercase | Direct reuse, already inside Inkwell's vocabulary. |
| `.chapter-head` 1.05fr / 1fr, bottom-aligned, 56px | **adopt** at print scale: headline 52% / deck 44%, bottom-aligned | The single best structural idea on the site. |
| `.chapter-lead` `max-width: 34em` | `max-width: 32em` on the deck | |
| `.facts` 3-up + 38px icon chip | 3-up **"deck row"**: a mono label, a 1px `rule` above, 2 lines of serif, no icon | Icons are web furniture; on paper the rule does that work. |
| `.where` chip `⚙ Settings › …` | **adopt** as a printed line: `⌘ Settings › Window Switcher` in 9pt mono, `inkFaint` | Inkwell is already a paper about *where things are*. This is the most on-brand borrowing available. |
| `.btn-pro` tan gradient pill | `ink` button: `#151513` fill, ground text, radius 5 | Inkwell's one filled button. |
| `--glass-*` | **do not import** | |
| `.reel` (4 autoplaying film segments) | the fold: one hero image, one caption | |
| `.ledger` (network activity card) | **adopt the idea**: a table of what was and wasn't collected, with a struck-through "never" row in stamp red | A genuinely good device, and it is already a printed-ledger metaphor. |
| FAQ `<details>` panels | Q&A with `rule` dividers, question in serif bold, chevron → a printed `+` | |
| Footer `.8fr / 2fr`, 4 columns | the colophon | |

### Type mapping

```
DockDoor display  →  Inkwell plate(n)     (UnifrakturCook, 24–32)
DockDoor chapter  →  Inkwell serif(n)     bold, 13–16
DockDoor lead     →  serif(n).italic()    11–13
DockDoor mono UI  →  mono(n)              9–11
```

Note the inversion: DockDoor's *largest* type is a sans. Inkwell's is a
blackletter. That means the "engrave it" tracking rule applies to the serif
heads, **not** the nameplate — blackletter already carries its own density, and
negative tracking will close its counters. Set the nameplate at 0 tracking and
apply −0.02em to serif section heads only.

---

## 3. If you choose B (night edition)

A defensible design, but it is a new thesis, so write it as one.

**What changes in `MASTER.md`:**

- "light only" → "the paper is light by day and ink-dark at night; both are
  print".
- Palette: `ground #14110e`, `paper #1b1713`, `ink #f6f1e8`, `inkSoft #cbc2b3`,
  `inkFaint #948b7c`, `rule #2f2822`, `stamp #e0978d` (the stamp lightens
  because `#8c2f27` dies on dark).
- Elevation: paper blocks *lighten* instead of casting soft shadows; the lift
  becomes a 1px top highlight (`inset 0 1px #fff8ec12`) plus a 1px ring.
- The paste desk becomes the same dark ground; clips are lighter cards.
- Motion, radii, type: unchanged. B changes the light, not the furniture.

**What still must not come across:** glass, the brand gradient, the tan/violet
blooms, 24px radii. Those four are DockDoor's *web* signature, not its print
logic, and they will make the night edition look like a landing page wearing a
newspaper costume.

---

## 4. What I would refuse to import into anything Inkwell

1. `backdrop-filter: blur(18px) saturate(1.6)` on the nav or any panel.
2. `--glow-hero` and the three-glow `--screen-shadow`.
3. `linear-gradient` text fills (`background-clip: text`).
4. `border-radius: 24px+` on paper.
5. The `cubic-bezier(.3,1.35,.5,1)` overshoot — `MASTER.md` bans bounce.
6. Autoplaying video loops as the primary proof device.

Each one is load-bearing for DockDoor and load-destroying for Inkwell.

---

## 5. Decision

Pick one and I'll do it:

- **A** — build the Inkwell marketing page in this system (dark, glass, glows,
  screen frames, the whole language). No conflict with the paper.
- **B** — write the night-edition amendment to `MASTER.md`, then restyle the
  newspaper HTML renderer (`lib/render.js`, `lib/themes.js`) to it.
- **C** — apply only the editorial logic (§1 + the "adopt" rows in §2) to the
  existing light paper. Smallest change, no thesis broken.

I'd take **C**, then **A** if you also want a site. I would not take B without
deliberately rewriting the design doc first.
