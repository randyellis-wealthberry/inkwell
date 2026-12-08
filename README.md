# Inkwell for macOS and Windows

A morning newspaper about yesterday on your machine. It's set from what actually happened: the Claude Code and Codex sessions you ran, the commits that landed in the repos you worked in, and the weather. It's laid over your own desktop picture, in light or dark to match your system, as one page you open in your browser over coffee.

Inkwell is the desktop port of the [Omarchy plugin](https://github.com/wealthberrylabs/omarchy-daily-plugin). The builder is the same; the Omarchy bar, panel and sibling widgets (Elevation, Easel, Munger, Kickoff, Isobar, Carrel) aren't here, so their sections stay out of the page.

## What's on the page

- **The front page.** Yesterday's agent work, ranked by what came of it (commits, files edited, artifacts published), with the prompts you typed quoted.
- **The meter and the repo report.** Prompts per agent, and short briefs on each repo's latest commits.
- **Weather.** Yesterday from Open-Meteo, with an hourly line, rain, wind, sunrise and sunset, and a two-day outlook.
- **Your week in agents.** Prompts typed per day for the last seven days.
- **The usage line.** A 14-day line of tokens — or prompts when there are no tokens — with a forecast for tomorrow and a plain-language blurb.
- **Your inkwell habit.** A five-week ledger of the mornings you opened the paper, with the run, the best run, and the month's count. Opening an edition with `inkwell open` marks the morning; the next edition shows it.
- **The perks.** Milestone themes unlocked by the mornings you've opened the paper: First Light at 3, Sunday Paper at 7, Nocturne at 14, Sepia at 30, Gilt at 60, Century at 100. Themes stay unlocked once earned; Auto follows your Mac's light or dark, and any theme you've earned can be chosen.
- **The Pro preview.** Until Inkwell Pro is on, the paper carries one “Your apps, in your paper” standing feature after the front: a banner in a dotted outline headed “Your apps, in your paper,” a table of five example integrations (Gmail, Slack, Notion, Google Calendar and Basecamp) and what each prints, a line pointing at the 25+ integrations in the library, a blurred example of the Mail Bag and the City as they would print (made-up mail and messages, marked as an example), and a **Get Inkwell Pro** button that opens the menu bar app's Pro window (`inkwell://desks`). On the published web copy the button is plain text.
- **The model report.** Yesterday's models and the month to date, ranked by tokens, with a price: OpenCode's own cost where it records one, otherwise estimated at published list prices. It reads Claude Code and Codex token counts, and OpenCode's own model, token and cost records. Any model and provider can appear.
- **The integration library.** With Inkwell Pro installed, the paper carries an **Integrations** button beside **All editions**. It opens a card library of the 25 most popular Composio integrations, each marked **Enabled** or **Not enabled**, with a link back to the paper.
- **The Code Report and The Shelf.** When GitHub, Linear or Google Drive is connected, the paper prints a fold for what is waiting: assigned issues and review work, or the files touched yesterday. A fold appears only when its reader has something to say; a quiet connection still shows as a card in **The wires**. Every fold, wire card and integration carries the service's own mark (or its printed monogram) beside its name, set in ink like the rest of the page.
- **Back issues, the Sunday magazine, corrections, the late-edition seal, the reading time and your streak**, all as in the original.

## Requirements

- Node.js 20 or later — only when installing with npm or from this checkout.
  The one-line installer and the Homebrew formula install it for you, and the
  downloadable standalone build needs no Node at all.
- macOS 14 or later for the menu bar app. The command itself runs on older
  macOS, Windows and Linux.
- `git`
- `curl` (built into macOS, and into Windows 10 1803 and later as `curl.exe`)
- Optional: ImageMagick (`magick`) for smaller photos. On a Mac, the built-in `sips` is used instead. Without either, the desktop picture goes in at full size if it's under 6 MB.
- Optional: the [Claude Code](https://claude.com/claude-code) CLI, only for the `prose` and `web` settings
- Optional: SQLite's `sqlite3` on your PATH, only to read OpenCode's history for the model report. macOS ships it; without it the report still includes Claude Code and Codex.

## Install

Pick the one that matches your machine. Every path ends with the same command
on your PATH and a morning run registered.

### macOS, one line

```bash
curl -fsSL https://raw.githubusercontent.com/randyellis-wealthberry/inkwell/main/scripts/install.sh | sh
```

The script checks for Node.js 20 or later (and installs it with Homebrew if
it's missing), installs Inkwell, schedules the 5am run, and opens the
first edition. To choose another hour or skip the browser:

```bash
curl -fsSL https://raw.githubusercontent.com/randyellis-wealthberry/inkwell/main/scripts/install.sh | sh -s -- --hour 7 --no-open
```

Options: `--hour H`, `--no-open`, `--no-schedule`, `--version V`,
`--uninstall`.

### Homebrew

```bash
brew install randyellis-wealthberry/tap/inkwell
inkwell install        # the morning run, at 5 by default
inkwell build          # today's edition, about yesterday, now
inkwell open
```

If Homebrew refuses the third-party tap, trust it once first:

```bash
brew trust randyellis-wealthberry/tap
```

Homebrew installs Node for you, so npm is never involved. Upgrades and removal
go through `brew upgrade` / `brew uninstall`.

### npm

```bash
npm install -g inkwell-paper
inkwell install
inkwell build
inkwell open
```

Requires Node.js 20 or later.

### Download, no Node needed

The [Releases](https://github.com/randyellis-wealthberry/inkwell/releases)
page carries a self-contained macOS build:

- **Inkwell-x.y.z-macos-arm64.pkg** (or **-x64.pkg**, and the same as
  **.dmg**) — double-click, then allow it in System Settings → Privacy &
  Security if macOS warns that it's from an unidentified developer. It puts
  `inkwell` in `/usr/local/bin`, sets the morning run for the person
  logged in, and opens the first edition.
- **inkwell-macos-arm64.tar.gz** / **-x64.tar.gz** — the same executable
  without the installer; put it anywhere on your PATH after unpacking.

The downloadable builds are unsigned until the project has an Apple Developer
ID certificate, so expect that one-time Gatekeeper step.

### Windows

```powershell
powershell -ExecutionPolicy Bypass -c "irm https://raw.githubusercontent.com/randyellis-wealthberry/inkwell/main/scripts/install.ps1 | iex"
```

Checks for Node.js 20 (installing the LTS with winget if needed), installs the
command, schedules the morning run, and sets the first edition. Set
`$env:INKWELL_HOUR` before running to pick another hour, or
`$env:INKWELL_NO_OPEN = "1"` to keep the browser closed.

### From this checkout

```bash
git clone https://github.com/randyellis-wealthberry/inkwell.git
cd inkwell
npm install -g .
inkwell install
inkwell build
inkwell open
```

`install` registers the morning run:

- **macOS.** A launchd agent at `~/Library/LaunchAgents/com.wealthberrylabs.inkwell.plist`. If your Mac was asleep at the hour, it runs when the Mac wakes.
- **Windows.** A Task Scheduler task named `Inkwell`. It runs daily at the hour, at sign-in, and as soon as it can after a missed start.

The morning run sets today's edition once — dated today, reporting yesterday — shows a notification and, with `web` on, publishes it. Later runs that day do nothing. To pick another hour, run `inkwell install --hour 7`.

`inkwell uninstall` removes the schedule. Your editions stay where they are.

### Upgrading from inkwell-daily

2.0 renamed the command to `inkwell` and the npm package to `inkwell-paper`
(plain `inkwell` belongs to another project). Your editions, reading ledger and
Pro key come across on their own: the first command or app launch moves
`~/Library/Application Support/InkwellDaily` to `…/Inkwell`.

```bash
# Homebrew
brew uninstall inkwell-daily
brew install randyellis-wealthberry/tap/inkwell

# npm
npm uninstall -g inkwell-daily
npm i -g inkwell-paper
```

The menu bar app's bundle id changed too, so macOS treats it as a new app in
two places: it asks once more for **notification permission**, and **Settings ▸
General ▸ Launch at login** may need turning on again. Links in older editions
(`inkwell-daily://`) still open — the app answers to both schemes.

## Menu bar

The macOS `.pkg` installs a native menu bar app alongside the command. It
shows the newest edition and headline, opens today's paper, sets yesterday's
edition on demand, changes the theme, and has Settings and Launch at Login.

The front page can also leave the menu bar. Use the detach button in the
panel's footer, or **View ▸ Detach to Desktop** (⇧⌘D), to leave it on the
desktop as a window of its own; the same button or **View ▸ Attach to Menu
Bar** hangs it back under the icon. The window can be dragged anywhere and
keeps that place while the app runs.

If your Mac hides the menu bar automatically, move the pointer to the top of
the screen to see it. The app is also attached to each release as
`Inkwell-menubar-macos-arm64.zip` or `-x64.zip`, and it requires macOS 14
or later. Homebrew installs the command only; use the `.pkg` or the zip for
the menu bar app.

## Commands

| Command | What it does |
| --- | --- |
| `inkwell build [--date YYYY-MM-DD] [--prose] [--offline]` | Set an edition dated today, reporting yesterday. `--date` picks the cover date |
| `inkwell open [YYYY-MM-DD]` | Read the newest edition, or that day's, in your browser |
| `inkwell index` | Every edition |
| `inkwell status` | `{"latest":…,"unread":…,"run":…,"checkedToday":…,"web":…}` |
| `inkwell theme [id]` | The themes you've unlocked; set one, or `auto` to follow the Mac's light or dark |
| `inkwell font [id]` | List or set the paper's Google Font pairing |
| `inkwell style [id]` | List the paper's looks, or set one: `table`, `sky`, `space`, `nomad`, `overlook`, `tropical`, `flat` |
| `inkwell trend [--days N] [--date D] [--json]` | Tokens and prompts per day, with a forecast |
| `inkwell publish [--dry-run]` | Put the newest edition on claude.ai |
| `inkwell web` | The claude.ai link |
| `inkwell config` | Where the settings file is, and what's in it |
| `inkwell telemetry [on --accept\|off\|show\|send]` | Anonymous performance data: off by default; `show` prints the exact payload |
| `inkwell location [place\|--clear]` | Where the weather is for: pin any town (`location "Hobbs, New Mexico"`), or `--clear` to let the machine choose |
| `inkwell sources` | The plugin sources that will report |

## Settings

`config.json`, in the data folder (`inkwell config` prints its path):

```json
{
  "hour": 5,
  "notify": true,
  "prose": false,
  "web": false,
  "theme": "auto",
  "font": "inkwell",
  "repos": ["~/code/my-app"],
  "latitude": 51.51,
  "longitude": -0.13,
  "place": "London",
  "units": "auto"
}
```

| Setting | Default | Description |
| --- | --- | --- |
| `hour` | `5` | The hour the morning run sets today's edition. `install` writes it here too |
| `notify` | `true` | A notification when the paper arrives. The app posts it, so it carries the Inkwell name and opens the paper on click; a CLI-only install falls back to the system notifier |
| `prose` | `false` | Asks Claude Code (`claude -p`, no tools) to rewrite the headlines from the facts. Numbers it adds that aren't in the facts are dropped |
| `web` | `false` | Publishes each edition to one private claude.ai link |
| `theme` | `auto` | `auto` (follows your Mac's light or dark), or an unlocked theme (`firstlight`, `sunday`, `nocturne`, `sepia`, `gilt`, `century`) |
| `font` | `inkwell` | A free Google Font pairing: `inkwell`, `broadsheet`, `gazette`, `modern`, `bodoni`, `weekend`, `literary` |
| `repos` | `[]` | Extra git repositories for the repo report. Every repo an agent session ran in that week is included anyway |
| `latitude`, `longitude`, `place` | not set | Where the weather is for. Without them the paper takes your IP address when its timezone matches your Mac's (a VPN doesn't), and otherwise the city your timezone is named for. `inkwell location "Hobbs, New Mexico"` pins any town |
| `units` | `auto` | `metric`, `imperial`, or `auto` from your locale |
| `telemetry` | `off` | `anonymous` only after you accept the disclosure in Settings ▸ Privacy; never content or identifiers |
| `telemetryUrl` | the hosted endpoint | Where anonymous events go; https only |

Only commits under each repo's own `git config user.email` count as yours.

### Perks

Opening the paper is the whole requirement. Every morning in the read ledger counts toward the next theme, and a theme is kept once earned, even if the run breaks.

```bash
inkwell theme          # what's unlocked and what's next
inkwell theme sunday   # use one; the next edition picks it up
inkwell theme auto     # back to your Mac's light or dark
```

| Theme | Mornings to unlock |
| --- | --- |
| Auto | always |
| First Light | 3 |
| Sunday Paper | 7 |
| Nocturne | 14 |
| Sepia | 30 |
| Gilt | 60 |
| Century | 100 |

The command takes a name or an id (`sunday`, `Sunday Paper`, `sunday-paper`). Setting a theme you haven't earned is refused with the number of mornings still to go.

### Fonts

The paper's type is chosen with `font` in `config.json` or the `font` command. All seven pairings are free Google Fonts; the page loads only the chosen families and falls back to Georgia or your system's monospace if they can't be fetched.

| Pairing | Masthead | Body | Mono |
| --- | --- | --- | --- |
| `inkwell` | UnifrakturCook | Newsreader | JetBrains Mono |
| `broadsheet` | Playfair Display | Source Serif 4 | IBM Plex Mono |
| `gazette` | UnifrakturCook | Crimson Pro | Courier Prime |
| `modern` | DM Serif Display | Inter | JetBrains Mono |
| `bodoni` | Bodoni Moda | Lora | Space Mono |
| `weekend` | Abril Fatface | Lora | DM Mono |
| `literary` | Cormorant Garamond | EB Garamond | Inconsolata |

```bash
inkwell font              # list the pairings
inkwell font broadsheet   # set the next edition's type
inkwell font inkwell      # the default blackletter masthead
```

Fonts and themes are independent: any pairing works with any palette.

### Looks

The paper also has seven looks. `table` is the default: a sheet with paper grain, a fold and a shadow. The scenes put the same sheet in a place — every backdrop is gradients and inline SVG, so nothing is downloaded.

| Look | What it is |
| --- | --- |
| `table` | On the table: paper grain, a fold and shadows |
| `sky` | In the sky: daylight over a bank of cloud |
| `space` | Zero gravity: a sheet adrift over a nebula |
| `nomad` | Digital nomad: a warm dusk over the city |
| `overlook` | View overlooking: ridges and a low sun |
| `tropical` | Tropical landscape: sea, sun and two palms |
| `flat` | Flat: the page as it's always been |

```bash
inkwell style              # list the looks
inkwell style space        # set the next edition's look
inkwell style tropical     # sea, sun and two palms
inkwell restyle            # apply the current look to the newest edition
```

The menu bar app's Settings has the same list, and applying a look redraws the open paper at once.

### The paper on the web

This works as in the Omarchy version. A short background Claude Code session (`claude --bg`) gets only Read (inside the web copy's folder), Write (only on `web/link.txt`) and Artifact, in `dontAsk` mode. Before the first publish, run `claude` once in the data folder and accept the trust prompt. On Windows, use the native Claude Code install (`claude.exe`).

## Inkwell Pro

The free paper covers your agent logs, git and the weather. **Inkwell Pro** adds integrations for the rest of your day: your mail first, then Slack, Notion, Google Calendar and Basecamp. Each one reads your own accounts through [Composio](https://composio.dev), and only through read-only tools: the session it runs in can fetch, list and search, and nothing else.

Pro is built into the paper; there is nothing extra to install. Add your license key in the menu bar app's **Inkwell Pro** settings, or from a terminal:

```bash
inkwell pro activate <your license key> --url <your integrations service>
inkwell pro status     # License: set (…1a2b)  Service: …  Integrations: on
inkwell sources        # gmail  Gmail  (inkwell-pro)
```

The key is saved to `pro.json` beside the editions, mode `0600`, and is never printed. The Composio project key never travels with the paper. It is held by a small integrations service (`server/README.md` in this repo), which checks each license and gives every customer their own Composio identity. A key bought through the store keeps the same connected accounts across upgrades.

Turn an integration off in `config.json` with `"sources": { "gmail": { "enabled": false } }`.

Without a license, the free paper prints one “Your apps, in your paper” preview after the front: a banner in a dotted outline headed “Your apps, in your paper,” a table of five example integrations (Gmail, Slack, Notion, Google Calendar and Basecamp) and what each prints, a line pointing at the 25+ integrations in the library, a blurred example of the Mail Bag and the City as they would print (made-up mail and messages, marked as an example, never your own), and a **Get Inkwell Pro** button. It opens the menu bar app's Pro window (`inkwell://desks`), where Pro is bought or a key is added; on the published web copy it is plain text. If the integrations service turns a key away, the preview comes back and says why, and its button says what to do: **Renew Inkwell Pro** for a subscription that ended, **Upgrade Inkwell Pro** for a lifetime key from an earlier version, **Check your Pro key** for one that wasn't accepted. A separately installed `inkwell-pro` package from before is skipped.

**Where Pro goes next.** The agreed five-feature roadmap — The Editor's Brief, The Rack, Bound Volumes, The Clipping Service and The Newsroom — is in [`docs/ROADMAP.md`](docs/ROADMAP.md), with MoSCoW priorities, acceptance criteria and the order to build them.

### Writing your own source

Plugins use the interface Inkwell Pro's integrations are built on. List a package name or an absolute path in `config.json`'s `"plugins"`, and export:

```js
module.exports = {
  sources: [{
    id: "standup",
    name: "Standup",
    async collect({ key, from, to, net, config, dataDir }) {
      return {
        sections: [{ kicker: "Standup", headline: "3 blockers raised", deck: "", items: [{ time: "9:30 am", title: "Ada", detail: "Waiting on the API key", tag: "Blocked" }] }],
        meter: [{ label: "Blockers", value: "3" }],
        classifieds: [{ kind: "WANTED", text: "An API key for Ada." }]
      }
    }
  }]
}
```

Everything a source returns is treated as untrusted: it's cut to size, kept to plain strings and escaped on the page. A source that throws becomes a note in its own section, never a failed paper. Its headlines and items are added to the facts that `prose` is checked against.

## Data

| | macOS | Windows |
| --- | --- | --- |
| Editions, index, settings, web copy, read ledger, price cache | `~/Library/Application Support/Inkwell` | `%LOCALAPPDATA%\Inkwell` |
| Morning run log | same folder, `morning.log` | Task Scheduler history |

It reads, but never writes: `~/.claude/projects`, `~/.codex/sessions`, `~/.local/share/opencode/opencode.db` (read-only, for the model report), the git logs of your repos, and your wallpaper and dark-mode setting.

On macOS, everything the paper writes is readable only by you (folders 0700, files 0600). On Windows it lives under your own profile, which other standard users can't read.

## Privacy

The editions quote your prompts and commit subjects, so treat the data folder as you would your shell history. The read ledger (`reads.json`) keeps only the days you opened the paper, never what you read. The builder only goes to the network for public data: Open-Meteo, wttr.in when no place is set, and models.dev for prices when neither Inkwell nor OpenCode already has them. `--offline` keeps it entirely local. The page loads its typefaces from Google Fonts. With `prose` or `web` on, the edition's facts or the whole page go to Claude. Anonymous performance data is off by default; if you opt in in Settings ▸ Privacy, a small daily summary — app and OS version, build success and duration, settings pages, theme, Pro state and integration names — goes to the telemetry endpoint, with no content, paths, keys, location or identifier. `telemetry show` prints the exact payload; `telemetry off` clears the queue. The full disclosure is in [`docs/TELEMETRY.md`](docs/TELEMETRY.md).

That network list is the free paper. With a Pro integration on, that account's content — mail, messages, pages, events, to-dos — leaves the machine for your integrations service and Composio, which is a different promise. `--offline`, or an integration left off, is the way to keep it local.

The model report reads only model ids, token counts and costs from your agents' records; it never keeps their message text. OpenCode's recorded cost is used where it has one; the rest are list prices, so a subscription or a discount won't show in those estimates.

## Status

[![test](https://github.com/randyellis-wealthberry/inkwell/actions/workflows/test.yml/badge.svg)](https://github.com/randyellis-wealthberry/inkwell/actions/workflows/test.yml)

Every push is tested on macOS, Windows and Ubuntu, on Node 20 and 22. On each, CI runs the unit tests, builds an edition offline, checks the data folder is where that OS keeps it, and runs `status`, `latest`, `config` and `publish --dry-run`. On macOS and Windows it also installs and uninstalls the morning schedule (launchd and Task Scheduler).

Not covered by CI yet, because the runners have no desktop session or Claude login: notifications, the wallpaper and dark-mode lookup, your display name, and publishing to claude.ai. Those need a try on a real Mac and PC.

## Tests

```bash
npm test
```

## Building a release

```bash
npm run menubar:open  # build and install the menu bar app in /Applications
npm run menubar       # dist/macos/Inkwell.app
npm run bundle        # dist/standalone/inkwell, no Node needed at runtime
npm run pkg           # .pkg, .dmg, and Inkwell-menubar-<arch>.zip
```

`npm run pkg` needs macOS and builds for the machine's CPU; it builds the
standalone command and the menu bar app first. On a machine with no Apple
Developer ID certificate the package is unsigned; set
`SIGN_IDENTITY="Developer ID Installer: …"` to sign it, then notarize with
`notarytool` and staple the ticket. Set `APP_SIGN_IDENTITY="Developer ID
Application: …"` to sign the app bundle.

The GitHub release workflow builds the standalone binaries for macOS (arm64
and x64), Windows and Linux, publishes the npm package through trusted
publishing (OIDC), and attaches the `.pkg`/`.dmg` and the menu bar app zip.

The app icon lives in `menubar/Icon/AppIcon.icon`; edit it in Icon Composer,
then run `npm run icon` and `menubar/tools/icon_review.sh`. The menu bar mark
is drawn in `menubar/Sources/Inkwell/InkwellGlyph.swift`.

The Homebrew formula is generated and pushed separately; see
`packaging/homebrew/README.md` and `scripts/update-tap.sh`.

To ship a version, tag it and push the tag:

```bash
git tag v1.0.0
git push origin v1.0.0
```

The release workflow runs the tests, builds and attaches the standalone
archives and the macOS installers, publishes to npm through trusted
publishing (OIDC, configured for `release.yml`), and updates the Homebrew tap
when `HOMEBREW_TAP_TOKEN` is set.

## License

MIT
