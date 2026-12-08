# Option C, tested against the real paper

A verdict, with evidence, on whether the reference's editorial devices belong in
the newspaper renderer.

| File | What it is |
|---|---|
| [`sample-edition.html`](sample-edition.html) | A full edition rendered from fixture data — no personal logs, no state written. Open it in a browser. |
| [`01-front-page.jpg`](01-front-page.jpg) | The front page at 1440: masthead, lead, the meter rail. |
| [`02-folds.jpg`](02-folds.jpg) | The Pro preview, "below the fold" and the weather/week folds. |
| [`03-back-page.jpg`](03-back-page.jpg) | Habit ledger, perks, almanac, classifieds, colophon. |

The sample was produced by calling `compose()` and `renderEdition()` in-process
with a hand-built gathering — the same path the tests use — and writing to
`/tmp`. It never touches `lib/build`, the data folder, or the network.

## What was tried

The one device that seemed portable from `pro.dockdoor.net` was its **chapter
tag**: a 28px hairline rule before the mono kicker that opens a section. It was
implemented as four lines of CSS on fold-level kickers:

```css
.lead-top > .kicker::before,
.wire > .kicker::before,
.desk > article > .kicker::before,
.pro-preview-copy > .kicker::before {
  content: ""; display: inline-block; width: 28px; height: 1px;
  vertical-align: .3em; margin-right: 9px;
  background: currentColor; opacity: .5;
}
```

## Why it was reverted

Against the rendered page it produced **two different vocabularies on one
sheet**. A single edition carries **22 kickers and 6 fold heads**; the four
selectors reached a handful of them and left the rest bare:

| Fold | Kicker? | Gets the rule? |
|---|---|---|
| Front page lead | `AGENT DESK · THURSDAY` | yes |
| The meter rail | `THE METER` | yes |
| Pro preview | `INKWELL PRO` | yes |
| "Below the fold" columns | `ELEVATION`, `EASEL`, `MUNGER` | no |
| The habit ledger | `CHECKING YOUR INKWELL` | no |
| The back page | `PUZZLE · JUMBLE`, `KEYBIND OF THE DAY` | no |

Reaching all of them means touching ~20 generator sites across 1,847 lines to
add a shared class, and then every fold on a long sheet opens with an identical
tick — which is not what the device does in the reference. There, the tag marks
**five chapters on a 11,000px page**. Here it would mark **twenty on a 3,586px
sheet**. The scarcity is the whole effect; repeat it and it becomes a
decoration.

## What the exercise showed

The paper already does what the reference does, in its own idiom:

| Reference device | Already in the paper |
|---|---|
| hairline rules and thick–thin rules | `3px double var(--rule)` on the dateline and every desk fold |
| mono, tracked, uppercase kickers | `.kicker` at 11px / `.14em`, in gold |
| dot leaders | the meter, the habit ledger, the almanac |
| 3-up support columns | "Below the fold": elevation, easel, munger |
| an accent used by role | navy (`--accent`), gold (`--gold`), red (`--red`), green (`--green`) |
| a canonical ledger of what it does and doesn't do | the Pro preview's dotted example, the notices column |
| a measured type scale | `clamp(30–52)` h1, 26 h2, 21 h3, 20 deck, 11 mono |

What does **not** transfer, because it is web-only rather than editorial:

- the 1.05 : 1 bottom-aligned head split — a broadsheet's deck sits under its
  headline, and moving it right breaks the column;
- the 150px beat — print density is a feature here, and the folds are separated
  by rules, not by air;
- the `Settings › …` pill — the paper's equivalent is an italic instruction
  line, which suits a sheet that can't be clicked;
- numbering — the folds are not a sequence a reader walks; the front page is.

**Verdict: option C has no payload.** The reference's grammar is already in the
paper, translated. Forcing the web-specific pieces in would make the sheet look
less like print, not more.

`lib/render.js` is unchanged (`git diff` is empty) and all 313 tests pass.
