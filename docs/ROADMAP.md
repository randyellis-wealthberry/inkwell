# Inkwell Pro — roadmap

> **Status:** agreed 2026-12-06. Nothing in this file is shipped yet.
> **Resume at:** _The Editor's Brief_ (Must). Open questions are at the end.

Five candidate features, prioritised with MoSCoW. The free paper stays the
free paper; everything here deepens what a Pro key already buys: the five
desks, the integrations library and the daily picture.

## Shipped baseline (2026-12-06)

- Five read-only desks: Gmail, Slack, Notion, Google Calendar and Basecamp,
  through the desks service and Composio.
- The integrations library: 25 popular Composio apps, enabled state, brand
  marks, and a card for every app the paper can print.
- The daily front-page picture.
- Free paper: agent logs, git, weather, themes, back issues, share card,
  web copy, and the Pro preview when no key is set.

## The bet

Pro today gives you more sources. The next release should give you **less to
read**: a paper that has already read your desks, remembers what it printed,
and can leave the Mac without losing its print.

Guardrails for every item below:

- **Read-only.** Nothing here posts, replies, marks read or deletes.
- **Local-first.** An edition is still one HTML file on your machine;
  offline builds keep working.
- **No silent exits.** Private desk content only leaves the Mac through the
  service you already connected, or through an action you turned on.
- **Graceful absence.** No Claude, no mail provider, no network: the paper
  still prints, without the feature.

## MoSCoW

| # | Feature | Priority | Effort | Horizon |
|---|---|---|---|---|
| 1 | **The Editor's Brief** — one written paragraph across the day's desks | **Must** | S (3–5 days) | Next release |
| 2 | **The Rack** — choose five desks from a growing catalogue | **Should** | L (3–4 weeks) | Following release |
| 3 | **Bound Volumes** — search the archive, print a month | **Should** | M (1–2 weeks) | Following release |
| 4 | **The Clipping Service** — send the paper to Kindle or email | **Could** | M–L (2–3 weeks + provider) | If capacity allows |
| 5 | **The Newsroom** — a shared edition for a team | **Won't** (this cycle) | XL (6+ weeks + infra) | Revisit with demand |

- **Must** — the next Pro release does not ship without it.
- **Should** — important, planned next; a workaround exists.
- **Could** — desirable, taken only when the musts and shoulds are done.
- **Won't (this cycle)** — deliberately out of scope; revisit with evidence.

---

## 1. The Editor's Brief — Must

**Problem.** Pro hands the reader five lists. The value is in the reading,
not the fetching, and the paper currently has no editorial voice connecting
the mail, the channels, the calendar, the notebook and the projects to the
agent work.

**What ships.** A 60–80 word brief under the masthead, set as the paper's
own column. It names the desk it drew from ("the Mail Bag", "the Day Book"),
not a generic summary, and it never invents a person, a number or a deadline.

**Scope.**

- Built from the composed edition: desk sections, lead, calendar, weather.
- Runs through the existing local Claude path used by `prose`; if the CLI is
  absent or slow, the brief is omitted, not faked.
- Validated against the same facts as `prose`: numbers not in the facts are
  dropped; names must appear in the source sections.
- Cached in the edition's sidecar JSON so a restyle does not call Claude
  again.
- Pro-gated. The free paper prints no brief, and the web copy omits it when
  it quotes private desk content.

**Acceptance.**

- A Pro edition with at least one non-empty desk prints a brief; a free
  edition never does.
- A brief with an unknown name or number fails validation and falls back to
  no brief.
- An offline build (`--offline`) or a missing `claude` binary prints the
  paper unchanged.
- A restyle of the same edition reuses the cached brief.
- The web copy contains no desk content from the brief.

**Dependencies.** `prosePrompt`/`factsText` path; `ed.desks`; edition
sidecar.

**Risks.** Claude cost and latency; generic prose; the privacy disclosure
must now name the brief, not only `prose`.

**Success signals.** Brief present on most Pro editions; no fact-check
failures; readers describe the brief as the part they read first.

---

## 2. The Rack — Should

**Problem.** Five desks are fixed. A reader who lives in Jira and Stripe,
not Basecamp and Notion, pays for two empty slots and cannot add the desks
they want. Adding a sixth permanent desk would make the paper longer for
everyone.

**What ships.** A Pro setting that picks **any five** desks from a catalogue,
and three new desks to choose from: **The Ledger** (Stripe), **The Field**
(Jira) and **The Mail Bag's second address** (Outlook). The paper prints the
five chosen; the directory and the Pro settings show the same five.

**Scope.**

- Server: a desk registry (currently `lib/desks.js`) already has one entry
  per desk; expose the catalogue and validate a license's selection against
  it. A desk the license has not selected is refused, not merely hidden.
- New desks: one read-only tool each, shaped like the existing five.
  - The Ledger — yesterday's payments, failed charges, next payout.
  - The Field — Jira issues assigned to you and moved yesterday.
  - Outlook — the mirror of the Mail Bag for Microsoft accounts.
- App: a five-slot picker in **Inkwell Pro** settings, with connect
  state per desk; defaults are today's five, so an upgrade changes nothing.
- Paper: `deskFor()` and the Pro preview read the selection; the fixed
  section order keeps its slots, and an unselected desk closes its space
  instead of pulling another desk up.
- Copy: "the five desks" stays true; the list becomes "your five desks".

**Acceptance.**

- An existing license keeps today's five after upgrade.
- Selecting a desk persists across restarts and editions.
- The service refuses a desk outside the license's five.
- Removing a desk hides its fold, directory row and preview slot; the rest
  of the paper keeps its order.
- Demo keys still open all five without Composio.
- Each new desk has a fixture test from raw tool output to a shaped section.

**Dependencies.** Desk registry, entitlements, `HostedDeskClient`, Pro
settings, demo client.

**Risks.** More OAuth surface and support; Composio catalogue differences;
users selecting five desks they never connect.

**Success signals.** A meaningful share of Pro readers change at least one
desk in their first month; new desks are adopted without increasing the
number of empty folds.

---

## 3. Bound Volumes — Should

**Problem.** Back issues are a list of dates. The habit compounds, but the
archive does not: there is no way to find "when did I last ship in easel?",
and no way to keep a month as one object.

**What ships.** A Pro archive view over every edition on the machine:

- full-text search across headlines, fold items, repo names and the brief;
- filters for date range, desk and theme;
- a **Bound Volume** for any month: the month's editions set as one
  paginated document, with a print stylesheet and **Print / Save PDF**.

**Scope.**

- Build a small local index beside `editions.json` as editions are written;
  rebuild it on demand for older editions.
- Search runs locally; no query leaves the Mac.
- The volume is generated from the stored HTML, not re-fetched.
- Private desk content is searched only in the local archive and never
  enters the published web copy.
- Pro-gated in the app; the CLI can print a volume for the current license.

**Acceptance.**

- Search finds a phrase from a fold item and opens the right edition.
- The index survives a restart and catches up after a restored backup.
- A month with 30 editions prints without a broken page and under a
  reasonable memory ceiling.
- The bound volume carries the same reading order and colophon as the paper.
- No archive query appears in the network log.

**Dependencies.** `plainText`, editions index, print CSS, Pro gate.

**Risks.** Index size over years; private content in local search results
(acceptable, but must never be published); print pagination across themes.

**Success signals.** Archive opened monthly by a meaningful share of Pro
readers; volumes printed or saved; searches that end in an edition open.

---

## 4. The Clipping Service — Could

**Problem.** The paper lives on the Mac. Readers want it on a Kindle, in
mail, or on paper without opening the laptop.

**What ships.** A Pro delivery setting: choose a time and a destination
(Kindle address or email), and the morning edition arrives as a clean,
single-column version of the paper.

**Scope.**

- Opt-in, with a test send before the schedule is saved.
- A Kindle-friendly render: one column, no wallpaper, images at a sane
  size, links preserved.
- Address and schedule kept in `pro.json` (0600), never printed or logged.
- A small delivery record in the app: last sent, last error, retry.
- No analytics, no open tracking, no third-party audience.

**Acceptance.**

- A test send arrives and renders on Kindle and in a mail client.
- The scheduled send runs without the app open (launchd/cron path).
- A failed send retries once and shows a plain-language error.
- Turning the setting off stops delivery immediately.
- The message contains no license key or service URL.

**Dependencies.** App scheduler, an SMTP/ESP provider, Kindle render,
`pro.json` storage.

**Risks.** Deliverability, provider cost, a new processor in the privacy
ledger, Kindle HTML limits.

**Success signals.** Opt-in rate; delivery success rate; readers who keep
the schedule on after a month.

---

## 5. The Newsroom — Won't (this cycle)

**Problem.** Teams want one morning paper for the whole team: shared desks,
a common calendar, and an edition everyone opens.

**Why not now.** It needs accounts, consent, multi-tenant storage, a sync
service and a data-residency story. It pulls against the product's strongest
promise: the paper is set on your machine, from your accounts, and stays
there. Building it before the single-reader Pro is complete would dilute
both.

**What would change the decision.**

- Consistent requests from teams, not individuals.
- A consent model where every member explicitly shares a named desk.
- A hosted budget and a retention policy that can be explained in one
  paragraph.

**Lighter alternative to test first.** A read-only share link for one
edition (already close to the existing web copy), with all Pro desks
stripped unless the reader is a member. No accounts, no shared archive.

---

## Horizon plan

| Horizon | Ships |
|---|---|
| **Next** | The Editor's Brief |
| **Next + 1** | The Rack (with The Ledger, The Field and Outlook) and Bound Volumes |
| **If capacity** | The Clipping Service |
| **Not planned** | The Newsroom |

Sequencing notes:

- The Editor's Brief ships first because it needs no new provider and
  improves every existing Pro edition.
- The Rack follows because each new desk is a small server change once the
  selection layer exists; Bound Volumes can run in parallel because it
  touches only the local archive.
- The Clipping Service is last because it adds a processor and an
  operational surface that the other four do not.

## Explicitly out of scope

- **Write actions.** Reply, send, mark read, post, delete. The read-only
  session is the product boundary, not a temporary limitation.
- **A cloud archive.** Editions stay on the reader's machine.
- **Mobile and Windows apps.** The CLI keeps working; no second UI in this
  roadmap.
- **Paid themes or fonts.** Themes stay earned by mornings, not bought.

## Open questions

1. Does the Editor's Brief run only through the local Claude CLI, or also
   through the desks service for readers without Claude Code?
2. For The Rack, is five a fixed number or a cap? (Fixed keeps the page
   length and the "five desks" promise.)
3. Should Bound Volumes include the share card and the portrait, or only
   the paper?
4. Is Kindle delivery a Pro feature at all, or a paid add-on with its own
   provider cost?
5. What is the smallest credible team feature — a shared link, or nothing?

## Change log

| Date | Change |
|---|---|
| 2026-12-06 | First draft: five Pro features, MoSCoW and horizons. |
