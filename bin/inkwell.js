#!/usr/bin/env node
// Inkwell: a morning newspaper about yesterday's agent work and commits.
// The command list lives in ../lib/usage.js, so the bundled standalone build
// never has to read its own executable to print help.

"use strict"

const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const crypto = require("node:crypto")
const { execFileSync } = require("node:child_process")

const Model = require("../Model.js")
const P = require("../lib/platform.js")
const C = require("../lib/collect.js")
const { compose, factsText, prosePrompt, clock } = require("../lib/compose.js")
const { STYLES, renderEdition, renderIndex, renderIntegrations, renderShareCard, restyle, styleTokens, plainText } = require("../lib/render.js")
const { webCopy, fileChanges } = require("../lib/web.js")
const { LINK_MAX, CACHE_JSON_MAX } = require("../lib/fetch.js")
const { privately } = require("../lib/private.js")
const S = require("../lib/sources.js")
const Integrations = require("../lib/integrations.js")
const Pro = require("../lib/pro")
const Sections = require("../lib/sections.js")
const Wires = require("../lib/wires.js")
const PR = require("../lib/prices.js")
const Themes = require("../lib/themes.js")
const Fonts = require("../lib/fonts.js")
const Trend = require("../lib/trend.js")
const T = require("../lib/telemetry.js")
const Portrait = require("../lib/portrait.js")
const Inspiration = require("../lib/inspiration.js")
const { USAGE } = require("../lib/usage.js")

// A Node SEA executable runs this file from inside the binary: there is no
// script path to give launchd or Task Scheduler, so the scheduler calls the
// executable directly.
const STANDALONE = (() => {
  try { return require("node:sea").isSea() } catch (e) { return false }
})()

const DATA = P.migrateData()
const ED_DIR = path.join(DATA, "editions")
const INDEX_FILE = path.join(DATA, "editions.json")
const READ_FILE = path.join(DATA, "read")
const READS_FILE = path.join(DATA, "reads.json")

// What the last command was, so a thrown build can still record its failure.
let RUN = null

function telemetryEvent(cfg, event, props) {
  try { T.record(cfg, DATA, event, props) } catch (e) {}
}

function usage() {
  process.stdout.write(USAGE)
}

function flags(argv) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === "--date" || a === "--out" || a === "--prose-file" || a === "--hour" || a === "--days" || a === "--theme" || a === "--font" || a === "--look" || a === "--url") out[a.slice(2)] = argv[++i] || ""
    else if (a.startsWith("--")) out[a.slice(2)] = true
    else out._.push(a)
  }
  return out
}

function readJson(file) {
  try {
    if (fs.statSync(file).size > CACHE_JSON_MAX) return null
    return JSON.parse(fs.readFileSync(file, "utf8"))
  } catch (e) { return null }
}

function writeAtomic(file, text) {
  const tmp = file + ".tmp-" + process.pid
  fs.writeFileSync(tmp, text)
  fs.renameSync(tmp, file)
}

function loadIndex() {
  return Model.parseIndex(fs.existsSync(INDEX_FILE) ? fs.readFileSync(INDEX_FILE, "utf8") : "")
}

function yesterday() { return Model.shiftDateKey(Model.dateKeyFromDate(new Date()), -1) }

// The zone the paper is read in, so the service can print local times.
function zone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" } catch (e) { return "UTC" }
}

function openPath(target) {
  const argv = P.openCommand(target)
  if (!P.spawnDetached(argv)) process.stderr.write("Couldn't open " + target + "\n")
}

// ---- build ------------------------------------------------------------------------

function gather(key, opt, cfg, editionKey) {
  const net = !opt.offline
  // `key` is the day the paper reports on; `editionKey` is the morning it is
  // read. They differ by one, and only the read ledger cares about the edition.
  const edition = editionKey || key
  const from = Model.shiftDateKey(key, -6)
  const sessions = C.claudeSessions(from, key).concat(C.codexSessions(from, key)).sort((a, b) => a.firstAt - b.firstAt)
  const desk = C.repoDesk(Model.isWeekendEdition(key) ? from : Model.shiftDateKey(key, -2), key, sessions, cfg.repos)
    .filter(p => p.commits.length || p.dirty)
  const monthStart = key.slice(0, 8) + "01"
  const usage = C.claudeUsage(monthStart, key).concat(C.codexUsage(monthStart, key), C.opencodeUsage(monthStart, key))
  const trendFrom = Model.shiftDateKey(key, -13)
  const trendSessions = C.claudeSessions(trendFrom, key).concat(C.codexSessions(trendFrom, key))
  const trendUsage = C.claudeUsage(trendFrom, key).concat(C.codexUsage(trendFrom, key), C.opencodeUsage(trendFrom, key))
  const reads = loadReads()
  const theme = C.desktop()
  const chosen = Themes.resolve(cfg.theme, unlockMornings(Model.readTotal(reads.days, edition), cfg), theme.palette)
  if (chosen.id !== "auto") {
    theme.palette = chosen.palette
    theme.theme = chosen.name
  }
  theme.chosen = chosen.id
  theme.locked = chosen.locked
  return {
    key: key,
    editionKey: edition,
    home: P.home(),
    reader: C.reader(),
    theme: theme,
    font: cfg.font,
    paperStyle: cfg.style,
    paperTexture: cfg.texture,
    wallpaperImage: theme.wallpaperPath ? C.imageData(theme.wallpaperPath, 1920, 70) : "",
    kickoff: [], kickoffWeek: [],
    elevation: null, elevationTomorrow: null, easel: null, easelInstalled: false, easelTomorrow: null, munger: null, mungerTomorrow: null,
    sessions: sessions,
    usage: [],
    desk: desk,
    carrel: null,
    weather: C.weather(key, net, cfg),
    reads: reads,
    modelUsage: usage,
    prices: usage.length ? PR.load(DATA, net) : {},
    trend: Trend.compute(trendSessions, trendUsage, key, 14),
    week: {},
    proInstalled: false
  }
}

// Never through a shell, and never without a time limit. Run from the
// paper's own folder so the agent desk doesn't report it.
function askClaude(prompt, cwd) {
  const cmd = Model.proseCommand()
  try {
    return execFileSync(cmd[0], cmd.slice(1), { cwd: cwd, input: prompt, encoding: "utf8", timeout: Model.PROSE_TIMEOUT_MS, killSignal: "SIGKILL", stdio: ["pipe", "pipe", "ignore"], maxBuffer: 256 << 10, windowsHide: true })
  } catch (e) {
    return ""
  }
}

// Mornings that count toward unlocking themes. Developer Pro unlocks them
// all, so every theme can be tried; the perks ledger still shows real reads.
function unlockMornings(real, cfg) {
  return cfg.developer && cfg.developer.pro ? Math.max(real, Themes.THEMES.reduce((m, t) => Math.max(m, t.at), 0)) : real
}

// Yesterday's prompts and commits, for the portrait's mood.
function dayCounts(g, key) {
  return {
    prompts: g.sessions.reduce((n, s) => n + s.prompts.filter(p => p.key === key).length, 0),
    commits: g.desk.reduce((n, p) => n + p.commits.length, 0)
  }
}

// `portrait good|bad [date]` records a verdict on that edition's picture;
// `portrait test` runs the generator once; plain `portrait` prints how each
// provider has done.
async function portraitCommand(opt, cfg) {
  const dir = Portrait.folder(DATA)
  const verdict = opt._[0]
  if (verdict === "test") {
    privately(DATA)
    const pic = await Inspiration.picture(opt._[1] || yesterday(), Inspiration.settings(cfg).generator)
    let r = { ok: false, error: "Choose Recraft as the image service and add its key first." }
    if (pic && pic.problem) r = { ok: false, error: pic.problem }
    else if (pic) {
      const m = /^data:image\/(\w+);base64,(.*)$/.exec(pic.image)
      const file = path.join(DATA, "portrait-test." + (m[1] === "jpeg" ? "jpg" : m[1]))
      writeAtomic(file, Buffer.from(m[2], "base64"))
      r = { ok: true, path: file, photo: pic.scene, quote: pic.quote, provider: pic.provider }
    }
    process.stdout.write(JSON.stringify(r) + "\n")
    if (!r.ok) { process.stderr.write(r.error + "\n"); process.exit(1) }
    return
  }
  if (!verdict) {
    const s = Portrait.summary(Portrait.readRatings(dir))
    process.stdout.write(JSON.stringify({ folder: dir, photos: Portrait.listPhotos(dir).length, providers: s.providers, ratedPhotos: s.photos }, null, 2) + "\n")
    return
  }
  const key = opt._[1] || yesterday()
  if (!Portrait.VERDICTS.includes(verdict) || !Model.parseDateKey(key)) { process.stderr.write("inkwell: portrait good|bad [YYYY-MM-DD]\n"); process.exit(2) }
  const side = readJson(path.join(ED_DIR, key + ".json")) || {}
  if (!side.portrait) { process.stderr.write("inkwell: the " + key + " edition has no picture\n"); process.exit(1) }
  Portrait.recordRating(dir, { date: key, verdict: verdict, provider: side.portrait.provider, photo: side.portrait.photo })
  process.stdout.write("Noted: " + verdict + " for " + key + " (" + side.portrait.provider + ", " + side.portrait.photo + ")\n")
}

async function build(opt, cfg) {
  const startedAt = Date.now()
  // The paper is dated the morning it is read. What it reports is the day
  // before, so every content window stays on `key` and only the cover, the
  // file name and the index use `editionKey`.
  const editionKey = opt.date || Model.dateKeyFromDate(new Date())
  if (!Model.parseDateKey(editionKey)) { process.stderr.write("inkwell: bad --date " + editionKey + "\n"); process.exit(2) }
  const key = Model.shiftDateKey(editionKey, -1)
  const outDir = opt.out || DATA
  const edDir = path.join(outDir, "editions")
  privately(outDir)
  fs.mkdirSync(edDir, { recursive: true })

  const indexFile = path.join(outDir, "editions.json")
  const index = Model.parseIndex(fs.existsSync(indexFile) ? fs.readFileSync(indexFile, "utf8") : "")
  const g = gather(key, opt, cfg, editionKey)
  // The library is optional: no service, no page, and the paper is unchanged.
  g.integrations = await Integrations.library(cfg, !opt.offline)
  g.wireState = Wires.mark(DATA, ((g.integrations && g.integrations.integrations) || []).filter(i => i.connected).map(i => i.slug))
  g.sections = await Sections.library(cfg, { date: key, tz: zone() }, !opt.offline)
  const log = m => process.stderr.write("inkwell: " + m + "\n")
  // The Pro desks run when a license is set; plugins from config.json after.
  const sources = Pro.desks(cfg, DATA).concat(S.loadPlugins(cfg, DATA, log))
  g.proInstalled = S.hasPro(sources) || !!(cfg.developer && cfg.developer.pro)
  g.extras = await S.collectAll(sources, { key: key, from: Model.shiftDateKey(key, -6), to: key, net: !opt.offline, dataDir: DATA, cfg: cfg }, cfg)
  // "expired" or "refused" when the desks service turned the key away.
  g.proLicense = ((g.extras.desks || []).find(d => d.license) || {}).license || ""
  g.proAccepted = S.proAccepted(g.extras.desks) || !!(cfg.developer && cfg.developer.pro)
  g.index = index
  g.previous = readJson(path.join(edDir, Model.shiftDateKey(editionKey, -1) + ".json"))

  let ed = compose(g)
  if (opt["print-prompt"]) { process.stdout.write(prosePrompt(ed) + "\n"); return null }

  const facts = factsText(ed)
  let proseRaw = ""
  if (opt["prose-file"]) proseRaw = fs.readFileSync(opt["prose-file"], "utf8")
  else if (opt.prose || cfg.prose) proseRaw = askClaude(prosePrompt(ed), outDir)
  if (proseRaw) {
    g.prose = Model.cleanProse(proseRaw, facts)
    ed = compose(g)
  }

  // The headshot portrait is parked; the front page carries the day's
  // picture and quote instead.
  const heads = Inspiration.settings(cfg)
  // The picture is Pro, and costs a generation, so it needs a key the desks
  // service accepted this morning, not just a key saved on this machine.
  g.portrait = g.proAccepted && heads.enabled ? await Inspiration.picture(key, heads.generator) : null
  if (g.portrait && g.portrait.problem) { log("picture: " + g.portrait.problem + " The front page goes without one."); g.portrait = null }

  const sideFile = path.join(edDir, editionKey + ".json")
  const side = readJson(sideFile) || {}
  const hash = crypto.createHash("sha1").update(facts).digest("hex").slice(0, 16)
  const now = Date.now()
  let late = side.late || null
  if (side.hash && side.hash !== hash) late = { at: now, time: clock(now) }
  g.late = late

  ed = compose(g)
  let html = renderEdition(ed)
  g.minutes = Model.readingMinutes(Model.countWords(plainText(html)))
  ed = compose(g)
  html = renderEdition(ed)

  const file = path.join(edDir, editionKey + ".html")
  writeAtomic(file, html)
  if (g.integrations) writeAtomic(path.join(edDir, "integrations.html"), renderIntegrations(g.integrations, g.theme.palette, g.reader.name, Fonts.get(g.font), editionKey))
  // The share card beside it; the app snapshots it when Share is pressed.
  writeAtomic(path.join(edDir, editionKey + "-share.html"), renderShareCard(ed))
  const wx = g.weather && g.weather.raw ? Model.weatherDay(g.weather.raw, Model.shiftDateKey(key, 1)) : null
  writeAtomic(sideFile, JSON.stringify({
    date: key, firstBuiltAt: side.firstBuiltAt || now, builtAt: now, hash: hash, late: late,
    forecastTomorrow: wx ? { max: wx.max, min: wx.min, precip: wx.precip, code: wx.code } : null,
    headline: ed.lead.headline, prose: g.prose || null,
    portrait: g.portrait ? { provider: g.portrait.provider, photo: g.portrait.scene, quote: g.portrait.quote } : null
  }, null, 2) + "\n")

  const entry = { date: editionKey, title: ed.title, headline: ed.lead.headline, kicker: ed.lead.kicker, deck: ed.lead.deck || "", minutes: g.minutes, weekend: ed.weekend, late: !!late, builtAt: now, path: file }
  const list = index.filter(e => e.date !== editionKey).concat([entry]).sort((a, b) => a.date < b.date ? 1 : -1)
  writeAtomic(indexFile, JSON.stringify({ version: 1, editions: list }, null, 2) + "\n")
  writeAtomic(path.join(edDir, "index.html"), renderIndex(list, g.theme.palette, g.reader.name, Fonts.get(g.font)))
  writeAtomic(path.join(outDir, "latest.html"), "<!doctype html><meta charset=\"utf-8\"><meta http-equiv=\"refresh\" content=\"0; url=editions/" + list[0].date + ".html\"><title>" + Model.APP_NAME + "</title>\n")

  if (T.enabled(cfg)) {
    const ms = Date.now() - startedAt
    const duration = ms < 3000 ? "0-2" : ms < 6000 ? "3-5" : ms < 16000 ? "6-15" : ms < 61000 ? "16-60" : "60+"
    telemetryEvent(cfg, "build", { ok: "ok", duration })
    let proState = "free"
    if (["expired", "refused", "upgrade"].includes(g.proLicense)) proState = g.proLicense
    else if (g.proInstalled) proState = g.proAccepted ? "active" : "unverified"
    telemetryEvent(cfg, "pro", { state: proState })
    for (const d of (g.extras && g.extras.desks) || []) {
      telemetryEvent(cfg, "integration", { slug: d.id, connected: (d.state === "open" || d.state === "empty") ? "yes" : "no" })
    }
    await T.flush(cfg, DATA, !opt.offline)
  }
  const result = { date: editionKey, path: file, headline: entry.headline, minutes: entry.minutes, late: !!late, prose: !!g.prose }
  process.stdout.write(JSON.stringify(result) + "\n")
  return result
}

// ---- publish -----------------------------------------------------------------------

function readLink(file) {
  let fd
  try {
    fd = fs.openSync(file, "r")
    const buf = Buffer.alloc(LINK_MAX)
    return buf.toString("utf8", 0, fs.readSync(fd, buf, 0, LINK_MAX, 0)).trim()
  } catch (e) {
    return ""
  } finally {
    if (fd !== undefined) fs.closeSync(fd)
  }
}

function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) }

function runCapture(argv, cwd) {
  try {
    return { ok: true, out: execFileSync(argv[0], argv.slice(1), { cwd: cwd, encoding: "utf8", timeout: 60000, killSignal: "SIGKILL", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 20, windowsHide: true }) }
  } catch (e) {
    return { ok: false, out: (String(e.stdout || "") + String(e.stderr || "")).slice(-8192) }
  }
}

// Claude Code's permission rules spell an absolute path with a leading
// double slash, and on Windows as //c/Users/… with forward slashes.
function rulePath(dir) {
  if (process.platform === "win32") return String(dir).replace(/^([A-Za-z]):/, (m, d) => "/" + d.toLowerCase()).replace(/\\/g, "/")
  return dir
}

function publish(opt) {
  const fail = message => { process.stdout.write(JSON.stringify({ ok: false, error: message }) + "\n"); process.exitCode = 1; return null }
  const webDir = path.join(DATA, "web")
  const stateFile = path.join(webDir, "state.json")
  const linkFile = path.join(webDir, "link.txt")
  privately(DATA)

  const index = loadIndex()
  const entry = opt.date ? index.find(e => e.date === opt.date) : index[0]
  if (!entry) return fail("No edition to publish yet.")

  const copy = webCopy(fs.readFileSync(path.join(ED_DIR, entry.date + ".html"), "utf8"))
  const state = readJson(stateFile) || {}
  fs.rmSync(path.join(webDir, "img"), { recursive: true, force: true })
  fs.mkdirSync(path.join(webDir, "img"), { recursive: true })
  for (const im of copy.images) fs.writeFileSync(path.join(webDir, im.path), im.data)
  fs.writeFileSync(path.join(webDir, "index.html"), copy.html)
  fs.rmSync(linkFile, { force: true })

  const files = copy.images.map(im => im.path)
  const changes = fileChanges(state.files, files)
  const cmd = Model.publishCommand(rulePath(webDir), Model.publishPrompt({ url: Model.artifactUrl(state.url), files: changes.keep, remove: changes.remove }))
  if (opt["dry-run"]) { process.stdout.write(JSON.stringify({ ok: true, dryRun: true, date: entry.date, command: cmd }, null, 2) + "\n"); return null }

  const started = runCapture(cmd, DATA)
  if (/not trusted/i.test(started.out)) return fail("Claude Code doesn't trust " + DATA + " yet. Run claude there once and accept.")
  const id = (started.out.match(/claude stop ([0-9a-f]{6,})/) || [])[1]
  if (!id) return fail("Claude Code didn't start: " + started.out.trim().split("\n").pop())

  let answer = ""
  const deadline = Date.now() + Model.PUBLISH_TIMEOUT_MS
  while (Date.now() < deadline) {
    answer = readLink(linkFile)
    if (answer) break
    sleep(3000)
  }
  runCapture(["claude", "stop", id], DATA)
  runCapture(["claude", "rm", id], DATA)

  const link = Model.artifactUrl(answer)
  if (!link) return fail(answer ? answer.split("\n")[0].slice(0, 200) : "Claude didn't hand back a link in time.")
  fs.writeFileSync(stateFile, JSON.stringify({ url: link, date: entry.date, files: files, publishedAt: Date.now() }, null, 2) + "\n")
  process.stdout.write(JSON.stringify({ ok: true, date: entry.date, url: link }) + "\n")
  return link
}

// ---- the morning run ----------------------------------------------------------------

// Run by the scheduler at the hour, on wake and at logon. It sets yesterday's
// edition once, then stays quiet until tomorrow.
async function morning(cfg) {
  // Today's paper, about yesterday. The run is skipped once today's edition
  // exists, so a late wake-up still sets it and a second run does nothing.
  const key = Model.dateKeyFromDate(new Date())
  const now = new Date()
  if (now.getHours() < cfg.hour) return
  if (loadIndex().some(e => e.date === key)) return
  const r = await build({}, cfg)
  if (!r) return
  telemetryEvent(cfg, "morning", { ok: "ok" })
  if (cfg.notify) {
    // The app owns the banner when it is installed, so it carries the Inkwell
    // name and opens the paper on click. CLI-only installs keep osascript.
    // -b targets the app's bundle, because other local builds may also claim
    // the inkwell scheme.
    const opened = runCapture(["open", "-b", "com.wealthberrylabs.inkwell.menubar", "inkwell://paper-ready"])
    if (!opened.ok) {
      const t = P.toastCommand("Your paper is here", r.headline + " · " + Model.readingLine(r.minutes))
      P.spawnDetached(t.argv, t.env)
    }
  }
  if (cfg.web) publish({})
}

// The ledger of mornings the paper was opened. Older builds kept only the last
// edition read, so the first run seeds today from that marker's own timestamp.
function loadReads() {
  const ledger = Model.parseReads(fs.existsSync(READS_FILE) ? fs.readFileSync(READS_FILE, "utf8") : "")
  if (!Object.keys(ledger.days).length) {
    try {
      const key = fs.readFileSync(READ_FILE, "utf8").trim()
      const at = Math.round(fs.statSync(READ_FILE).mtimeMs)
      if (Model.parseDateKey(key)) ledger.days[Model.dateKeyFromDate(new Date(at))] = at
    } catch (e) {}
  }
  return ledger
}

function status() {
  const index = loadIndex()
  const latest = index[0] || null
  let read = ""
  try { read = fs.readFileSync(READ_FILE, "utf8").trim() } catch (e) {}
  const ledger = loadReads()
  const today = Model.dateKeyFromDate(new Date())
  const web = readJson(path.join(DATA, "web", "state.json")) || {}
  process.stdout.write(JSON.stringify({
    latest: latest ? latest.date : "", headline: latest ? latest.headline : "", unread: !!latest && read < latest.date,
    editions: index.length, readDays: Object.keys(ledger.days).length, run: Model.readRun(ledger.days, today),
    checkedToday: !!ledger.days[today], web: Model.artifactUrl(web.url) || "", data: DATA
  }) + "\n")
}

function markRead(key) {
  try { privately(DATA); fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(READ_FILE, key + "\n") } catch (e) {}
  try {
    const ledger = loadReads()
    const now = new Date()
    const day = Model.dateKeyFromDate(now)
    const fresh = !ledger.days[day]
    if (fresh) ledger.days[day] = now.getTime()
    if (fresh || !fs.existsSync(READS_FILE)) writeAtomic(READS_FILE, JSON.stringify(ledger, null, 2) + "\n")
  } catch (e) {}
}

// ---- perks -----------------------------------------------------------------------------

// `theme` with no id lists the earned themes and where the next one sits.
// With an id, it sets the paper's theme if the habit has earned it.
// `restyle [--date D]`: the newest (or that) edition, and the bound volume,
// in today's theme and font, in place. Settings calls it after a theme or
// font change, so the paper changes at once instead of after a full build.
// `restyle --preview --theme T --font F` writes nothing: it only answers
// with the tokens, so the Paper window can show a theme before it's applied.
function restyleCommand(opt, cfg) {
  if (opt.preview) {
    const theme = C.desktop()
    const reads = Model.readTotal(loadReads().days, Model.dateKeyFromDate(new Date()))
    const chosen = Themes.resolve(opt.theme || cfg.theme, unlockMornings(reads, cfg), theme.palette)
    const look = opt.look || cfg.style
    process.stdout.write(JSON.stringify({ theme: chosen.id, font: Fonts.get(opt.font || cfg.font).id, look: look || "table", style: styleTokens(chosen.palette || theme.palette, opt.font || cfg.font, look, cfg.texture) }) + "\n")
    return
  }
  const index = loadIndex()
  const key = opt.date || (index[0] && index[0].date)
  const file = key && path.join(ED_DIR, key + ".html")
  let html = ""
  try { html = fs.readFileSync(file, "utf8") } catch (e) {}
  if (!html) { process.stderr.write("inkwell: no edition to restyle\n"); process.exit(1) }
  const theme = C.desktop()
  const chosen = Themes.resolve(cfg.theme, unlockMornings(Model.readTotal(loadReads().days, key), cfg), theme.palette)
  const out = restyle(html, chosen.palette || theme.palette, cfg.font, cfg.style, cfg.texture)
  if (!out) { process.stderr.write("inkwell: that edition is too old to restyle; build it again\n"); process.exit(1) }
  writeAtomic(file, out)
  const card = path.join(ED_DIR, key + "-share.html")
  try { const c = restyle(fs.readFileSync(card, "utf8"), chosen.palette || theme.palette, cfg.font, cfg.style, null); if (c) writeAtomic(card, c) } catch (e) {}
  writeAtomic(path.join(ED_DIR, "index.html"), renderIndex(index, chosen.palette || theme.palette, C.reader().name, Fonts.get(cfg.font)))
  // The tokens let an open Paper window take the change without reloading.
  process.stdout.write(JSON.stringify({ date: key, path: file, theme: chosen.id, font: cfg.font, look: cfg.style || "table", style: styleTokens(chosen.palette || theme.palette, cfg.font, cfg.style, cfg.texture) }) + "\n")
}

function themeCommand(opt, cfg) {
  const ledger = loadReads()
  const today = Model.dateKeyFromDate(new Date())
  const mornings = unlockMornings(Model.readTotal(ledger.days, today), cfg)
  const picked = Themes.resolve(cfg.theme, mornings, null)
  const want = opt._[0]
  const saveTheme = id => {
    const file = P.configFile()
    const saved = readJson(file) || {}
    privately(DATA)
    fs.mkdirSync(DATA, { recursive: true })
    writeAtomic(file, JSON.stringify(Object.assign({}, P.DEFAULTS, saved, { theme: id }), null, 2) + "\n")
    telemetryEvent(cfg, "theme", { id: id })
  }
  if (want) {
    const key = String(want).toLowerCase()
    if (key === "auto") {
      saveTheme("auto")
      process.stdout.write("Theme set to Auto. The next edition will follow your Mac's light or dark.\n")
      return
    }
    const t = Themes.byId(want)
    if (!t) {
      process.stderr.write('No theme "' + want + '". Try: ' + Themes.THEMES.map(x => x.id).join(", ") + ", or auto.\n")
      process.exit(2)
    }
    if (t.at > mornings) {
      process.stderr.write(t.name + " unlocks at " + t.at + " mornings; you're at " + mornings + ". Keep opening the paper.\n")
      process.exit(2)
    }
    saveTheme(t.id)
    process.stdout.write("Theme set to " + t.name + ". The next edition will use it.\n")
    return
  }
  const p = Themes.perks(mornings, picked.id)
  const list = [{ id: "auto", name: "Auto", at: 0, unlocked: true, active: picked.id === "auto", remaining: 0 }].concat(p.themes)
  if (opt.json) {
    process.stdout.write(JSON.stringify({ theme: cfg.theme, mode: picked.mode, active: picked.id, activeName: picked.name, mornings: mornings, themes: list }, null, 2) + "\n")
    return
  }
  const label = picked.mode === "auto" ? "auto" : "chosen"
  process.stdout.write("Mode: " + label + " · using " + picked.name + "\n\n")
  const pad = (s, n) => String(s) + " ".repeat(Math.max(0, n - String(s).length))
  for (const t of list) {
    const when = t.at ? t.at + " mornings" : "always"
    const state = t.active ? "in use" : t.unlocked ? "unlocked" : t.remaining + " to go"
    process.stdout.write(pad(t.id, 12) + pad(t.name, 16) + pad(when, 13) + state + "\n")
  }
  if (p.next) process.stdout.write("\nNext: " + p.next.name + " at " + p.next.at + " mornings (" + p.next.remaining + " to go).\n")
}

// `font` lists the free Google Font pairings; with an id it sets the next
// edition's type. No unlocking here: every pairing is free.
// `style [id]`: the paper on a table, in one of the scenes, or flat.
const STYLE_NOTES = {
  table: "On the table: paper grain, a fold and shadows",
  sky: "In the sky: daylight over a bank of cloud",
  space: "Zero gravity: a sheet adrift over a nebula",
  nomad: "Digital nomad: a warm dusk over the city",
  overlook: "View overlooking: ridges and a low sun",
  tropical: "Tropical landscape: sea, sun and two palms",
  flat: "Flat: the page as it's always been"
}
function styleCommand(opt, cfg) {
  const want = opt._[0]
  if (!want) {
    for (const id of STYLES) process.stdout.write(id.padEnd(10) + (STYLE_NOTES[id] || id) + ((cfg.style || "table") === id ? " · in use" : "") + "\n")
    return
  }
  if (!STYLES.includes(want)) { process.stderr.write('No style "' + want + '". Try: ' + STYLES.join(", ") + "\n"); process.exit(2) }
  const file = P.configFile()
  const saved = readJson(file) || {}
  privately(DATA)
  fs.mkdirSync(DATA, { recursive: true })
  writeAtomic(file, JSON.stringify(Object.assign({}, P.DEFAULTS, saved, { style: want }), null, 2) + "\n")
  process.stdout.write("Style set to " + want + ".\n")
}

// `texture` lists grain and creases; `texture grain on|off` and
// `texture creases on|off` set one. `restyle` (or the app) puts the newest
// edition in it at once.
function textureCommand(opt, cfg) {
  const kind = opt._[0]
  const now = cfg.texture || { grain: false, creases: false }
  if (!kind) {
    process.stdout.write("grain     " + (now.grain ? "on" : "off") + "   noise over the whole sheet\n")
    process.stdout.write("creases   " + (now.creases ? "on" : "off") + "   folds and handling marks\n")
    return
  }
  const value = String(opt._[1] || "").toLowerCase()
  if (!["grain", "creases"].includes(kind) || !["on", "off"].includes(value)) {
    process.stderr.write("inkwell: texture grain on|off, or texture creases on|off\n")
    process.exit(2)
  }
  const file = P.configFile()
  const saved = readJson(file) || {}
  const texture = Object.assign({ grain: false, creases: false }, saved.texture && typeof saved.texture === "object" ? saved.texture : {}, { [kind]: value === "on" })
  privately(DATA)
  fs.mkdirSync(DATA, { recursive: true })
  writeAtomic(file, JSON.stringify(Object.assign({}, P.DEFAULTS, saved, { texture }), null, 2) + "\n")
  process.stdout.write((kind === "grain" ? "Grain" : "Creases") + " " + value + ".\n")
}

function fontCommand(opt, cfg) {
  const current = Fonts.get(cfg.font)
  const want = opt._[0]
  if (want) {
    const f = Fonts.byId(want)
    if (!f) {
      process.stderr.write('No font "' + want + '". Try: ' + Fonts.FONTS.map(x => x.id).join(", ") + "\n")
      process.exit(2)
    }
    const file = P.configFile()
    const saved = readJson(file) || {}
    privately(DATA)
    fs.mkdirSync(DATA, { recursive: true })
    writeAtomic(file, JSON.stringify(Object.assign({}, P.DEFAULTS, saved, { font: f.id }), null, 2) + "\n")
    process.stdout.write("Font set to " + f.name + ". The next edition will use it.\n")
    return
  }
  if (opt.json) {
    process.stdout.write(JSON.stringify({
      font: current.id,
      fonts: Fonts.FONTS.map(f => ({ id: f.id, name: f.name, blurb: f.blurb, active: f.id === current.id }))
    }, null, 2) + "\n")
    return
  }
  const pad = (s, n) => String(s) + " ".repeat(Math.max(0, n - String(s).length))
  for (const f of Fonts.FONTS) {
    process.stdout.write(pad(f.id, 12) + pad(f.name, 13) + f.blurb + (f.id === current.id ? " · in use" : "") + "\n")
  }
}

// ---- scheduling ------------------------------------------------------------------------

// `trend` prints the last two weeks of prompts and tokens, with a forecast.
function trendCommand(opt) {
  const days = Model.intSetting(opt.days, 14, 7, 31)
  const end = opt.date && Model.parseDateKey(opt.date) ? opt.date : Model.dateKeyFromDate(new Date())
  const from = Model.shiftDateKey(end, -(days - 1))
  const sessions = C.claudeSessions(from, end).concat(C.codexSessions(from, end))
  const usage = C.claudeUsage(from, end).concat(C.codexUsage(from, end), C.opencodeUsage(from, end))
  const t = Trend.compute(sessions, usage, end, days)
  if (opt.json) {
    process.stdout.write(JSON.stringify(t, null, 2) + "\n")
    return
  }
  process.stdout.write(t.headline + "\n" + t.blurb + "\n")
}

function install(opt, cfg) {
  const hour = opt.hour !== undefined ? Model.intSetting(opt.hour, 5, 0, 23) : cfg.hour
  const node = P.stableNode(process.execPath)
  const script = STANDALONE ? "" : P.stableScript(path.resolve(__filename))
  privately(DATA)
  fs.mkdirSync(DATA, { recursive: true })
  const cfgFile = P.configFile()
  const saved = readJson(cfgFile) || {}
  if (saved.hour !== hour || !fs.existsSync(cfgFile)) writeAtomic(cfgFile, JSON.stringify(Object.assign({}, P.DEFAULTS, saved, { hour: hour }), null, 2) + "\n")

  if (process.platform === "darwin") {
    const plist = P.launchdPath()
    fs.mkdirSync(path.dirname(plist), { recursive: true })
    const uid = String(process.getuid())
    // The job was called com.wealthberrylabs.inkwell-daily until 2.0. Retire
    // it, or it keeps firing at a command that is no longer there.
    const legacy = path.join(path.dirname(plist), "com.wealthberrylabs.inkwell-daily.plist")
    if (fs.existsSync(legacy)) {
      runCapture(["launchctl", "bootout", "gui/" + uid, legacy])
      fs.rmSync(legacy, { force: true })
    }
    runCapture(["launchctl", "bootout", "gui/" + uid, plist])
    fs.writeFileSync(plist, P.launchdPlist(node, script, hour, DATA), { mode: 0o644 })
    const r = runCapture(["launchctl", "bootstrap", "gui/" + uid, plist])
    if (!r.ok) { process.stderr.write("launchctl bootstrap failed:\n" + r.out + "\n"); process.exit(1) }
    process.stdout.write("The paper will be set each morning at " + hour + ":00 (or when your Mac next wakes).\nlaunchd job: " + plist + "\n")
  } else if (process.platform === "win32") {
    const xml = path.join(os.tmpdir(), "inkwell-task-" + process.pid + ".xml")
    // schtasks wants the XML in UTF-16 with a byte-order mark.
    fs.writeFileSync(xml, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(P.taskXml(node, script, hour), "utf16le")]))
    const r = runCapture(["schtasks.exe", "/Create", "/F", "/TN", P.TASK_NAME, "/XML", xml])
    fs.rmSync(xml, { force: true })
    if (!r.ok) { process.stderr.write("schtasks failed:\n" + r.out + "\n"); process.exit(1) }
    process.stdout.write("The paper will be set each morning at " + hour + ":00 (or at your next sign-in).\nScheduled task: " + P.TASK_NAME + "\n")
  } else {
    const cmd = JSON.stringify(node) + " " + (script ? JSON.stringify(script) + " " : "") + "morning"
    process.stdout.write("On Linux, add this to your crontab (crontab -e):\n0 " + hour + " * * * " + cmd + "\n")
  }
}

// `location` says where the weather is for. With a place, it pins one — any
// town, not just the city its timezone is named for — and with `--clear` it
// hands the choice back to the machine.
function locationCommand(opt, cfg) {
  const file = P.configFile()
  const saved = () => readJson(file) || {}
  const write = values => {
    privately(DATA)
    fs.mkdirSync(DATA, { recursive: true })
    writeAtomic(file, JSON.stringify(Object.assign({}, P.DEFAULTS, values), null, 2) + "\n")
  }
  if (opt.clear) {
    const values = saved()
    delete values.latitude
    delete values.longitude
    delete values.place
    write(values)
    process.stdout.write("Weather location handed back to the machine: the next edition follows its IP address when that agrees with its timezone, else the zone's own city.\n")
    return
  }
  const want = opt._.join(" ").trim()
  if (!want) {
    const pinned = cfg.latitude !== null && cfg.latitude !== undefined && cfg.longitude !== null && cfg.longitude !== undefined
    if (pinned) process.stdout.write("Weather location: " + (cfg.place || "a pinned place") + " (" + cfg.latitude + ", " + cfg.longitude + ")\n")
    else process.stdout.write("Weather location: automatic — your IP address when its zone matches " + (C.systemZone() || "the machine's timezone") + ", else " + (C.zonePlace(C.systemZone()) || "the zone's city") + "\n")
    process.stdout.write('Set it with `inkwell location "Hobbs, New Mexico"`, or unpin it with `location --clear`.\n')
    return
  }
  const hit = C.geocodePlace(want)
  if (!hit) {
    process.stderr.write('Couldn\'t find a place called "' + want + '". Check the spelling, or the connection, and try a town with its region: `inkwell location "Hobbs, New Mexico"`.\n')
    process.exit(1)
  }
  write(Object.assign(saved(), { latitude: hit.latitude, longitude: hit.longitude, place: hit.place }))
  process.stdout.write("Weather location set to " + hit.place + " (" + hit.latitude.toFixed(2) + ", " + hit.longitude.toFixed(2) + ").\n")
}

function uninstall() {
  if (process.platform === "darwin") {
    const plist = P.launchdPath()
    const legacy = path.join(path.dirname(plist), "com.wealthberrylabs.inkwell-daily.plist")
    runCapture(["launchctl", "bootout", "gui/" + process.getuid(), legacy])
    fs.rmSync(legacy, { force: true })
    runCapture(["launchctl", "bootout", "gui/" + process.getuid(), plist])
    fs.rmSync(plist, { force: true })
  } else if (process.platform === "win32") {
    runCapture(["schtasks.exe", "/Delete", "/F", "/TN", P.TASK_NAME])
  }
  process.stdout.write("The morning run is off. Your editions are still in " + DATA + "\n")
}

// ---- main ------------------------------------------------------------------------------

// `config` prints settings, so a credential must never leave the machine here.
// Match by name rather than by path, so a new secret is covered the day it is
// added, and mask rather than drop it, so a reader can still see one is set.
const SECRET_NAME = /^(license|licence|licensekey|apikey|key|token|secret|password)$/i

function maskSecret(v) {
  if (typeof v !== "string" || !v) return v
  return v.length <= 8 ? "…" : v.slice(0, 4) + "…" + v.slice(-4)
}

function redact(value) {
  if (Array.isArray(value)) return value.map(redact)
  if (!value || typeof value !== "object") return value
  const out = {}
  for (const [k, v] of Object.entries(value)) out[k] = SECRET_NAME.test(k) ? maskSecret(v) : redact(v)
  return out
}

// `telemetry` shows the opt-in state; `on --accept` turns it on, `off` clears
// the queue, `show` prints the next payload, `send` sends now. `record` is how
// the app adds a settings or onboarding event.
async function telemetryCommand(opt, cfg) {
  const sub = opt._[0]
  const file = P.configFile()
  const save = patch => {
    const saved = readJson(file) || {}
    privately(DATA)
    fs.mkdirSync(DATA, { recursive: true })
    writeAtomic(file, JSON.stringify(Object.assign({}, P.DEFAULTS, saved, patch), null, 2) + "\n")
  }
  if (sub === "on") {
    if (!opt.accept) {
      process.stdout.write("Anonymous performance data, version " + T.DISCLOSURE_VERSION + ".\n" +
        "Sends app version, OS, build success and duration, settings pages, theme, Pro state and integration names.\n" +
        "No content, paths, names, keys, location or identifiers. Batched once a day, 1 KB, kept 7 days locally.\n" +
        "Read docs/TELEMETRY.md. Re-run with --accept to turn it on.\n")
      process.exit(2)
    }
    save({ telemetry: "anonymous" })
    T.consent(DATA)
    process.stdout.write("Anonymous performance data is on. Turn it off any time with `inkwell telemetry off`.\n")
    return
  }
  if (sub === "off") {
    save({ telemetry: "off" })
    T.clear(DATA)
    process.stdout.write("Anonymous performance data is off; the queue is cleared.\n")
    return
  }
  if (sub === "show") {
    const { json } = T.payload(cfg, DATA)
    process.stdout.write((json || '{"v":1,"events":[]}') + "\n")
    return
  }
  if (sub === "send") {
    const r = await T.flush(cfg, DATA, true, true)
    process.stdout.write(r.sent ? "Sent " + r.sent + " event(s).\n" : "Nothing sent: " + r.reason + ".\n")
    return
  }
  if (sub === "record") {
    const event = String(opt._[1] || "")
    const props = {}
    for (const pair of opt._.slice(2)) {
      const i = pair.indexOf("=")
      if (i > 0) props[pair.slice(0, i)] = pair.slice(i + 1)
    }
    T.record(cfg, DATA, event, props)
    return
  }
  const s = T.status(cfg, DATA)
  process.stdout.write("Anonymous performance data: " + (s.enabled ? "on" : "off") + "\n")
  if (s.enabled) process.stdout.write("Endpoint: " + (s.endpoint || "not set") + "\nQueued: " + s.queued + " · last sent: " + (s.lastSent || "never") + "\n")
  process.stdout.write("Disclosure: version " + T.DISCLOSURE_VERSION + " · docs/TELEMETRY.md\n`telemetry on --accept`, `off`, `show`, `send`.\n")
}

// `pro activate <key> [--url U]` saves the license (and optionally the desks
// service) to pro.json, 0600. `pro status` says what is set, never the key.
function proCommand(opt, cfg) {
  const sub = opt._[0]
  if (sub === "activate") {
    const key = String(opt._[1] || "").trim()
    if (!key) { process.stderr.write("inkwell: pro activate <your license key> [--url <integrations service>]\n"); process.exit(2) }
    const url = typeof opt.url === "string" ? opt.url.trim() : undefined
    if (url !== undefined && !require("../lib/pro/client").secure(url)) {
      process.stderr.write("inkwell: the integrations service must use https (http only for this machine).\n"); process.exit(2)
    }
    const file = Pro.write({ license: key, url }, DATA)
    const now = Pro.settings(DATA, cfg)
    process.stdout.write("Saved to " + file + ".\n" + (now.licensed
      ? "Your five integrations open with the next edition.\n"
      : "No integrations service is set yet; add one with --url.\n"))
    return
  }
  if (sub === "status" || !sub) {
    const s = Pro.settings(DATA, cfg)
    if (!s.license) { process.stdout.write("Inkwell Pro is not activated. Run `inkwell pro activate <your license key>`.\n"); process.exit(1) }
    process.stdout.write("License: set\nService: " + (s.url || "not set") + "\nIntegrations: " + (s.licensed ? "on" : "off") + "\n")
    return
  }
  process.stderr.write("inkwell: pro activate <key> [--url U] | pro status\n")
  process.exit(2)
}

async function main() {
  const argv = process.argv.slice(2)
  const cmd = argv[0] && !argv[0].startsWith("-") ? argv.shift() : "help"
  const opt = flags(argv)
  const cfg = P.readConfig()
  RUN = { cmd, cfg }
  switch (cmd) {
    case "build": await build(opt, cfg); break
    case "morning": await morning(cfg); break
    case "sources": {
      const found = Pro.desks(cfg, DATA).concat(S.loadPlugins(cfg, DATA, m => process.stderr.write(m + "\n")))
      process.stdout.write(found.length ? found.map(s => s.id + "\t" + s.name + "\t(" + s.plugin + ")").join("\n") + "\n" : "No integrations or plugin sources. The free paper reports agent logs, git and the weather; `inkwell pro activate <key>` adds the five Pro integrations.\n")
      break
    }
    case "open": {
      const index = loadIndex()
      const key = opt._[0] || (index[0] && index[0].date)
      const file = key && path.join(ED_DIR, key + ".html")
      if (!file || !fs.existsSync(file)) { process.stderr.write("No edition yet. Set one with: inkwell build\n"); process.exit(1) }
      markRead(key)
      // The menu bar app shows the paper in its own window; it only needs
      // the morning marked and the path.
      if (opt["no-browser"]) process.stdout.write(file + "\n")
      else openPath(file)
      break
    }
    case "index": {
      const file = path.join(ED_DIR, "index.html")
      if (!fs.existsSync(file)) { process.stderr.write("No editions yet.\n"); process.exit(1) }
      openPath(file)
      break
    }
    case "latest": { const e = loadIndex()[0]; if (e) process.stdout.write(path.join(ED_DIR, e.date + ".html") + "\n"); break }
    case "status": status(); break
    case "setup": {
      const today = Model.dateKeyFromDate(new Date())
      const from = Model.shiftDateKey(today, -7)
      const claude = C.claudeSessions(from, today)
      const codex = C.codexSessions(from, today)
      const desk = C.repoDesk(from, today, claude.concat(codex), cfg.repos)
      const zone = C.systemZone()
      process.stdout.write(JSON.stringify({
        claude: claude.length,
        codex: codex.length,
        opencode: C.opencodeUsage(from, today).length,
        repos: desk.filter(p => p.commits.length > 0).length,
        place: cfg.place || C.zonePlace(zone) || ""
      }) + "\n")
      break
    }
    case "theme": themeCommand(opt, cfg); break
    case "restyle": restyleCommand(opt, P.readConfig()); break
    case "style": styleCommand(opt, cfg); break
    case "texture": textureCommand(opt, cfg); break
    case "font": fontCommand(opt, cfg); break
    case "trend": trendCommand(opt); break
    case "portrait": await portraitCommand(opt, cfg); break
    case "publish": publish(opt); break
    case "web": { const s = readJson(path.join(DATA, "web", "state.json")) || {}; const u = Model.artifactUrl(s.url); if (u) process.stdout.write(u + "\n"); break }
    case "install": install(opt, cfg); break
    case "uninstall": uninstall(); break
    case "pro": proCommand(opt, cfg); break
    case "config": process.stdout.write(P.configFile() + "\n" + JSON.stringify(redact(cfg), null, 2) + "\n"); break
    case "telemetry": await telemetryCommand(opt, cfg); break
    case "location": locationCommand(opt, cfg); break
    default: usage()
  }
}

main().catch(e => {
  if (RUN && (RUN.cmd === "build" || RUN.cmd === "morning")) telemetryEvent(RUN.cfg, "build", { ok: "fail" })
  process.stderr.write(String(e && e.stack || e) + "\n")
  process.exit(1)
})
