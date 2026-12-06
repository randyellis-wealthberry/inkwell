// Prints the edition as one self-contained page: a broadsheet in the theme's
// own colours, set on the wallpaper like a window. Pure — an edition object
// in, HTML out.

"use strict"

const Model = require("../Model.js")
const Fonts = require("./fonts.js")
const Trend = require("./trend.js")
const Brands = require("./brands.js")

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])
}

// A number from a deck or a log, or nothing.
function num(n) {
  const v = Number(n)
  return isFinite(v) ? String(Math.round(v)) : ""
}

function compact(n) {
  const v = Number(n) || 0
  if (v >= 1e9) return (v / 1e9).toFixed(1).replace(/\.0$/, "") + "B"
  if (v >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, "") + "M"
  if (v >= 1e3) return (v / 1e3).toFixed(1).replace(/\.0$/, "") + "k"
  return String(Math.round(v))
}

function money(n) {
  const v = Number(n)
  if (!isFinite(v)) return "—"
  if (v > 0 && v < 0.01) return "<$0.01"
  return "$" + v.toFixed(2)
}

const SOURCE_NAMES = { claude: "Claude Code", codex: "Codex", opencode: "OpenCode" }

// Only the pictures the builder made itself: a JPEG, PNG or WebP data URI.
function img(src) {
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(String(src || "")) ? String(src) : ""
}

// Backticked commands in the copy become code.
function rich(s) {
  return esc(s).replace(/`([^`]+)`/g, "<code>$1</code>")
}

function tokens(p) {
  const c = p || {}
  const light = c.mode === "light"
  return {
    scheme: light ? "light" : "dark",
    paper: c.background || "#1a1b26",
    deep: c.darkBackground || "#13141c",
    ink: c.brightForeground || c.foreground || "#c0caf5",
    soft: c.foreground || "#a9b1d6",
    faint: c.darkForeground || c.muted || "#565f89",
    rule: c.muted || "#414868",
    accent: c.accent || "#7aa2f7",
    gold: c.yellow || "#e0af68",
    red: c.red || "#f7768e",
    green: c.green || "#9ece6a"
  }
}

function hexA(hex, a) {
  const n = parseInt(String(hex).slice(1), 16)
  return "rgba(" + (n >> 16 & 255) + ", " + (n >> 8 & 255) + ", " + (n & 255) + ", " + a + ")"
}

const ICONS = {
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  cloud: '<path d="M7 18.5h10.2a4.3 4.3 0 0 0 .4-8.6 6 6 0 0 0-11.5 1.6A3.6 3.6 0 0 0 7 18.5z"/>',
  umbrella: '<path d="M3 12a9 9 0 0 1 18 0z"/><path d="M12 12v6.2a2.3 2.3 0 0 1-4.6 0"/><path d="M12 3v-1"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="M9.8 4.6 12 6.4l2.2-1.8M9.8 19.4 12 17.6l2.2 1.8"/>',
  storm: '<path d="M7 15.5h10.2a4.3 4.3 0 0 0 .4-8.6 6 6 0 0 0-11.5 1.6A3.6 3.6 0 0 0 7 15.5z"/><path d="m12.5 15.5-2 3.6h3l-2 3.4"/>',
  good: '<path d="M7 10.5v9H4v-9z"/><path d="M7 10.5 11 3a2.2 2.2 0 0 1 2.6 2.6L13 9.5h5.6a2 2 0 0 1 2 2.4l-1.4 6a2 2 0 0 1-2 1.6H7"/>',
  bad: '<path d="M7 13.5v-9H4v9z"/><path d="M7 13.5 11 21a2.2 2.2 0 0 0 2.6-2.6L13 14.5h5.6a2 2 0 0 0 2-2.4l-1.4-6a2 2 0 0 0-2-1.6H7"/>'
}

function icon(name) {
  return '<svg class="ear-icon" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || ICONS.cloud) + "</svg>"
}

function stats(rows) {
  return rows.map(r => '<div class="stat"><span>' + esc(r.label) + "</span><b>" + esc(r.value) + "</b>" +
    (r.meter != null ? '<div class="meter"><i' + (r.meter < 25 ? ' class="low"' : "") + ' style="width:' + r.meter.toFixed(0) + '%"></i></div>' : "") + "</div>").join("")
}

function almanacRows(rows) {
  return '<div class="almanac">' + rows.map(r => "<div><span>" + esc(r.label) + "</span><b>" + esc(r.value) + "</b></div>").join("") + "</div>"
}

function quoteBlock(q) {
  if (!q || !q.text) return ""
  return '<blockquote class="promptquote"><p>' + rich(q.text) + "</p>" + (q.by ? "<cite>" + esc(q.by) + "</cite>" : "") + "</blockquote>"
}

function paras(list, firstDrop, quote) {
  return (list || []).map((p, i) => "<p" + (firstDrop && i === 0 ? ' class="drop"' : "") + ">" + rich(p) + "</p>" + (i === 0 ? quoteBlock(quote) : "")).join("")
}

function commitTable(commits) {
  if (!commits || !commits.length) return ""
  // One repo means a column of the same word; drop it.
  const one = new Set(commits.map(c => String(c.plugin || ""))).size === 1
  return '<div class="table-wrap"><table><thead><tr><th>Time</th>' + (one ? "" : "<th>Plugin</th>") + "<th>Commit</th></tr></thead><tbody>" +
    commits.slice(0, 12).map(c => "<tr><td>" + esc(c.time) + "</td>" + (one ? "" : "<td>" + esc(c.plugin) + "</td>") + "<td>" + esc(c.subject) + "</td></tr>").join("") +
    "</tbody></table></div>" + (commits.length > 12 ? '<p class="note">And ' + (commits.length - 12) + " more.</p>" : "")
}

// Pro's portrait of the reader, with a good / bad verdict so we learn how
// well each provider does for them.
function portraitBlock(p) {
  const src = p ? img(p.image) : ""
  if (!src) return ""
  if (p.quote) return inspirationBlock(p, src)
  const btn = (v, label) => '<button class="btn rate" type="button" data-verdict="' + v + '" aria-pressed="false" aria-label="' + label + '">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[v] + "</svg></button>"
  return '<figure class="portrait' + (p.filtered ? "" : " screen") + '" data-date="' + esc(p.date) + '" data-provider="' + esc(p.provider) + '">' +
    '<span class="plate-photo"><img src="' + src + '" alt="The reader, on file"></span><figcaption><span>' + esc(p.caption) + " (File photo" + (p.photo ? ": " + esc(p.photo) : "") + (p.drawnBy ? ", drawn by " + esc(p.drawnBy) : "") + ".)</span>" +
    '<span class="rating" role="group" aria-label="How did the picture come out?">' + btn("good", "Good picture") + btn("bad", "Bad picture") + "</span>" +
    '<span class="rated" aria-live="polite"></span></figcaption></figure>'
}

function rateButtons() {
  const btn = (v, label) => '<button class="btn rate" type="button" data-verdict="' + v + '" aria-pressed="false" aria-label="' + label + '">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[v] + "</svg></button>"
  return '<span class="rating" role="group" aria-label="How did the picture come out?">' + btn("good", "Good picture") + btn("bad", "Bad picture") + "</span>"
}

// Pro's picture of the day: a made photograph with a quote set over it in
// the paper's type, so the words are always spelled right.
function inspirationBlock(p, src) {
  return '<figure class="portrait inspiration" data-date="' + esc(p.date) + '" data-provider="' + esc(p.provider) + '">' +
    '<span class="plate-photo"><img src="' + src + '" alt="' + esc("A photograph of " + p.scene) + '">' +
    '<blockquote class="overquote"><p>' + esc(p.quote) + "</p><cite>" + esc(p.author) + "</cite></blockquote></span>" +
    "<figcaption><span>Photograph made by " + esc(p.drawnBy) + ": " + esc(p.scene) + ".</span>" + rateButtons() +
    '<span class="rated" aria-live="polite"></span></figcaption></figure>'
}

function leadBlock(lead) {
  let body = ""
  // Two columns only once there is enough copy to fill them; a short lead set
  // in columns leaves one line stranded on each side of the rule.
  const cols = () => '<div class="cols' + ((lead.paragraphs || []).join(" ").length < 520 ? " short" : "") + '">'
  if (lead.kind === "desk") body = cols() + paras(lead.paragraphs, true, lead.quote) + "</div>" + commitTable(lead.commits) + (lead.facts ? '<p class="facts">' + esc(lead.facts) + "</p>" : "")
  if (lead.kind === "pick") body = cols() + paras(lead.paragraphs, true, lead.quote) + "</div>" + (lead.facts ? '<p class="facts">' + esc(lead.facts) + "</p>" : "")
  if (lead.kind === "kickoff") body = '<ul class="log" aria-label="Goal log">' + lead.log.map(l => "<li><time>" + esc(l.time) + '</time><span class="s">' + esc(l.text) + "</span><span>" + esc(l.detail) + "</span></li>").join("") + "</ul>"
  // With a picture, the headline and picture sit beside the rail and the story
  // runs the full width beneath both, so neither column is left standing alone.
  const pic = portraitBlock(lead.portrait)
  return '<article class="lead' + (pic ? " split" : "") + '"><div class="lead-top">' +
    (lead.kicker ? '<p class="kicker">' + esc(lead.kicker) + "</p>" : "") +
    "<h1>" + esc(lead.headline) + "</h1>" + pic + '</div><div class="lead-body">' +
    (lead.deck ? '<p class="deck">' + esc(lead.deck) + "</p>" : "") +
    (lead.byline ? '<div class="byline">' + esc(lead.byline) + "</div>" : "") + body + "</div></article>"
}

// The Pace box: a verdict, then only the signals worth acting on. A healthy
// day is the verdict alone.
function paceBlock(p) {
  if (!p) return ""
  const shown = p.rows.filter(r => r.note)
  return '<section class="pace" aria-labelledby="pace-h"><p class="kicker">Pace</p><h3 id="pace-h">' + esc(p.verdict) + "</h3>" +
    (shown.length ? shown.map(r => '<div class="pace-row' + (r.flag ? " flag" : "") + '"><span>' + esc(r.label) + "</span><b>" + esc(r.value) + "</b><p>" + esc(r.note) + "</p></div>").join("") : "") +
    "</section>"
}

function wireBlock(w, pace) {
  return '<aside class="wire"><p class="kicker">' + esc(w.kicker) + "</p><h2>" + esc(w.title) + "</h2>" + stats(w.stats) + paceBlock(pace) +
    (w.note ? '<p class="note">' + rich(w.note) + "</p>" : "") +
    w.briefs.map(b => '<div class="brief">' + (b.kicker ? '<p class="kicker">' + esc(b.kicker) + "</p>" : "") + "<h3>" + esc(b.title) + "</h3><p>" + esc(b.text) + "</p></div>").join("") +
    "</aside>"
}

function deskBlock(d, single) {
  if (!d) return ""
  if (single || d.paragraphs.length <= 1) return '<section class="desk single"><article><p class="kicker">' + esc(d.kicker || "Agent desk") + "</p><h2>" + esc(d.headline) + "</h2>" +
    (d.deck ? '<p class="deck">' + esc(d.deck) + "</p>" : "") + paras(d.paragraphs, false, d.quote) + commitTable(d.commits) + (d.facts ? '<p class="facts">' + esc(d.facts) + "</p>" : "") + "</article></section>"
  const half = Math.ceil(d.paragraphs.length / 2)
  return '<section class="desk"><article><p class="kicker">' + esc(d.kicker || "Agent desk") + "</p><h2>" + esc(d.headline) + "</h2>" +
    (d.deck ? '<p class="deck">' + esc(d.deck) + "</p>" : "") + paras(d.paragraphs.slice(0, half), false, d.quote) + "</article><article>" +
    (d.paragraphs.length > 1 ? '<p class="kicker">Also on the desk</p>' : "") + paras(d.paragraphs.slice(half)) + commitTable(d.commits) +
    (d.facts ? '<p class="facts">' + esc(d.facts) + "</p>" : "") + "</article></section>"
}

// ---- The desks -------------------------------------------------------------------------
// Five fixed standing features. A connected desk prints in its beat; a closed
// one is a line in the back-page directory; a broken one keeps its name and
// position and replaces only the body with a standing notice.

const DESK_META = {
  mail: { persona: "The Mail Bag", body: "letters" },
  city: { persona: "The City Desk", body: "notes" },
  notebook: { persona: "The Notebook", body: "notes" },
  daybook: { persona: "The Day Book", body: "schedule" },
  project: { persona: "The Project Desk", body: "notes" }
}
const DESK_ORDER = ["mail", "city", "notebook", "daybook", "project"]
const DESK_STATE = {
  open: { label: "Wire live", cls: "live", dir: "Open" },
  empty: { label: "Wire live", cls: "live", dir: "Open" },
  expired: { label: "Wire closed", cls: "expired", dir: "Expired" },
  offline: { label: "Set offline", cls: "offline", dir: "Offline" },
  error: { label: "Wire down", cls: "down", dir: "Error" },
  closed: { label: "Not connected", cls: "closed", dir: "Not connected" }
}

// Pro-only blocks are marked so the web copy can strip them whole, even when
// they sit beside the paper's own copy.
function proWrap(html) { return html ? "<!-- pro:start -->" + html + "<!-- pro:end -->" : "" }

function deskFor(ed, slot) {
  const d = (ed.desks || []).find(x => x && x.desk === slot)
  if (!d || d.disabled || d.state === "closed") return null
  return d
}

function actionLink(action, fallback) {
  const a = action || {}
  const label = String(a.label || fallback || "Manage").replace(/\s*→$/, "")
  const href = /^(inkwell-daily:\/\/|https:\/\/)/i.test(a.href || "") ? a.href : ""
  return href ? '<a href="' + esc(href) + '">' + esc(label) + " →</a>" : '<span class="mono">' + esc(label) + "</span>"
}

function mailBody(items) {
  if (!items.length) return ""
  return '<ul class="letters">' + items.map(i => {
    const parts = String(i.detail || "").split(/:\s+/)
    const detail = parts.length > 1 ? "<i>" + esc(parts[0]) + ".</i> " + esc(parts.slice(1).join(": ")) : esc(i.detail || "")
    return "<li><time>" + esc(i.time) + '</time><div><b>' + esc(i.title) + "</b>" + (i.tag ? ' <span class="tag">' + esc(i.tag) + "</span>" : "") +
      (detail ? "<p>" + detail + "</p>" : "") + "</div></li>"
  }).join("") + "</ul>"
}

function notesBody(items) {
  if (!items.length) return ""
  return '<ul class="notes">' + items.map(i => "<li>" + (i.time ? '<span class="when">' + esc(i.time) + "</span> " : "") +
    "<b>" + esc(i.title) + "</b>" + (i.tag ? ' <span class="tag">' + esc(i.tag) + "</span>" : "") + (i.detail ? "<br>" + esc(i.detail) : "") + "</li>").join("") + "</ul>"
}

function scheduleBody(items) {
  if (!items.length) return ""
  return '<table class="schedule" aria-label="The day\'s engagements"><tbody>' + items.map(i => "<tr><td>" + esc(i.time) + "</td><td><b>" + esc(i.title) + "</b>" +
    (i.detail ? "<br>" + esc(i.detail) : "") + "</td><td>" + esc(i.tag) + "</td></tr>").join("") + "</tbody></table>"
}

function deskBody(slot, items) {
  const body = (DESK_META[slot] || {}).body
  if (body === "letters") return mailBody(items || [])
  if (body === "schedule") return scheduleBody(items || [])
  return notesBody(items || [])
}

function deskNotice(d, state) {
  const s = d.section || {}
  const text = s.note || d.note || (state === "expired" ? (d.name || "The desk") + " needs reconnecting." : state === "offline" ? "This edition was set without a network." : "The desk didn't report.")
  const action = state === "expired" || state === "error"
    ? actionLink(d.action, state === "expired" ? "Reconnect " + (d.name || "desk") : "Retry")
    : ""
  return '<div class="notice' + (state === "error" ? " down" : "") + '"><p>' + esc(text) + "</p>" + (action ? "<p>" + action + "</p>" : "") + "</div>"
}

function deskFoot(d, s, state) {
  const left = state === "open"
    ? (s.note || (d.lastSet ? "Last set: " + d.lastSet : ""))
    : (d.lastSet ? "Last set: " + d.lastSet : (s.note || ""))
  const action = state === "expired" || state === "error" ? ""
    : actionLink(d.action, (state === "empty" ? "Open " : "Manage ") + (d.name || "desk"))
  if (!left && !action) return ""
  return '<div class="slot-foot"><span>' + esc(left) + "</span>" + action + "</div>"
}

function deskSlot(d, slot) {
  if (!d) return ""
  const meta = DESK_META[slot] || { persona: d.name || "Desk", body: "notes" }
  const s = d.section || {}
  const state = DESK_STATE[d.state] ? d.state : "open"
  const st = DESK_STATE[state]
  const status = st.label + (state === "open" && d.lastSet ? " · " + d.lastSet : "")
  const headline = s.headline ||
    (state === "expired" ? "The connection has lapsed"
      : state === "error" ? (d.name || "The desk") + " didn't report"
        : state === "offline" ? "Yesterday's copy"
          : state === "empty" ? "A quiet desk" : meta.persona)
  const deck = s.deck ? '<p class="deck">' + esc(s.deck) + "</p>" : ""
  let body = ""
  if (state === "expired" || state === "error" || state === "offline") {
    body = deskNotice(d, state)
    if (state === "offline" && s.items && s.items.length) {
      body += '<span class="ghost-tag">Yesterday\'s copy</span><div class="ghost">' + deskBody(slot, s.items) + "</div>"
    }
  } else {
    body = deskBody(slot, s.items || [])
    if (!body && s.note) body = '<p class="note">' + esc(s.note) + "</p>"
  }
  return '<section class="slot ' + st.cls + '" aria-labelledby="' + slot + '-h">' +
    '<div class="slot-head"><p class="slot-kicker">' + esc(meta.persona) + (d.name ? '<span class="src">' + Brands.mark(d.name) + esc(d.name) + "</span>" : "") + "</p>" +
    '<span class="slot-status"><i class="dot" aria-hidden="true"></i>' + esc(status) + "</span></div>" +
    '<h2 id="' + slot + '-h">' + esc(headline) + "</h2>" + deck +
    '<div class="slot-body">' + body + "</div>" + deskFoot(d, s, state) + "</section>"
}

function deskRow(ed) {
  const agent = deskBlock(ed.desk, true)
  const city = deskSlot(deskFor(ed, "city"), "city")
  if (!city) return agent
  return '<div class="desk-row' + (agent ? "" : " solo") + '">' + (agent || "") + proWrap(city) + "</div>"
}

function belowPair(ed) {
  const notebook = deskSlot(deskFor(ed, "notebook"), "notebook")
  const project = deskSlot(deskFor(ed, "project"), "project")
  if (!notebook && !project) return ""
  return proWrap('<div class="desk-pair' + (notebook && project ? "" : " solo") + '">' + notebook + project + "</div>")
}

function aheadRow(ed) {
  const head = '<div class="fold-head"><h2>Weather, the week, and what\'s next</h2></div>'
  // The middle column is for Elevation, Easel and Munger, which the desktop
  // port does not carry. When it is empty the grid drops to two columns and
  // the weather and week fill the width instead of leaving a dead third.
  const next = tomorrowBlock(ed.tomorrow)
  const ahead = '<section class="ahead' + (next ? "" : " duo") + '">' + weatherBlock(ed.weather) + next + weekBlock(ed.week) + "</section>"
  const day = deskSlot(deskFor(ed, "daybook"), "daybook")
  if (!day) return head + ahead
  return head + '<div class="ahead-row"><div class="ahead-main">' + ahead + "</div>" + proWrap(day) + "</div>"
}

function dirRow(d) {
  const meta = DESK_META[d.desk] || { persona: d.name || "Desk" }
  const state = d.disabled ? "closed" : (DESK_STATE[d.state] ? d.state : "open")
  const label = d.disabled ? "Off" : DESK_STATE[state].dir
  const cls = d.disabled ? "closed" : DESK_STATE[state].cls
  const detail = d.section && d.section.headline ? d.section.headline : (d.note || (state === "closed" ? "Not connected" : ""))
  const action = d.action || {}
  const href = /^(inkwell-daily:\/\/|https:\/\/)/i.test(action.href || "") ? action.href : "inkwell-daily://desk?desk=" + encodeURIComponent(String(d.id || ""))
  const act = d.disabled ? "Turn on" : state === "expired" ? "Reconnect" : state === "error" ? "Retry" : state === "closed" ? "Connect" : "Manage"
  return '<div class="dir-row ' + cls + '"><div class="name">' + esc(meta.persona) + (d.name ? "<span>" + esc(d.name) + "</span>" : "") + "</div>" +
    '<div class="state">' + esc(label) + "</div>" +
    (detail ? '<div class="detail">' + esc(detail) + "</div>" : "") +
    '<a class="act" href="' + esc(href) + '" aria-label="' + esc(act + " " + (d.name || meta.persona)) + '">' + esc(act) + " →</a></div>"
}

function directoryBlock(desks) {
  const known = (desks || []).filter(d => d && DESK_ORDER.includes(d.desk))
  if (!known.length) return ""
  const order = DESK_ORDER.map(slot => known.find(d => d.desk === slot)).filter(Boolean)
  const open = order.filter(d => d.state === "open" || d.state === "empty").length
  const need = order.length - open
  const standfirst = open
    ? open + " open" + (need ? ", " + need + (need === 1 ? " needs" : " need") + " a hand." : ", all quiet.")
    : "No desks open yet."
  const rows = order.map(dirRow).join("") + (order.length < DESK_ORDER.length
    ? '<div class="dir-row"><div class="name">A new desk<span>Inkwell Pro</span></div><div class="state">—</div><div class="detail">Connect Gmail, Slack, Notion, Calendar or Basecamp</div><a class="act" href="inkwell-daily://desks" aria-label="Connect a desk">Connect →</a></div>'
    : "")
  return '<section class="directory" aria-labelledby="dir-h"><h2 id="dir-h">Standing notices</h2><p class="standfirst">The desk directory. ' + esc(standfirst) + '</p>' +
    '<div class="dir-list">' + rows + '</div><div class="dir-foot"><span>Desks are read-only. They never post.</span><span>Inkwell Pro</span></div></section>'
}

// Sections from plugin sources that don't name one of the five desks. They
// get one standing feature at the back, so the five named homes never move.
function otherDesksBlock(ed) {
  const sections = ((ed.extras && ed.extras.sections) || []).filter(s => s && (s.desk === "other" || !s.desk))
  if (!sections.length) return ""
  return '<div class="fold-head"><h2>Other desks</h2></div><section class="desk other">' + sections.map(s =>
    '<article><p class="kicker">' + esc(s.kicker) + "</p><h2>" + esc(s.headline) + "</h2>" + (s.deck ? '<p class="deck">' + esc(s.deck) + "</p>" : "") +
    (s.items.length ? '<ul class="log">' + s.items.map(i => "<li><time>" + esc(i.time) + '</time><span class="s"></span><span><b>' + esc(i.title) + "</b>" +
      (i.tag ? ' <span class="tag">' + esc(i.tag) + "</span>" : "") + (i.detail ? "<br>" + esc(i.detail) : "") + "</span></li>").join("") + "</ul>" : "") +
    (s.note ? '<p class="note">' + esc(s.note) + "</p>" : "") + "</article>").join("") + "</section>"
}

// The free build's Pro preview: one standing feature after the front. It is
// public marketing, not private desk data, so the web copy keeps it and the
// share card never sees it.
function proPreviewBlock(p) {
  if (!p) return ""
  // A notice about the reader's own license (ended, refused) is about their
  // account, so it stays on this machine like the desks do.
  if (p.license) return proWrap(proPreviewHtml(p))
  return proPreviewHtml(p)
}

// The Pro banner: the pitch and the buy button on one side, and on the
// other two desks as they would print, from made-up mail and messages,
// blurred and marked as an example.
function proPreviewHtml(p) {
  const names = (p.desks || []).map(d => '<li><b>' + esc(d.persona) + "</b> " + esc(d.product) + "</li>").join("")
  const sampleDesk = d => !d ? "" :
    '<div class="pro-sample-desk"><p class="slot-kicker">' + esc(d.persona) + '<span class="src">' + esc(d.product) + "</span></p>" +
    "<h3>" + esc(d.headline) + '</h3><ul class="log">' +
    (d.items || []).map(i => "<li><time>" + esc(i.time) + '</time><span class="s">' + esc(i.from) + "</span><span>" + esc(i.text) +
      (i.tag ? ' <em class="pro-sample-tag">' + esc(i.tag) + "</em>" : "") + "</span></li>").join("") + "</ul></div>"
  const sample = p.sample || {}
  return '<div class="fold-head"><h2>The Pro desks</h2><span class="fold-note">Five standing features · ' + esc(p.status) + "</span></div>" +
    '<section class="pro-preview" aria-labelledby="pro-h">' +
    '<div class="pro-preview-copy"><p class="kicker">' + esc(p.kicker) + '</p><h2 id="pro-h">' + esc(p.headline) + "</h2>" +
    '<p class="deck">' + esc(p.deck) + "</p>" +
    '<ul class="pro-names" aria-label="The five Pro desks">' + names + "</ul>" +
    // Opens the menu bar app's Pro window, from its paper window or a browser.
    '<div class="pro-cta"><a class="btn pro-btn" id="add-desks" href="inkwell-daily://desks" data-paywall="inkwell-daily-pro" aria-describedby="pro-note">' +
    esc(p.cta) + ' <span aria-hidden="true">→</span></a></div>' +
    '<p class="note" id="pro-note">' + esc(p.note) + "</p></div>" +
    '<figure class="pro-sample" aria-labelledby="pro-sample-cap">' +
    '<div class="pro-sample-sheet" aria-hidden="true">' + sampleDesk(sample.mail) + sampleDesk(sample.city) + "</div>" +
    '<figcaption id="pro-sample-cap"><span class="pro-tag">Example</span> Your own mail and channels print here, every morning, with Pro.</figcaption>' +
    "</figure></section>"
}

function picksBlock(p, key) {
  const e = p.elevation, a = p.easel, m = p.munger
  // Without the daily widgets' sources there's nothing below the fold.
  if (!e && !a && !m) return ""
  const parts = []
  const eImg = e ? img(e.image) : "", aImg = a ? img(a.image) : ""
  if (e) parts.push('<article><p class="kicker">Elevation · Architecture</p>' +
    (eImg ? '<figure><img src="' + eImg + '" alt="' + esc(e.imageAlt) + '"><figcaption>' + esc(e.place) + " · Wikimedia Commons</figcaption></figure>" : "") +
    "<h3>" + esc(e.name) + '</h3><p class="facts"><b>' + esc(e.architect) + "</b> · " + esc(e.year) + " · " + esc(e.style) + "</p><p>" + esc(Model.countWords(e.extract) ? e.extract.split(/(?<=\.)\s/).slice(0, 2).join(" ") : e.note) + "</p>" +
    '<div class="cycle" data-pos="' + num(e.position) + '" data-total="' + num(e.total) + '" aria-label="Day ' + num(e.position) + " of " + num(e.total) + ' in the current cycle"></div>' +
    '<p class="facts">Day <b>' + num(e.position) + "</b> of " + num(e.total) + " · <b>" + num(e.remaining) + "</b> buildings to the reshuffle</p></article>")
  else parts.push('<article><p class="kicker">Elevation</p><p class="note">Elevation isn\'t installed, so no building today.</p></article>')
  if (a) parts.push('<article><p class="kicker">Easel · The day\'s picture</p>' +
    (aImg ? '<figure><img id="easel-img" src="' + aImg + '" alt="' + esc(a.title || "The day's picture") + '"><figcaption>Art Institute of Chicago · public domain</figcaption></figure>' : "") +
    "<h3>" + esc(a.title || "Untitled") + '</h3><p class="facts"><b>' + esc(a.artist) + "</b>" + (a.date ? " · " + esc(a.date) : "") + "</p>" +
    '<dl class="label">' + [["Medium", a.medium], ["Size", a.size], ["Department", a.department], ["Accession", a.accession]].filter(r => r[1]).map(r => "<dt>" + r[0] + "</dt><dd>" + esc(r[1]) + "</dd>").join("") + "</dl>" +
    (aImg ? '<button class="btn hang" type="button" id="hang" aria-pressed="false">Hang it behind the paper</button>' : "") + "</article>")
  else parts.push('<article><p class="kicker">Easel</p><p class="note">' + (p.easelInstalled === false ? "Easel isn\'t installed, so no picture today." : "Easel didn\'t hang a picture on " + esc(Model.weekday(key)) + ".") + "</p></article>")
  if (m) parts.push('<article class="wide"><p class="kicker">Munger · Editorial</p><p class="quote">' + esc(m.text) + "</p><p>" +
    (m.tag ? '<span class="tag">' + esc(m.tag) + "</span> &nbsp;" : "") + '<span class="mono">Deck card ' + num(m.card) + "</span></p></article>")
  return '<div class="fold-head"><h2>Below the fold · What the bar showed ' + esc(Model.weekday(key)) + '</h2></div><section class="fold">' + parts.join("") + "</section>"
}

function weatherBlock(w) {
  if (w.missing) return '<section aria-labelledby="wx-h"><p class="kicker">Weather</p><h2 id="wx-h">No report</h2><p class="note">' + esc(w.missing) + "</p></section>"
  return '<section aria-labelledby="wx-h"><p class="kicker">Weather' + (w.place ? " · " + esc(w.place) : "") + '</p><h2 id="wx-h">' + esc(w.headline) + "</h2>" +
    '<div class="wx-now"><div class="wx-hi">' + esc(w.high) + "<span>/" + esc(w.low) + '</span></div><div class="wx-desc">' + esc(w.label) + "</div></div>" +
    '<svg class="spark" id="spark" viewBox="0 0 300 92" role="img" aria-label="Hourly temperature"></svg>' + almanacRows(w.rows) +
    (w.outlook.length ? '<p class="kicker" style="margin-top:14px">Outlook</p><div class="outlook">' + w.outlook.map(o => "<div><b>" + esc(o.day) + "</b><span>" + esc(o.text) + "</span><em>" + esc(o.temps) + "</em></div>").join("") + "</div>" : "") +
    (w.meanwhile.length ? '<div class="meanwhile">' + w.meanwhile.map(l => "<p>" + esc(l) + "</p>").join("") + "</div>" : "") +
    "</section>"
}

function tomorrowBlock(t) {
  const items = []
  if (t.elevation) items.push('<div><span class="src">Elevation</span><h3>' + esc(t.elevation.name) + "</h3><p>" + esc(t.elevation.architect + ", " + t.elevation.place + ", " + t.elevation.year + ". " + (t.elevation.note || "")) + " Day " + num(t.elevation.position) + " of " + num(t.elevation.total) + ".</p></div>")
  if (t.easel) items.push('<div><span class="src">Easel</span><h3>' + esc(t.easel.title) + "</h3>" + (t.easel.credit ? "<p>" + esc(t.easel.credit) + ". It went up at midnight.</p>" : "") + "</div>")
  if (t.munger) items.push('<div><span class="src">Munger</span><p class="quote small">' + esc(t.munger.text) + "</p>" + (t.munger.tag ? '<span class="tag">' + esc(t.munger.tag) + "</span>" : "") + "</div>")
  if (!items.length) return ""
  return '<section aria-labelledby="next-h"><p class="kicker">Coming ' + esc(t.day) + '</p><h2 id="next-h">Today on the bar</h2><div class="next">' + (items.join("") || '<p class="note">Nothing dealt yet.</p>') + "</div></section>"
}

function weekBlock(w) {
  return '<section aria-labelledby="week-h"><p class="kicker">Your week in agents</p><h2 id="week-h">' + esc(w.headline) + "</h2>" +
    '<svg class="bars" id="bars" viewBox="0 0 300 150" role="img" aria-label="Prompts typed per day for the week"></svg>' + almanacRows(w.rows) +
    '<p class="note">Counts the prompts you typed, not tool calls.</p></section>'
}

// A fortnight of the metric the trend picked (tokens when there are any,
// prompts otherwise), with tomorrow's forecast as a dashed point.
function trendBlock(t) {
  if (!t || !Array.isArray(t.days) || !t.days.length) return ""
  const field = t.metric === "tokens" ? "tokens" : "prompts"
  const tokens = field === "tokens"
  const rows = t.days
  const W = 620
  const H = 156
  const PAD = 18
  const n = rows.length
  const max = Math.max(1, ...rows.map(d => d[field]), (t.forecast && t.forecast[field]) || 0)
  const step = (W - PAD * 2) / n
  const px = i => PAD + i * step
  const py = v => H - PAD - (v / max) * (H - PAD * 2)
  const points = rows.map((d, i) => [px(i), py(d[field])])
  const line = "M " + points.map(p => p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" L ")
  const area = "M " + px(0).toFixed(1) + " " + (H - PAD).toFixed(1) + " L " +
    points.map(p => p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" L ") +
    " L " + px(n - 1).toFixed(1) + " " + (H - PAD).toFixed(1) + " Z"
  const last = points[points.length - 1]
  const fx = px(n)
  const fy = py((t.forecast && t.forecast[field]) || 0)
  const labels = rows.map((d, i) => i % 2 === 0
    ? '<text x="' + px(i).toFixed(1) + '" y="' + (H - 3) + '" text-anchor="middle">' + esc(d.label) + "</text>"
    : "").join("")
  const dots = points.map(p => '<circle class="dot" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="1.9"/>').join("")
  const fmt = n => tokens ? Trend.formatTokens(n) : String(Math.round(n))
  const stats = [
    [tokens ? "Tokens" : "Prompts", fmt(tokens ? t.totalTokens : t.totalPrompts)],
    ["A day", fmt(tokens ? (t.averageTokens || 0) : (t.averagePrompts || 0))],
    [tokens ? "Prompts" : "Active days", tokens ? String(t.totalPrompts) : String(t.activeDays)],
    ["Heaviest", t.busiest || "—"]
  ]
  return '<section class="trend" aria-labelledby="trend-h">' +
    '<div class="trend-copy"><p class="kicker">The usage line</p><h2 id="trend-h">' + esc(t.headline) + "</h2>" +
    '<p class="note">' + esc(t.blurb) + "</p>" +
    '<dl class="almanac">' + stats.map(([label, value]) =>
      "<div><span>" + esc(label) + "</span><b>" + esc(value) + "</b></div>").join("") + "</dl></div>" +
    '<div class="trend-chart"><svg class="spark trend-line" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' +
      esc((tokens ? "Tokens" : "Prompts") + " per day for the last " + rows.length + " days, with a forecast for " + ((t.forecast && t.forecast.day) || "tomorrow")) + '">' +
      '<line class="grid" x1="' + PAD + '" y1="' + (H - PAD) + '" x2="' + (W - PAD) + '" y2="' + (H - PAD) + '"/>' +
      '<path class="area" d="' + area + '"/>' +
      '<path class="line" d="' + line + '"/>' +
      dots +
      '<path class="line forecast" d="M ' + last[0].toFixed(1) + " " + last[1].toFixed(1) + " L " + fx.toFixed(1) + " " + fy.toFixed(1) + '"/>' +
      '<circle class="dot ring" cx="' + fx.toFixed(1) + '" cy="' + fy.toFixed(1) + '" r="3.6"/>' +
      labels +
    "</svg>" +
    '<p class="facts">' + (tokens ? "Tokens" : "Prompts") + " per day. The dashed point is tomorrow's forecast.</p></div>" +
    "</section>"
}

// The model desk: which models did the work, by tokens, with the price they
// would carry at published list rates. OpenCode's own cost is a fallback when
// a model isn't in the catalog.
function modelRows(rows) {
  return rows.slice(0, 8).map(r => "<tr><td><b>" + esc(r.name) + "</b>" +
    (r.sources.length ? '<span class="src">' + esc(r.sources.map(s => SOURCE_NAMES[s] || s).join(" · ")) + "</span>" : "") +
    '<span class="modelbar"><i style="width:' + Math.max(1, r.share).toFixed(0) + '%"></i></span></td>' +
    "<td>" + compact(r.input) + "</td><td>" + compact(r.output) + "</td><td>" + (r.priced ? money(r.cost) : "—") + "</td></tr>").join("")
}

function modelBlock(m) {
  if (!m || !m.month.rows.length) return ""
  const day = m.day, month = m.month
  const head = day.rows.length
    ? "<h2>" + (day.priced ? money(day.cost) + " estimated" : compact(day.tokens) + " tokens") + "</h2>"
    : "<h2>No model work on file</h2>"
  const table = day.rows.length
    ? '<div class="table-wrap"><table class="models-table"><thead><tr><th>Model</th><th>In</th><th>Out</th><th>Est.</th></tr></thead><tbody>' +
      modelRows(day.rows) + "</tbody></table></div>" +
      (day.rows.length > 8 ? '<p class="note">And ' + (day.rows.length - 8) + " more.</p>" : "")
    : '<p class="note">Nothing was run yesterday. The month to date is below.</p>'
  const total = month.priced ? money(month.cost) : compact(month.tokens)
  const bars = month.rows.slice(0, 5).map(r => '<div class="row"><div><b>' + esc(r.name) + "</b><span>" +
    (r.priced ? money(r.cost) : compact(r.tokens) + " tok") + "</span></div>" +
    '<div class="meter"><i style="width:' + Math.max(1, r.share).toFixed(0) + '%"></i></div></div>').join("")
  return '<div class="fold-head"><h2>The model desk · What the models cost</h2><span class="fold-note">Ranked by tokens</span></div>' +
    '<section class="models' + (day.rows.length ? "" : " quiet") + '">' +
    // The month's per-model bars are about models, so on a working day they
    // sit under yesterday's models and the month column keeps the totals.
    '<div class="models-day"><p class="kicker">Yesterday · ' + esc(Model.shortDate(m.key)) + "</p>" + head + table +
    (day.rows.length ? '<p class="kicker models-by">This month, by model</p><div class="model-bars">' + bars + "</div>" : "") + "</div>" +
    '<aside class="models-month"><p class="kicker">This month</p><div class="model-total"><b>' + esc(total) + "</b><span>" +
    (month.priced ? "estimated at list prices" : "tokens so far") + "</span></div>" +
    almanacRows([
      { label: "Calls", value: String(month.calls) },
      { label: "Tokens in", value: compact(month.input) },
      { label: "Tokens out", value: compact(month.output) },
      { label: "Models", value: String(month.rows.length) }
    ]) +
    (day.rows.length ? "" : '<div class="model-bars">' + bars + "</div>") +
    '<p class="note">' + (month.priced ? "OpenCode's own cost where it records one; otherwise estimated at published list prices." : "No prices on file for these models, so only token counts are shown.") + "</p></aside>" +
    "</section>"
}

// The perks: the milestone themes the habit has earned, and the next one.
function perksBlock(p, theme) {
  if (!p || !p.themes.length) return ""
  const cards = p.themes.map(t => {
    const pal = t.palette || {}
    const swatch = '<span class="swatch">' +
      '<i style="background:' + esc(pal.background) + '"></i>' +
      '<i style="background:' + esc(pal.darkBackground) + '"></i>' +
      '<i style="background:' + esc(pal.accent) + '"></i>' +
      '<i style="background:' + esc(pal.brightForeground) + '"></i></span>'
    // A chosen theme that is still locked is not in use: the paper fell back,
    // and the note under the grid says so.
    const inUse = t.active && t.unlocked
    const state = inUse ? "In use" : t.unlocked ? "Unlocked" : "Locked"
    const note = t.unlocked ? t.blurb : t.remaining + (t.remaining === 1 ? " morning to go" : " mornings to go")
    return '<article class="perk' + (t.unlocked ? " on" : " locked") + (inUse ? " active" : "") +
      (p.next && p.next.id === t.id ? " upnext" : "") + '">' + swatch +
      '<p class="kicker">' + esc(state) + "</p><h3>" + esc(t.name) + '</h3><p class="note">' + esc(note) + "</p></article>"
  }).join("")
  let note = "Themes stay unlocked once earned. Auto follows your Mac; choose one with <code>inkwell-daily theme &lt;name&gt;</code>."
  if (theme && theme.locked) note += " " + esc(theme.locked.name) + " is locked until " + theme.locked.at + " mornings, so this edition uses " + esc(theme.theme || "Auto") + "."
  return '<div class="fold-head"><h2>The perks · Milestone themes</h2><span class="fold-note">' + p.unlocked + " of " + p.total + " unlocked</span></div>" +
    '<section class="perks"><div class="perk-grid">' + cards + "</div>" +
    '<p class="note">' + note + "</p></section>"
}

// The habit: a five-week ledger of the mornings the paper was opened, with the
// run it makes. Static on purpose — the page is set before you read it.
function habitBlock(h) {
  if (!h || !h.cells.length) return ""
  const cells = h.cells.map(c => {
    const label = Model.longDate(c.key) + (c.future ? " · still to come" : c.before ? " · before the ledger" : c.on ? " · opened" : " · not opened")
    return '<span class="cell' + (c.on ? " on" : "") + (c.today ? " today" : "") + (c.future ? " future" : "") + (c.before ? " before" : "") +
      '" title="' + esc(label) + '">' + (c.on ? "&#10003;" : "") + "</span>"
  }).join("")
  const stats = almanacRows([
    { label: "Mornings running", value: String(h.run) },
    { label: "Best run", value: String(h.best) },
    { label: "This month", value: String(h.month) },
    { label: "All told", value: String(h.total) }
  ])
  const since = h.run > 1 && h.runStart ? "Since " + Model.shortDate(h.runStart) + "." : ""
  return '<div class="fold-head"><h2>Your inkwell habit</h2><span class="fold-note">' + esc(h.monthLabel) + "</span></div>" +
    '<section class="habit" aria-labelledby="habit-h">' +
    '<div class="habit-grid"><div class="habit-days" aria-hidden="true">' + h.weekdays.map(d => "<span>" + esc(d) + "</span>").join("") + "</div>" +
    '<div class="habit-cells" role="img" aria-label="' + esc("Mornings opened, five weeks to " + Model.longDate(h.end) + ": " + h.run + " running, " + h.total + " all told") + '">' + cells + "</div></div>" +
    '<div class="habit-copy"><p class="kicker">Checking your inkwell</p><h2 id="habit-h">' + esc(h.headline) + "</h2>" +
    (since ? '<p class="facts">' + esc(since) + "</p>" : "") + stats +
    '<p class="note">A morning counts once you open the paper. The next edition adds today\'s check-in.</p></div>' +
    "</section>"
}

// The week in a sentence, then only the days something happened. The
// bars below already chart the counts, so nothing here repeats them.
function magazineSummary(days) {
  const busy = days.filter(d => d.prompts || d.commits.length)
  const prompts = days.reduce((n, d) => n + d.prompts, 0), shipped = days.reduce((n, d) => n + d.commits.length, 0)
  if (!busy.length) return "A quiet week: no prompts and nothing shipped."
  const top = busy.slice().sort((x, y) => y.prompts - x.prompts)[0]
  const name = top.key ? Model.weekday(top.key) : top.day.split(" ")[0]
  const when = busy.length === 1 ? "all on " + name : "across " + busy.length + " days, most on " + name
  return prompts + " prompt" + (prompts === 1 ? "" : "s") + ", " + when + ". " +
    (shipped ? shipped + " commit" + (shipped === 1 ? "" : "s") + " shipped." : "Nothing shipped.")
}

function magazineBlock(m) {
  if (!m) return ""
  const busy = m.days.filter(d => d.prompts || d.commits.length)
  const lines = m.days.filter(d => d.quote)
  const side = []
  if (lines.length) side.push('<div><p class="kicker">The week\'s lines</p>' + lines.map(d => '<p class="quote small">' + esc(d.quote) + '</p><p class="facts">' + esc(d.day) + "</p>").join("") + "</div>")
  if (m.goals.length) side.push('<div><p class="kicker">Kickoff, the week</p><ul class="log">' + m.goals.map(g => "<li><time>" + esc(g.when) + '</time><span class="s"></span><span>' + esc(g.text) + "</span></li>").join("") + "</ul></div>")
  return '<div class="fold-head"><h2>The Sunday magazine · Your week</h2></div><section class="magazine">' +
    '<p class="deck">' + esc(magazineSummary(m.days)) + "</p>" +
    (busy.length ? '<ul class="log">' + busy.map(d => "<li><time>" + esc(d.day) + '</time><span class="s"></span><span><b>' + num(d.prompts) + " prompt" + (d.prompts === 1 ? "" : "s") + "</b>" +
      (d.commits.length ? " · shipped " + esc(d.commits.slice(0, 2).join("; ")) + (d.commits.length > 2 ? " and " + (d.commits.length - 2) + " more" : "") : "") + "</span></li>").join("") + "</ul>" : "") +
    (side.length ? '<div class="mag-cols">' + side.join("") + "</div>" : "") + "</section>"
}

function backBlock(b, corrections, directory) {
  const j = b.jumble.length ? '<div class="jumble" id="jumble">' + b.jumble.map((r, i) =>
    '<div class="jrow"><label class="clue" for="j' + i + '"><b>' + esc(r.scramble) + "</b>" + esc(r.clue) + '</label><input id="j' + i + '" data-a="' + esc(r.answer) + '" maxlength="' + r.answer.length + '" autocomplete="off" spellcheck="false"><span class="mark" aria-live="polite"></span></div>').join("") +
    '</div><div class="jtools"><button class="btn" type="button" id="reveal">Show answers</button><span id="jscore" aria-live="polite">0 of ' + b.jumble.length + " solved</span></div>" : '<p class="note">Not enough names in the day for a puzzle.</p>'
  const k = b.keybind
  return '<div class="fold-head"><h2>The back page</h2></div><section class="back">' + (directory || "") +
    '<section aria-labelledby="jumble-h"><p class="kicker">Puzzle · Jumble</p><h2 id="jumble-h">Unscramble yesterday</h2><p class="how">Every answer is somewhere on this page. Type it in and the box turns green.</p>' + j + "</section>" +
    "<section>" + (k ? '<p class="kicker">Keybind of the day</p><h2>' + esc(k.action) + '</h2><div class="tip"><div class="keys">' + k.keys.map(x => "<kbd>" + esc(x) + "</kbd>").join(" ") + "</div></div>" : "") +
    '<p class="kicker">Almanac</p>' + almanacRows(b.almanac) + "</section>" +
    "<section>" + (corrections.length ? '<div class="corrections"><p class="kicker">Corrections</p>' + corrections.map(c => "<p>" + esc(c) + "</p>").join("") + "</div>" : "") +
    '<p class="kicker">Classifieds</p><h2>Notices</h2><div class="ads">' +
    (b.classifieds.length ? b.classifieds.map(a => '<p class="ad"><b>' + esc(a.kind) + "</b> " + esc(a.text) + (a.code ? " Apply with <code>" + esc(a.code) + "</code>." : "") + "</p>").join("") : '<p class="ad">No loose ends. A tidy desk.</p>') +
    "</div></section></section>"
}

function issuesNav(ed) {
  const i = ed.issues
  const link = (e, label) => e ? '<a href="' + esc(e.date) + '.html">' + label + "</a>" : '<span class="off">' + label + "</span>"
  const total = Number(i.total) || 0
  const all = '<a class="all" href="index.html">All editions' +
    (total ? '<span class="count" aria-label="' + total + ' editions">' + total + "</span>" : "") +
    '<span aria-hidden="true">→</span></a>'
  const group = '<span class="allgroup">' + all +
    (ed.integrations ? '<a class="all ghost" href="integrations.html">Integrations</a>' : "") +
    "</span>"
  return '<nav class="issues" aria-label="All editions and adjacent issues">' +
    link(i.prev, "← " + (i.prev ? esc(Model.shortDate(i.prev.date)) : "No earlier edition")) +
    group + link(i.next, (i.next ? esc(Model.shortDate(i.next.date)) : "Newest") + " →") + "</nav>" +
    (i.yearAgo ? '<aside class="yearago"><p class="kicker">A year ago today</p><p><a href="' + esc(i.yearAgo.date) + '.html">' + esc(i.yearAgo.headline || i.yearAgo.title) + "</a></p></aside>" : "")
}

const STYLE = String.raw`
* { box-sizing: border-box; }
body { margin: 0; background: var(--paper) var(--wall) center top / cover fixed no-repeat; color: var(--ink-soft); font-family: var(--f-serif); font-size: 17px; line-height: 1.5; }
.desktop { padding-inline: clamp(16px, 4vw, 56px); padding-block: clamp(28px, 6vw, 72px); }
.sheet { position: relative; max-width: 1180px; margin: 0 auto; padding-inline: clamp(16px, 4vw, 40px); padding-block: 28px 40px; background: var(--sheet); border: 2px solid var(--accent); box-shadow: 0 24px 80px rgba(0,0,0,.45); }
.wallnote { max-width: 1180px; margin: 12px auto 0; text-align: right; font-family: var(--f-mono); font-size: 11px; letter-spacing: .06em; color: #f4f4f8; text-shadow: 0 1px 6px rgba(0,0,0,.8); }
a { color: var(--accent); }
.ears { display: flex; justify-content: space-between; align-items: center; gap: 16px; font-family: var(--f-mono); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-faint); }
.ears b { color: var(--gold); font-weight: 600; }
.ear-w { display: inline-flex; align-items: center; gap: 8px; }
.share { display: inline-flex; align-items: center; gap: 5px; margin-left: 10px; padding: 3px 9px; border: 1px solid var(--rule); border-radius: 999px; color: var(--accent); text-decoration: none; }
.share:hover { border-color: var(--accent); }
.share svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.ear-icon { width: 22px; height: 22px; fill: none; stroke: var(--gold); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.plate { font-family: var(--f-plate); font-weight: 700; color: var(--ink); text-align: center; font-size: clamp(34px, 7vw, 88px); line-height: 1.02; margin: 10px 0 6px; text-wrap: balance; }
.plate span { color: var(--accent); }
.motto { text-align: center; font-style: italic; color: var(--ink-faint); font-size: 14px; margin: 0 0 12px; }
.dateline { border-top: 3px double var(--rule); border-bottom: 1px solid var(--rule); padding: 7px 0; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 18px; font-family: var(--f-mono); font-size: 11.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-soft); }
.dateline .live::before { content: ""; display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--green); margin-right: 7px; vertical-align: 1px; }
.seal { position: absolute; top: 74px; right: clamp(14px, 3vw, 36px); width: 104px; height: 104px; border-radius: 50%; display: grid; place-items: center; text-align: center; background: radial-gradient(circle at 35% 30%, var(--red), color-mix(in srgb, var(--red) 60%, #000)); color: #fff; font-family: var(--f-mono); font-size: 10px; letter-spacing: .14em; line-height: 1.35; text-transform: uppercase; transform: rotate(-12deg); box-shadow: 0 3px 0 color-mix(in srgb, var(--red) 50%, #000), 0 8px 22px rgba(0,0,0,.4); border: 3px double rgba(255,255,255,.55); }
.seal b { display: block; font-family: var(--f-plate); font-size: 19px; letter-spacing: 0; text-transform: none; }
.kicker { font-family: var(--f-mono); font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: var(--gold); margin: 0 0 6px; }
h1, h2, h3 { font-family: var(--f-serif); color: var(--ink); text-wrap: balance; margin: 0; }
h1 { font-size: clamp(30px, 4.6vw, 52px); font-weight: 800; line-height: 1.04; letter-spacing: -.015em; }
h2 { font-size: 26px; font-weight: 800; line-height: 1.1; }
h3 { font-size: 21px; font-weight: 600; line-height: 1.15; }
.deck { font-size: 20px; font-style: italic; color: var(--ink-soft); margin: 10px 0 14px; line-height: 1.35; }
.byline { font-family: var(--f-mono); font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-faint); margin-bottom: 12px; }
p { margin: 0 0 .8em; }
code, .mono { font-family: var(--f-mono); font-size: .82em; color: var(--accent); }
.drop::first-letter { font-family: var(--f-plate); float: left; font-size: 3.6em; line-height: .82; padding: 6px 8px 0 0; color: var(--accent); }
.front { display: grid; grid-template-columns: minmax(0, 2.1fr) minmax(0, 1fr); border-bottom: 1px solid var(--rule); }
.front > * { padding-block: 22px; min-width: 0; }
.lead { padding-right: 28px; }
@media (min-width: 1100px) {
  .lead.split { grid-column: 1 / -1; grid-row: 1 / span 2; display: grid; grid-template-columns: subgrid; grid-template-rows: subgrid; padding-right: 0; }
  .lead.split .lead-top { grid-column: 1; grid-row: 1; padding-right: 28px; }
  .lead.split .lead-body { grid-column: 1 / -1; grid-row: 2; padding-top: 18px; margin-top: 18px; border-top: 1px solid var(--rule); }
  .lead.split ~ .wire { grid-column: 2; grid-row: 1; }
  .lead.split .lead-body .cols:not(.short) { columns: 3 16em; }
  .lead.split .portrait.inspiration .plate-photo img { aspect-ratio: 2 / 1; width: 100%; height: auto; display: block; object-fit: cover; object-position: center 62%; }
}
.wire { padding-left: 24px; border-left: 1px solid var(--rule); align-self: start; }
.cols { columns: 2 18em; column-gap: 28px; column-rule: 1px solid var(--rule); }
.cols p { break-inside: avoid-column; }
.cols.short { columns: auto; max-width: 62ch; }
/* An opening line that hands straight to the pull quote is too short to
   carry a three-line drop; it takes a raised initial instead. */
.drop:has(+ .promptquote)::first-letter { float: none; font-size: 2.1em; line-height: 1; padding: 0 2px 0 0; vertical-align: -.08em; }
.promptquote { margin: 12px 0; padding: 2px 0 2px 14px; border-left: 2px solid var(--gold); break-inside: avoid-column; }
.promptquote p { margin: 0 0 4px; font-size: 18px; font-style: italic; line-height: 1.35; color: var(--ink); }
.promptquote cite { font-family: var(--f-mono); font-style: normal; font-size: 10px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-soft); }
.promptquote cite::before { content: "— "; }
.log { list-style: none; margin: 0; padding: 0; font-family: var(--f-mono); font-size: 12.5px; }
.log li { display: grid; grid-template-columns: 6em minmax(0, auto) minmax(0, 1fr); gap: 10px; padding: 6px 0; border-bottom: 1px dotted var(--rule); }
.log time { color: var(--ink-faint); }
.log .s { color: var(--ink); font-weight: 600; }
.wire h2 { font-size: 22px; margin-bottom: 10px; }
.stat { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; font-family: var(--f-mono); font-size: 12px; padding: 7px 0; border-bottom: 1px dotted var(--rule); }
.stat b { color: var(--ink); font-weight: 600; }
.meter { grid-column: 1 / -1; height: 5px; background: var(--paper-deep); border: 1px solid var(--rule); }
.meter i { display: block; height: 100%; background: var(--accent); }
.meter i.low { background: var(--green); }
.note { font-size: 13.5px; color: var(--ink-faint); font-style: italic; margin-top: 10px; }
.wire .brief { padding: 12px 0; border-bottom: 1px solid var(--rule); }
.wire .brief:last-child { border-bottom: 0; }
.wire .brief h3 { font-size: 17px; margin-bottom: 4px; }
.wire .brief p { font-size: 15px; margin: 0; }
.wire .brief p.kicker { font-size: 11px; margin-bottom: 6px; }
.desk { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 28px; padding-block: 22px; border-bottom: 3px double var(--rule); }
.desk > * { min-width: 0; }
.desk.single { grid-template-columns: minmax(0, 1fr); }
.desk.single article { max-width: 46em; }

/* ---- A desk slot ------------------------------------------------------- */
.slot { padding-block: 22px; border-bottom: 3px double var(--rule); }
.slot-head { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; gap: 6px 18px; border-top: 1px solid var(--rule); padding-top: 10px; }
.slot-kicker { font-family: var(--f-mono); font-size: 10.5px; letter-spacing: .15em; text-transform: uppercase; color: var(--gold); margin: 0; }
.slot-kicker .src { color: var(--ink-soft); letter-spacing: .08em; }
.slot-kicker .src::before { content: " · "; color: var(--rule); }
.slot-kicker .src .brand-mark { width: 11px; height: 11px; margin-right: 4px; vertical-align: -1px; }
.slot-status { font-family: var(--f-mono); font-size: 10px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-soft); display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; }
.slot-status .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--green); flex: 0 0 auto; }
.slot.live .slot-status .dot { animation: pulse 2.4s ease-in-out infinite; }
.slot.closed .slot-status .dot, .slot.offline .slot-status .dot { background: transparent; border: 1px solid var(--ink-faint); }
.slot.offline .slot-status .dot { border-color: var(--gold); }
.slot.down .slot-status .dot { background: var(--red); }
.slot.expired .slot-status .dot { background: transparent; border: 1px solid var(--red); }
.slot h2 { font-size: 26px; margin: 8px 0 0; }
.slot .deck { font-size: 17px; margin: 8px 0 12px; }
.slot-body { min-width: 0; }
.slot-foot { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 18px; margin-top: 12px; padding-top: 8px; border-top: 1px solid var(--rule); font-family: var(--f-mono); font-size: 10.5px; letter-spacing: .04em; color: var(--ink-soft); }
.slot-foot a, .notice a, .dir-row a { color: color-mix(in srgb, var(--accent) 78%, var(--ink)); text-decoration: none; border-bottom: 1px solid color-mix(in srgb, var(--accent) 40%, transparent); transition: border-color 120ms ease, color 120ms ease; }
.slot-foot a:hover, .notice a:hover, .dir-row a:hover { border-color: var(--accent); }
.notice { margin: 10px 0 0; padding: 12px 14px; border-left: 2px solid var(--gold); background: var(--paper-deep); font-size: 14px; font-style: italic; color: var(--ink-soft); }
.notice.down { border-left-color: var(--red); }
.notice p { margin: 0 0 6px; }
.notice p:last-child { margin: 0; }
.notice .mono { font-style: normal; font-size: 12px; color: var(--ink); }
.ghost { opacity: .55; }
.ghost-tag { display: inline-block; font-family: var(--f-mono); font-size: 9.5px; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-soft); border: 1px solid var(--rule); padding: 1px 6px; margin-bottom: 8px; }
.letters { list-style: none; margin: 0; padding: 0; columns: 2 17em; column-gap: 28px; }
.letters li { break-inside: avoid; display: grid; grid-template-columns: 5.2em minmax(0, 1fr); gap: 10px; padding: 8px 0; border-bottom: 1px dotted var(--rule); }
.letters time { font-family: var(--f-mono); font-size: 11px; color: var(--ink-soft); padding-top: 2px; }
.letters b { color: var(--ink); font-weight: 600; }
.letters p { margin: 2px 0 0; font-size: 14px; line-height: 1.35; }
.schedule { width: 100%; border-collapse: collapse; font-size: 14px; }
.schedule td { padding: 6px 8px 6px 0; border-bottom: 1px dotted var(--rule); vertical-align: top; }
.schedule td:first-child { font-family: var(--f-mono); font-size: 11.5px; color: var(--ink-soft); width: 5em; }
.schedule td:last-child { text-align: right; font-family: var(--f-mono); font-size: 10.5px; color: var(--ink-soft); }
.schedule b { color: var(--ink); font-weight: 600; }
.notes { list-style: none; margin: 0; padding: 0; }
.notes li { padding: 8px 0; border-bottom: 1px dotted var(--rule); font-size: 14px; }
.notes b { color: var(--ink); font-weight: 600; }
.notes .when { font-family: var(--f-mono); font-size: 10.5px; color: var(--ink-soft); }
.desk-row { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 28px; border-bottom: 3px double var(--rule); }
.desk-row > * { min-width: 0; padding-block: 22px; }
.desk-row .desk, .desk-row .slot { border-bottom: 0; padding-block: 0; }
.desk-row.solo, .desk-row:not(:has(.slot)) { grid-template-columns: minmax(0, 1fr); }
.desk-pair { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 28px; border-bottom: 3px double var(--rule); }
.desk-pair > * { min-width: 0; padding-block: 22px; }
.desk-pair .slot { border-bottom: 0; padding-block: 0; }
.desk-pair.solo { grid-template-columns: minmax(0, 1fr); }
.ahead-row { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 28px; border-bottom: 3px double var(--rule); }
.ahead-row > * { min-width: 0; }
.ahead-row .slot { border-bottom: 0; padding-block: 0; }
.ahead-row:not(:has(.slot)) { grid-template-columns: minmax(0, 1fr); }
.directory { padding-block: 18px 22px; border-top: 3px double var(--rule); }
.back .directory { grid-column: 1 / -1; padding: 0 0 18px; border-left: 0; border-top: 0; border-bottom: 1px solid var(--rule); }
.back .directory + section { padding-left: 0; border-left: 0; }
.directory h2 { font-size: 22px; margin-bottom: 4px; }
.directory .standfirst { font-size: 14px; font-style: italic; color: var(--ink-soft); margin: 0 0 10px; }
.dir-list { display: grid; grid-template-columns: 1fr 1fr; gap: 0 28px; }
.dir-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1px 12px; padding: 9px 0; border-bottom: 1px dotted var(--rule); }
.dir-row .name { font-size: 15px; color: var(--ink); }
.dir-row .name span { display: block; font-family: var(--f-mono); font-size: 9.5px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-soft); margin-top: 1px; }
.dir-row .state { font-family: var(--f-mono); font-size: 9.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-faint); text-align: right; white-space: nowrap; }
.dir-row.open .state { color: var(--green); }
.dir-row.expired .state, .dir-row.error .state { color: var(--red); }
.dir-row.offline .state, .dir-row.closed .state { color: var(--ink-soft); }
.dir-row .detail { grid-column: 1 / -1; font-size: 12.5px; color: var(--ink-soft); }
.dir-row .act { grid-column: 2; text-align: right; font-family: var(--f-mono); font-size: 10.5px; }
.dir-foot { margin-top: 12px; font-family: var(--f-mono); font-size: 10.5px; letter-spacing: .03em; color: var(--ink-soft); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 12px; }
.desk.other { border-bottom: 3px double var(--rule); }
@keyframes pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .35; transform: scale(.82); } }
@media (prefers-reduced-motion: reduce) {
  .slot.live .slot-status .dot { animation: none; }
  .slot-foot a, .notice a, .dir-row a { transition: none; }
}
a:focus-visible, .btn:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
a:active { color: var(--ink); }
.btn:active { border-color: var(--accent); }
.table-wrap { overflow-x: auto; margin: 6px 0 12px; }
table { width: 100%; border-collapse: collapse; font-family: var(--f-mono); font-size: 12.5px; }
th { text-align: left; font-weight: 600; color: var(--ink-faint); text-transform: uppercase; letter-spacing: .06em; font-size: 10.5px; border-bottom: 1px solid var(--ink-faint); padding: 6px 8px 6px 0; }
td { padding: 6px 8px 6px 0; border-bottom: 1px dotted var(--rule); color: var(--ink-soft); vertical-align: top; }
.keys { display: flex; flex-wrap: wrap; gap: 8px; margin: 4px 0 12px; }
kbd { font-family: var(--f-mono); font-size: 12px; color: var(--ink); background: var(--paper-deep); border: 1px solid var(--rule); border-bottom-width: 2px; padding: 2px 7px; border-radius: 3px; }
.facts { font-family: var(--f-mono); font-size: 11.5px; color: var(--ink-faint); margin: 8px 0 10px; }
.facts b { color: var(--ink); font-weight: 600; }
.fold-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 14px 0 0; }
.fold-head h2 { font-size: 15px; font-family: var(--f-mono); font-weight: 600; letter-spacing: .16em; text-transform: uppercase; color: var(--ink-faint); }
.fold-head .fold-note { font-family: var(--f-mono); font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-faint); }
.fold-note .app { white-space: nowrap; }
.fold-note .app + .app::before { content: " · "; color: var(--rule); }
.fold-note .app .brand-mark { width: 12px; height: 12px; margin-right: 4px; vertical-align: -1.5px; }
.fold { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); padding-block: 14px 22px; }
.fold > article { min-width: 0; padding: 0 20px; border-left: 1px solid var(--rule); }
.fold > article:first-child { padding-left: 0; border-left: 0; }
.fold > article:last-child { padding-right: 0; }
.fold .wide { grid-column: span 2; }
figure { margin: 0 0 12px; }
figure img { display: block; width: 100%; height: auto; border: 1px solid var(--rule); }
.portrait { margin: 14px 0 4px; width: 100%; }
.portrait img { filter: grayscale(1) contrast(1.1); }
.plate-photo { display: block; position: relative; }
.portrait.screen .plate-photo::after { content: ""; position: absolute; inset: 0; pointer-events: none;
  background: radial-gradient(circle, transparent 38%, var(--paper) 40%) 0 0 / 4px 4px; mix-blend-mode: multiply; opacity: .55; }
.portrait figcaption { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; font-size: 13px; font-style: italic; color: var(--ink-faint); margin-top: 6px; }
.portrait figcaption > span:first-child { flex: 1 1 14em; }
.inspiration img { filter: grayscale(1) contrast(1.08); }
.overquote { position: absolute; inset: 0 0 auto; margin: 0; padding: 7% 9% 18%; text-align: center; color: #fff;
  background: linear-gradient(to bottom, rgba(0, 0, 0, .55), rgba(0, 0, 0, 0)); text-shadow: 0 1px 12px rgba(0, 0, 0, .5); }
.overquote p { font-family: var(--f-serif); font-style: italic; font-weight: 600; font-size: clamp(18px, 2.6vw, 32px); line-height: 1.2; margin: 0 0 .4em; text-wrap: balance; }
.overquote cite { font-family: var(--f-mono); font-style: normal; font-size: 11px; letter-spacing: .14em; text-transform: uppercase; }
.overquote cite::before { content: "— "; }
.pace { margin: 16px 0 6px; padding: 12px 0 2px; border-top: 1px solid var(--rule); }
.pace h3 { font-size: 18px; margin-bottom: 8px; }
.pace-row { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; padding: 8px 0; border-top: 1px dotted var(--rule); }
.pace-row span { font-family: var(--f-mono); font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-faint); }
.pace-row b { font-family: var(--f-mono); color: var(--ink); }
.pace-row.flag b { color: var(--red); }
.pace-row p { grid-column: 1 / -1; margin: 0; font-size: 14px; color: var(--ink-soft); }
.rating { display: inline-flex; gap: 6px; }
.rate { padding: 4px 7px; line-height: 0; }
.rate svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linejoin: round; }
.rate[aria-pressed="true"][data-verdict="good"] { color: var(--green); border-color: var(--green); }
.rate[aria-pressed="true"][data-verdict="bad"] { color: var(--red); border-color: var(--red); }
.rated { flex-basis: 100%; font-style: normal; font-family: var(--f-mono); font-size: 11px; }
.rated:empty { display: none; }
figcaption { font-family: var(--f-mono); font-size: 10.5px; color: var(--ink-faint); margin-top: 5px; }
.label { font-family: var(--f-mono); font-size: 11.5px; line-height: 1.6; border-top: 1px solid var(--rule); padding-top: 8px; }
.label dt { color: var(--ink-faint); text-transform: uppercase; letter-spacing: .08em; font-size: 10px; }
.label dd { margin: 0 0 6px; }
.quote { font-size: 25px; line-height: 1.25; font-style: italic; color: var(--ink); margin: 6px 0 12px; text-wrap: pretty; }
.quote::before { content: "\201C"; color: var(--gold); font-family: var(--f-plate); font-size: 1.9em; line-height: 0; vertical-align: -.35em; margin-right: 4px; font-style: normal; }
.quote.small { font-size: 18px; margin: 4px 0 8px; }
.tag { display: inline-block; font-family: var(--f-mono); font-size: 10.5px; letter-spacing: .1em; text-transform: uppercase; color: var(--paper); background: var(--gold); padding: 1px 7px; }
.cycle { display: flex; gap: 1px; margin: 8px 0 4px; height: 10px; }
.cycle i { flex: 1; background: var(--rule); }
.cycle i.done { background: var(--ink-faint); }
.cycle i.today { background: var(--gold); }
.ahead { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr) minmax(0, 1fr); padding-block: 14px 22px; }
.ahead.duo { grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); }
.ahead > section, .back > section { min-width: 0; padding: 0 20px; border-left: 1px solid var(--rule); }
.ahead > section:first-child, .back > section:first-child { padding-left: 0; border-left: 0; }
.ahead > section:last-child, .back > section:last-child { padding-right: 0; }
.ahead h2, .back h2 { font-size: 22px; margin-bottom: 10px; }
.trend { display: grid; grid-template-columns: minmax(0, .9fr) minmax(0, 1.1fr); gap: 28px; padding-block: 16px 22px; border-top: 1px solid var(--rule); }
.trend > * { min-width: 0; }
.trend h2 { font-size: 22px; margin-bottom: 8px; }
.trend .almanac { margin-top: 10px; }
.trend .facts { margin-top: 4px; }
.trend-line .forecast { stroke-dasharray: 4 5; stroke-opacity: .75; }
.trend-line .ring { fill: none; stroke: var(--accent); }
.wx-now { display: flex; align-items: center; gap: 14px; }
.wx-hi { font-weight: 800; font-size: 54px; line-height: 1; color: var(--ink); }
.wx-hi span { font-size: 26px; color: var(--ink-faint); font-weight: 600; }
.wx-desc { font-size: 16px; color: var(--ink); }
.spark, .bars { display: block; width: 100%; height: auto; margin: 10px 0 6px; overflow: visible; }
.spark text, .bars text { font-family: var(--f-mono); font-size: 9.5px; fill: var(--ink-faint); }
.spark .area { fill: var(--accent); fill-opacity: .14; }
.spark .line { fill: none; stroke: var(--accent); stroke-width: 1.8; stroke-linejoin: round; }
.spark .grid, .bars .grid { stroke: var(--rule); stroke-width: 1; stroke-dasharray: 2 3; }
.spark .dot { fill: var(--gold); }
.bars .bar { fill: var(--rule); }
.bars .bar.on { fill: var(--accent); }
.bars .val { fill: var(--ink); font-weight: 600; }
.almanac { font-family: var(--f-mono); font-size: 12px; }
.almanac div { display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; border-bottom: 1px dotted var(--rule); }
.almanac b { color: var(--ink); font-weight: 600; text-align: right; }
.outlook { font-family: var(--f-mono); font-size: 12px; }
.outlook div { display: grid; grid-template-columns: 3em minmax(0, 1fr) auto; gap: 10px; padding: 5px 0; border-bottom: 1px dotted var(--rule); }
.outlook b { color: var(--gold); font-weight: 600; }
.outlook em { font-style: normal; color: var(--ink); }
.meanwhile { margin-top: 14px; padding: 10px 12px; background: var(--paper-deep); border-left: 2px solid var(--accent); font-size: 15px; font-style: italic; }
.meanwhile p { margin: 0; }
.next { display: grid; gap: 12px; }
.next > div { padding-bottom: 12px; border-bottom: 1px dotted var(--rule); }
.next > div:last-child { border-bottom: 0; }
.next .src { font-family: var(--f-mono); font-size: 10.5px; letter-spacing: .12em; text-transform: uppercase; color: var(--accent); }
.next h3 { font-size: 18px; margin: 2px 0 4px; }
.next p { font-size: 15px; margin: 0 0 6px; }
.magazine { padding-block: 14px 22px; border-bottom: 3px double var(--rule); }
.mag-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; margin-top: 14px; }
.models { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 28px; padding-block: 16px 22px; border-top: 1px solid var(--rule); }
.models > * { min-width: 0; }
.models h2 { font-size: 22px; margin-bottom: 8px; }
.models .table-wrap { margin-top: 16px; }
.models-table td b { color: var(--ink); font-weight: 600; }
.models-table th:last-child, .models-table td:last-child { text-align: right; }
.models .src { display: block; font-family: var(--f-mono); font-size: 10.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-faint); margin-top: 2px; }
.modelbar { display: block; max-width: 220px; height: 3px; margin-top: 5px; background: var(--paper-deep); }
.modelbar i { display: block; height: 100%; background: var(--accent); }
.models-month { border-left: 1px solid var(--rule); padding-left: 24px; }
.models.quiet { grid-template-columns: minmax(0, 1fr); gap: 0; }
.models.quiet .models-month { border-left: 0; padding-left: 0; }
.models.quiet .model-bars { max-width: 34em; }
.models.quiet .models-day h2 { font-size: 18px; margin-bottom: 2px; }
.models.quiet .models-day .note { margin-top: 4px; }
.models.quiet .models-month { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--rule); }
.models.quiet .almanac { max-width: 34em; }
.model-total { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 10px; margin: 4px 0 12px; }
.model-total b { font-family: var(--f-serif); font-size: 40px; font-weight: 800; color: var(--ink); line-height: 1; }
.model-total span { font-family: var(--f-mono); font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-faint); }
.model-bars { margin-top: 14px; }
.models-by { margin: 22px 0 0; }
.models-by + .model-bars { margin-top: 4px; }
.model-bars .row { padding: 7px 0; border-bottom: 1px dotted var(--rule); }
.model-bars .row > div:first-child { display: flex; justify-content: space-between; gap: 10px; font-family: var(--f-mono); font-size: 11.5px; }
.model-bars .row b { color: var(--ink); font-weight: 600; }
.model-bars .meter { margin-top: 5px; }
.perks { padding-block: 16px 22px; border-top: 1px solid var(--rule); }
.perk-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px; }
.perk { border: 1px solid var(--rule); background: var(--paper-deep); padding: 10px; min-width: 0; }
.perk.on { border-color: var(--accent); }
.perk.active { box-shadow: inset 0 0 0 1px var(--accent); }
.perk.upnext { border-style: dashed; }
.perk.locked { opacity: .55; }
.perk .swatch { display: flex; height: 30px; margin-bottom: 8px; border: 1px solid var(--rule); }
.perk .swatch i { flex: 1; }
.perk h3 { font-size: 15px; margin: 0 0 3px; }
.perk .kicker { margin: 0 0 3px; }
.perk .note { font-size: 11.5px; margin: 0; }
.pro { display: grid; grid-template-columns: auto minmax(0, 1.6fr) minmax(0, .7fr); gap: 18px 24px; align-items: center; margin-block: 4px 22px; padding: 18px 20px; background: var(--paper-deep); border: 1px solid var(--rule); border-left: 3px solid var(--gold); }
.pro-mark { display: grid; place-items: center; width: 54px; height: 54px; border: 1px solid var(--gold); color: var(--gold); font-family: var(--f-plate); font-size: 38px; line-height: 1; }
.pro-copy { min-width: 0; }
.pro-copy h2 { font-size: 30px; margin-bottom: 6px; }
.pro-copy .deck { font-size: 17px; margin: 0 0 8px; }
.pro-copy .note { margin: 0; }
.pro-cta { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; justify-self: end; }
.btn.pro-btn { border-color: var(--gold); border-width: 1.5px; color: var(--gold); padding: 11px 18px; font-size: 13px; letter-spacing: .02em; text-transform: none; }
a.btn.pro-btn { display: inline-block; text-decoration: none; }
.btn.pro-btn:hover { background: var(--gold); color: var(--paper); }
span.btn.pro-btn { cursor: default; }
span.btn.pro-btn:hover { background: transparent; color: var(--gold); }
/* The Pro banner: a dotted gold outline round the pitch, and a blurred example of two desks. */
.pro-preview { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 20px 32px; align-items: center; margin-block: 4px 22px; padding: 22px 24px; background: var(--paper-deep); border: 2px dotted var(--gold); border-radius: 6px; }
.pro-names { list-style: none; margin: 0 0 16px; padding: 0; display: flex; flex-wrap: wrap; gap: 4px 14px; font-family: var(--f-mono); font-size: 10.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-soft); }
.pro-names b { color: var(--ink); font-weight: 600; }
.pro-names li + li::before { content: "·"; margin-right: 14px; color: var(--rule); }
.pro-sample { position: relative; margin: 0; min-width: 0; }
/* Slightly out of focus: it reads as a preview of the layout, never as mail. */
.pro-sample-sheet { display: grid; gap: 14px; padding: 16px 18px; background: var(--paper); border: 1px solid var(--rule); border-radius: 4px; box-shadow: 0 1px 2px rgba(0,0,0,.08), 0 10px 24px -14px rgba(0,0,0,.35); filter: blur(1.6px); user-select: none; }
.pro-sample-desk .slot-kicker { margin: 0; }
.pro-sample-desk h3 { font-size: 19px; margin: 4px 0 6px; }
.pro-sample-desk .log { font-size: 11.5px; }
.pro-sample-desk .log li { grid-template-columns: 5.6em minmax(0, auto) minmax(0, 1fr); padding: 5px 0; }
.pro-sample-tag { font-style: normal; font-family: var(--f-mono); font-size: 9.5px; letter-spacing: .08em; text-transform: uppercase; color: var(--gold); }
.pro-sample figcaption { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); width: max-content; max-width: calc(100% - 24px); display: flex; align-items: center; gap: 8px; padding: 7px 12px; background: var(--paper); border: 1px solid var(--rule); border-radius: 999px; box-shadow: 0 4px 14px -6px rgba(0,0,0,.35); font-size: 13px; font-style: italic; color: var(--ink-soft); }
.pro-preview-copy { min-width: 0; }
.pro-preview-copy .kicker { color: var(--ink-soft); }
.pro-preview-copy h2 { font-size: 30px; margin-bottom: 6px; }
.pro-preview-copy .deck { font-size: 17px; margin: 0 0 12px; }
.pro-preview-copy .note { color: var(--ink-soft); margin: 8px 0 0; }
.pro-preview .pro-cta { justify-self: start; }
.pro-tag { display: inline-block; font-family: var(--f-mono); font-size: 9.5px; letter-spacing: .1em; text-transform: uppercase; color: var(--ink); border: 1px solid var(--gold); padding: 1px 6px; white-space: nowrap; }
.habit { --cell: 26px; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 20px 36px; align-items: start; padding-block: 16px 22px; border-top: 1px solid var(--rule); }
.habit-grid { display: grid; grid-template-columns: auto auto; gap: 8px 10px; align-items: center; }
.habit-days { display: grid; grid-template-rows: repeat(7, var(--cell)); gap: 4px; align-items: center; font-family: var(--f-mono); font-size: 10px; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-faint); }
.habit-cells { display: grid; grid-template-rows: repeat(7, var(--cell)); grid-auto-flow: column; grid-auto-columns: var(--cell); gap: 4px; }
.habit .cell { display: grid; place-items: center; border: 1px solid var(--rule); background: var(--paper-deep); font-family: var(--f-mono); font-size: 13px; line-height: 1; color: var(--paper); }
.habit .cell.on { background: var(--accent); border-color: var(--accent); }
.habit .cell.today { border-color: var(--gold); box-shadow: inset 0 0 0 1px var(--gold); }
.habit .cell.future, .habit .cell.before { background: transparent; border-style: dotted; opacity: .45; }
.habit-copy { max-width: 36em; }
.habit-copy h2 { font-size: 26px; margin-bottom: 8px; }
.habit-copy .note { margin-top: 12px; }
.back { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr) minmax(0, 1fr); padding-block: 18px 22px; border-top: 3px double var(--rule); }
.back .how { font-size: 14px; color: var(--ink-faint); font-style: italic; margin-bottom: 10px; }
.jumble { display: grid; gap: 9px; }
.jrow { display: grid; grid-template-columns: minmax(0, 1fr) 7.2em 1.4em; align-items: center; gap: 10px; }
.jrow .clue { font-size: 14px; line-height: 1.3; }
.jrow .clue b { display: block; font-family: var(--f-mono); font-size: 15px; letter-spacing: .3em; color: var(--gold); font-weight: 600; }
.jrow input { width: 100%; font-family: var(--f-mono); font-size: 14px; letter-spacing: .18em; text-transform: uppercase; color: var(--ink); background: var(--paper-deep); border: 1px solid var(--rule); padding: 5px 7px; }
.jrow input.right { border-color: var(--green); color: var(--green); }
.jrow .mark { font-family: var(--f-mono); color: var(--green); text-align: center; }
.jtools { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-top: 12px; font-family: var(--f-mono); font-size: 12px; color: var(--ink-faint); }
.btn { font-family: var(--f-mono); font-size: 11.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--ink); background: transparent; border: 1px solid var(--rule); padding: 5px 10px; cursor: pointer; }
.btn:hover { border-color: var(--accent); color: var(--accent); }
.hang[aria-pressed="true"] { border-color: var(--gold); color: var(--gold); }
body.hung { background-size: auto 100vh; background-repeat: repeat-x; }
.tip { background: var(--paper-deep); border: 1px solid var(--rule); padding: 14px 14px 4px; margin: 6px 0 12px; }
.corrections { border: 1px solid var(--rule); border-top: 2px solid var(--red); padding: 10px 12px; margin-bottom: 16px; font-size: 14px; }
.corrections .kicker { color: var(--red); }
.corrections p:last-child { margin: 0; }
.ad { font-size: 14px; line-height: 1.4; padding: 8px 0; border-bottom: 1px dotted var(--rule); margin: 0; }
.ad:last-child { border-bottom: 0; }
.ad b { font-family: var(--f-mono); font-size: 11px; letter-spacing: .12em; color: var(--gold); font-weight: 600; margin-right: 4px; }
.issues { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; padding: 14px 0; margin-top: 8px; border-top: 3px double var(--rule); font-family: var(--f-mono); font-size: 12px; letter-spacing: .04em; }
.issues .allgroup { display: flex; gap: 8px; align-items: center; justify-self: center; }
.issues > :first-child { justify-self: start; }
.issues > :last-child { justify-self: end; }
.issues a { text-decoration: none; }
.issues .off { color: var(--ink-faint); }
.issues .all { display: inline-flex; align-items: center; gap: 8px; padding: 8px 16px; border: 1px solid var(--accent); background: var(--paper-deep); color: var(--ink); font-size: 11.5px; letter-spacing: .1em; text-transform: uppercase; white-space: nowrap; }
.issues .all:hover { background: var(--accent); color: var(--paper); border-color: var(--accent); }
.issues .all .count { display: inline-grid; place-items: center; min-width: 20px; height: 20px; padding-inline: 5px; border-radius: 999px; background: var(--accent); color: var(--paper); font-size: 10px; letter-spacing: 0; }
.issues .all:hover .count { background: var(--paper); color: var(--accent); }
.issues .all.ghost { background: transparent; border-color: var(--rule); color: var(--ink-soft); }
.issues .all.ghost:hover { background: var(--accent); border-color: var(--accent); color: var(--paper); }

/* The integration library: a card per app, enabled or not. */
.lib-sheet { max-width: 1180px; }
.lib-wrap { columns: 3 300px; column-gap: 40px; column-rule: 1px solid var(--rule); margin-top: 8px; }
.lib-group { break-inside: avoid; padding-bottom: 22px; }
/* Pages set before the groups existed restyle with bare heads and rows. */
.lib-head { break-after: avoid; }
.int-card { break-inside: avoid; }
.lib-head { margin: 0; padding: 14px 0 6px; border-bottom: 2px solid var(--ink); font-family: var(--f-mono); font-size: 10.5px; letter-spacing: .14em; text-transform: uppercase; color: var(--ink-soft); }
.lib { display: block; margin: 0; }
/* A directory row, not a card: the mark, the name and its action, the blurb. */
.int-card { position: relative; display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; grid-template-areas: "mark name cta" "mark desc stat"; gap: 2px 12px; padding: 12px 0; border-bottom: 1px dotted var(--rule); }
.int-card:last-child { border-bottom: 0; }
.int-top { display: contents; }
.brand-mark { width: 1em; height: 1em; fill: currentColor; vertical-align: -0.12em; flex: none; }
.int-mark { grid-area: mark; align-self: start; display: inline-grid; place-items: center; width: 34px; height: 34px; border: 1px solid var(--rule); font-family: var(--f-mono); font-size: 12px; font-weight: 700; letter-spacing: .04em; color: var(--ink-faint); }
.int-mark .brand-mark { width: 20px; height: 20px; vertical-align: 0; }
.int-card.on .int-mark { background: var(--accent); color: var(--paper); border-color: var(--accent); }
.int-card h3 { grid-area: name; margin: 0; font-size: 17px; line-height: 1.25; align-self: center; }
.int-card.off h3 { color: var(--ink-soft); font-weight: 400; }
.int-desc { grid-area: desc; margin: 0; font-size: 13px; line-height: 1.4; color: var(--ink-faint); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.int-pill { grid-area: stat; justify-self: end; align-self: start; font-family: var(--f-mono); font-size: 9.5px; letter-spacing: .1em; text-transform: uppercase; color: var(--green); white-space: nowrap; }
.int-pill.on::before { content: ""; display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: var(--green); margin-right: 6px; vertical-align: 1px; }
/* Not enabled is already said by the Connect action beside it; keep it for screen readers only. */
.int-pill.off { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.int-cta { grid-area: cta; justify-self: end; align-self: center; font-family: var(--f-mono); font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase; color: var(--accent); text-decoration: none; white-space: nowrap; padding: 4px 0; }
.int-cta:hover, .int-cta:focus-visible { text-decoration: underline; text-underline-offset: 3px; }
.int-cta.on { color: var(--ink-soft); }

/* Subpage navigation, at the top where the paper keeps it. */
/* The bound volume's contents: the leads read as headlines, not log lines. */
.contents td:nth-child(3) { font-family: var(--f-serif); font-size: 16px; color: var(--ink); letter-spacing: 0; }
.contents td:nth-child(2), .contents td:nth-child(4) { white-space: nowrap; font-variant-numeric: tabular-nums; }
.topnav { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; padding-bottom: 12px; margin-bottom: 18px; border-bottom: 1px solid var(--rule); font-family: var(--f-mono); font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-faint); }
.topnav > :first-child { justify-self: start; }
.topnav > :last-child { justify-self: end; }
.topnav .navlinks, .issues .navlinks { display: flex; gap: 14px; align-items: center; }
.topnav a { text-decoration: none; }
.topnav a:hover { color: var(--accent); }

/* The wires: the integrations this reader has connected, one card each.
   Only connected tools are here, so there is no "Enabled" pill: presence is
   the status. The New chip sits in the corner so it never crowds the name. */
.wires { padding-block: 6px 18px; }
.wire-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; }
.wire-card { position: relative; display: flex; align-items: flex-start; gap: 14px; padding: 16px; border: 1px solid var(--rule); background: var(--paper-deep); text-decoration: none; }
.wire-card:hover { border-color: var(--accent); }
.wire-card .int-mark { width: 44px; height: 44px; font-size: 14px; background: var(--accent); color: var(--paper); border-color: var(--accent); }
.wire-card .int-mark .brand-mark { width: 24px; height: 24px; }
.wire-body { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1; padding-right: 52px; }
.wire-body b { font-size: 18px; line-height: 1.1; color: var(--ink); }
.wire-cat { font-family: var(--f-mono); font-size: 10px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-faint); }
.wire-desc { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin-top: 2px; font-size: 13px; line-height: 1.35; color: var(--ink-soft); }
.wire-new { position: absolute; top: 12px; right: 12px; display: inline-grid; place-items: center; padding: 3px 7px; background: var(--accent); color: var(--paper); font-family: var(--f-mono); font-size: 9.5px; letter-spacing: .1em; text-transform: uppercase; cursor: pointer; }
.wire-new:hover { background: var(--gold); }

/* Sections filled by the readers, under the wires cards. */
.wires-section { padding: 4px 0 18px; }
.wires-section h2 { font-size: 24px; margin: 0 0 8px; }
.wires-section em { font-style: normal; font-family: var(--f-mono); font-size: 10px; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-faint); margin-left: 6px; }
.yearago { margin: 0 0 12px; padding: 10px 12px; background: var(--paper-deep); border-left: 2px solid var(--gold); }
.yearago p:last-child { margin: 0; }
.colophon { padding-top: 14px; border-top: 1px solid var(--rule); font-family: var(--f-mono); font-size: 11px; color: var(--ink-faint); line-height: 1.7; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 24px; }

/* On the table: the sheet as paper lying on a desk. Grain and wood are
   drawn here (SVG noise and gradients), so nothing is downloaded. */
[data-style="table"] body {
  background-color: #2a1d14;
  background-image:
    radial-gradient(ellipse at 50% 18%, rgba(255, 236, 200, .16), transparent 62%),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='600' height='600'%3E%3Cfilter id='w'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.012 .32' numOctaves='3' seed='7'/%3E%3CfeColorMatrix values='0 0 0 0 .32 0 0 0 0 .2 0 0 0 0 .11 0 0 0 .9 0'/%3E%3C/filter%3E%3Crect width='600' height='600' filter='url(%23w)'/%3E%3C/svg%3E"),
    linear-gradient(180deg, #3b2919, #241811);
  background-size: 100% 100%, 600px 600px, 100% 100%;
  background-repeat: no-repeat, repeat, no-repeat;
  background-position: center top, 0 0, center top;
  background-attachment: fixed;
}
[data-style="table"] body.hung { background-size: auto 100vh; }
[data-style="table"] {
  --grain: url("data:image/png;base64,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");
}
[data-style="table"] .sheet {
  background: var(--grain), linear-gradient(172deg, rgba(255, 255, 255, .05), rgba(0, 0, 0, .05)), var(--paper);
  border: 0;
  -webkit-backdrop-filter: none; backdrop-filter: none;
  /* Square to the window: a sheet thousands of pixels tall, even a half
     degree off, slides its edges sideways as it scrolls over the still desk.
     The tilt stays on the share card, which never scrolls. */
  box-shadow:
    0 1px 1px rgba(0, 0, 0, .22),
    0 3px 6px rgba(0, 0, 0, .18),
    0 18px 30px -8px rgba(0, 0, 0, .45),
    0 46px 90px -20px rgba(0, 0, 0, .55),
    inset 0 0 70px rgba(120, 90, 50, .08);
}
/* The fold across the middle, and the edges catching a little shade. */
[data-style="table"] .sheet::before {
  content: ""; position: absolute; inset: 0; pointer-events: none; z-index: 1;
  background:
    linear-gradient(180deg, transparent 49.4%, rgba(0, 0, 0, .09) 49.85%, rgba(255, 255, 255, .07) 50.15%, transparent 50.6%),
    linear-gradient(90deg, rgba(0, 0, 0, .05), transparent 8%, transparent 92%, rgba(0, 0, 0, .06));
}
[data-style="table"] .sheet h1, [data-style="table"] .sheet h2, [data-style="table"] .plate { text-shadow: 0 0 .6px rgba(0, 0, 0, .35); }
[data-style="table"] figure img { filter: grayscale(1) contrast(1.08) sepia(.18); }
[data-style="table"] .wallnote { color: rgba(255, 240, 220, .75); }

/* The scene styles: the sheet rests somewhere rather than on a bare page.
   Every backdrop is gradients and inline SVG, so nothing is downloaded. */
[data-style="sky"], [data-style="space"], [data-style="nomad"], [data-style="overlook"], [data-style="tropical"] {
  --grain: url("data:image/png;base64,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");
}
[data-style="sky"] body, [data-style="space"] body, [data-style="nomad"] body, [data-style="overlook"] body, [data-style="tropical"] body {
  background-color: var(--scene-color);
  background-image: var(--scene);
  background-size: var(--scene-size);
  background-repeat: var(--scene-repeat);
  background-position: var(--scene-pos);
  background-attachment: fixed;
}
[data-style="sky"] body.hung, [data-style="space"] body.hung, [data-style="nomad"] body.hung, [data-style="overlook"] body.hung, [data-style="tropical"] body.hung {
  background-size: var(--scene-size); background-repeat: var(--scene-repeat);
}
[data-style="sky"] .sheet, [data-style="space"] .sheet, [data-style="nomad"] .sheet, [data-style="overlook"] .sheet, [data-style="tropical"] .sheet {
  background: var(--grain), var(--paper);
  border: 0;
  -webkit-backdrop-filter: none; backdrop-filter: none;
  /* Lifted, never tilted: a tilt on a scrolling sheet reads as drift (see the table style). */
  transform: translateY(var(--sheet-lift, 0));
  box-shadow: var(--sheet-shadow);
}
/* Give the place a band of its own above the sheet, so the look reads at the fold. */
@media screen {
  [data-style="sky"] .desktop, [data-style="space"] .desktop, [data-style="nomad"] .desktop, [data-style="overlook"] .desktop, [data-style="tropical"] .desktop {
    padding-block-start: clamp(28px, 9vw, 128px);
  }
}
[data-style="sky"] .wallnote, [data-style="space"] .wallnote, [data-style="nomad"] .wallnote, [data-style="overlook"] .wallnote, [data-style="tropical"] .wallnote {
  color: var(--note-color); text-shadow: var(--note-shadow, none);
}

/* In the sky: daylight over a bank of cloud. */
[data-style="sky"] {
  --scene-color: #8ec5e2;
  --scene:
    radial-gradient(circle at 78% 10%, rgba(255, 250, 224, .98), rgba(255, 238, 186, .32) 13%, transparent 32%),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1200' height='340'%3E%3Cfilter id='b' x='-20%25' y='-40%25' width='140%25' height='180%25'%3E%3CfeGaussianBlur stdDeviation='16'/%3E%3C/filter%3E%3Cg fill='%23ffffff' opacity='.82' filter='url(%23b)'%3E%3Cellipse cx='170' cy='220' rx='180' ry='46'/%3E%3Cellipse cx='300' cy='192' rx='118' ry='36'/%3E%3Cellipse cx='600' cy='246' rx='220' ry='50'/%3E%3Cellipse cx='740' cy='212' rx='128' ry='38'/%3E%3Cellipse cx='1020' cy='238' rx='186' ry='44'/%3E%3C/g%3E%3C/svg%3E"),
    linear-gradient(180deg, #4f9ccd 0%, #8ec5e2 32%, #d6ebf1 66%, #f8e7cf 100%);
  --scene-size: 100% 100%, 1200px auto, 100% 100%;
  --scene-repeat: no-repeat, repeat-x, no-repeat;
  --scene-pos: center top, center 58%, center top;
  --sheet-rotate: .25deg;
  --sheet-lift: -4px;
  --sheet-shadow: 0 2px 2px rgba(20, 60, 90, .1), 0 18px 40px -12px rgba(20, 60, 90, .32), 0 50px 90px -28px rgba(20, 60, 90, .45);
  --note-color: #16394b;
  --note-shadow: 0 1px 0 rgba(255, 255, 255, .35);
}

/* Zero gravity: a sheet adrift over a nebula. */
[data-style="space"] {
  --scene-color: #05060f;
  --scene:
    radial-gradient(ellipse at 20% 14%, rgba(122, 92, 210, .36), transparent 44%),
    radial-gradient(ellipse at 82% 76%, rgba(40, 130, 160, .26), transparent 46%),
    radial-gradient(circle at 50% 116%, rgba(80, 100, 180, .32), transparent 56%),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='900' height='900'%3E%3Cg fill='%23ffffff'%3E%3Ccircle cx='42' cy='84' r='.9' opacity='.8'/%3E%3Ccircle cx='130' cy='210' r='.7' opacity='.6'/%3E%3Ccircle cx='220' cy='60' r='1.1' opacity='.9'/%3E%3Ccircle cx='318' cy='150' r='.6' opacity='.5'/%3E%3Ccircle cx='390' cy='40' r='.8' opacity='.7'/%3E%3Ccircle cx='470' cy='240' r='1' opacity='.8'/%3E%3Ccircle cx='560' cy='110' r='.7' opacity='.6'/%3E%3Ccircle cx='650' cy='300' r='.9' opacity='.7'/%3E%3Ccircle cx='740' cy='70' r='1.2' opacity='.9'/%3E%3Ccircle cx='820' cy='190' r='.6' opacity='.5'/%3E%3Ccircle cx='880' cy='340' r='.8' opacity='.6'/%3E%3Ccircle cx='60' cy='360' r='1' opacity='.7'/%3E%3Ccircle cx='150' cy='470' r='.7' opacity='.5'/%3E%3Ccircle cx='250' cy='560' r='.9' opacity='.7'/%3E%3Ccircle cx='340' cy='430' r='.6' opacity='.4'/%3E%3Ccircle cx='430' cy='520' r='1.1' opacity='.8'/%3E%3Ccircle cx='520' cy='640' r='.7' opacity='.5'/%3E%3Ccircle cx='610' cy='470' r='.8' opacity='.6'/%3E%3Ccircle cx='700' cy='580' r='1' opacity='.7'/%3E%3Ccircle cx='790' cy='430' r='.6' opacity='.4'/%3E%3Ccircle cx='860' cy='520' r='.9' opacity='.7'/%3E%3Ccircle cx='30' cy='650' r='.8' opacity='.6'/%3E%3Ccircle cx='120' cy='760' r='.6' opacity='.4'/%3E%3Ccircle cx='210' cy='840' r='.9' opacity='.7'/%3E%3Ccircle cx='300' cy='700' r='.7' opacity='.5'/%3E%3Ccircle cx='400' cy='800' r='1' opacity='.7'/%3E%3Ccircle cx='500' cy='860' r='.6' opacity='.4'/%3E%3Ccircle cx='600' cy='760' r='.8' opacity='.6'/%3E%3Ccircle cx='700' cy='840' r='.7' opacity='.5'/%3E%3Ccircle cx='800' cy='700' r='.9' opacity='.7'/%3E%3Ccircle cx='870' cy='800' r='.6' opacity='.4'/%3E%3Ccircle cx='90' cy='180' r='.6' opacity='.4'/%3E%3Ccircle cx='280' cy='300' r='.7' opacity='.5'/%3E%3Ccircle cx='460' cy='340' r='.6' opacity='.4'/%3E%3Ccircle cx='640' cy='200' r='.8' opacity='.6'/%3E%3Ccircle cx='760' cy='360' r='.7' opacity='.5'/%3E%3Ccircle cx='30' cy='520' r='.6' opacity='.4'/%3E%3Ccircle cx='180' cy='640' r='.8' opacity='.6'/%3E%3Ccircle cx='540' cy='40' r='.9' opacity='.7'/%3E%3Ccircle cx='330' cy='760' r='.6' opacity='.4'/%3E%3C/g%3E%3C/svg%3E"),
    linear-gradient(180deg, #05060f 0%, #10142a 55%, #05060f 100%);
  --scene-size: 100% 100%, 100% 100%, 100% 100%, 900px 900px, 100% 100%;
  --scene-repeat: no-repeat, no-repeat, no-repeat, repeat, no-repeat;
  --scene-pos: center top, center top, center bottom, 0 0, center top;
  --sheet-rotate: -.45deg;
  --sheet-lift: -6px;
  --sheet-shadow: 0 0 0 1px rgba(160, 190, 255, .16), 0 2px 2px rgba(0, 0, 0, .45), 0 24px 50px -10px rgba(0, 0, 0, .8), 0 60px 120px -30px rgba(60, 90, 200, .45);
  --note-color: #c9d6ff;
  --note-shadow: 0 1px 6px rgba(0, 0, 0, .9);
}

/* Digital nomad: a warm dusk over a city roofline. */
[data-style="nomad"] {
  --scene-color: #3b2c45;
  --scene:
    radial-gradient(ellipse at 72% 82%, rgba(255, 166, 92, .55), transparent 46%),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1400' height='240'%3E%3Cg fill='%2315121f'%3E%3Crect x='0' y='150' width='70' height='90'/%3E%3Crect x='80' y='120' width='52' height='120'/%3E%3Crect x='142' y='168' width='88' height='72'/%3E%3Crect x='240' y='96' width='46' height='144'/%3E%3Crect x='296' y='140' width='74' height='100'/%3E%3Crect x='380' y='112' width='58' height='128'/%3E%3Crect x='448' y='176' width='96' height='64'/%3E%3Crect x='554' y='88' width='42' height='152'/%3E%3Crect x='606' y='132' width='78' height='108'/%3E%3Crect x='694' y='158' width='64' height='82'/%3E%3Crect x='768' y='104' width='50' height='136'/%3E%3Crect x='828' y='146' width='86' height='94'/%3E%3Crect x='924' y='118' width='44' height='122'/%3E%3Crect x='978' y='170' width='92' height='70'/%3E%3Crect x='1080' y='92' width='48' height='148'/%3E%3Crect x='1138' y='138' width='76' height='102'/%3E%3Crect x='1224' y='156' width='60' height='84'/%3E%3Crect x='1294' y='110' width='52' height='130'/%3E%3Crect x='1356' y='174' width='44' height='66'/%3E%3C/g%3E%3Cg fill='%23ffbf73' opacity='.5'%3E%3Crect x='16' y='166' width='6' height='8'/%3E%3Crect x='34' y='186' width='6' height='8'/%3E%3Crect x='96' y='142' width='5' height='7'/%3E%3Crect x='250' y='118' width='5' height='7'/%3E%3Crect x='266' y='146' width='5' height='7'/%3E%3Crect x='396' y='132' width='5' height='7'/%3E%3Crect x='566' y='110' width='5' height='7'/%3E%3Crect x='624' y='152' width='5' height='7'/%3E%3Crect x='784' y='126' width='5' height='7'/%3E%3Crect x='846' y='168' width='5' height='7'/%3E%3Crect x='1096' y='114' width='5' height='7'/%3E%3Crect x='1156' y='158' width='5' height='7'/%3E%3Crect x='1310' y='132' width='5' height='7'/%3E%3C/g%3E%3C/svg%3E"),
    linear-gradient(180deg, #171a2e 0%, #392b45 36%, #804d4e 68%, #e0925f 100%);
  --scene-size: 100% 100%, 1400px 240px, 100% 100%;
  --scene-repeat: no-repeat, repeat-x, no-repeat;
  --scene-pos: center top, center bottom, center top;
  --sheet-rotate: .2deg;
  --sheet-lift: -2px;
  --sheet-shadow: 0 2px 2px rgba(30, 10, 10, .18), 0 18px 40px -12px rgba(40, 15, 10, .45), 0 50px 100px -30px rgba(20, 0, 0, .6);
  --note-color: #ffe6cf;
  --note-shadow: 0 1px 6px rgba(0, 0, 0, .55);
}

/* View overlooking: ridges and a low sun. */
[data-style="overlook"] {
  --scene-color: #5d7f9c;
  --scene:
    radial-gradient(circle at 22% 14%, rgba(255, 238, 202, .9), rgba(255, 220, 170, .3) 14%, transparent 32%),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1600' height='520'%3E%3Cpath fill='%23324a63' d='M0 330 L180 220 L340 310 L520 170 L700 320 L880 230 L1060 340 L1240 200 L1420 310 L1600 210 L1600 520 L0 520 Z'/%3E%3Cpath fill='%234a6478' opacity='.9' d='M0 390 L200 300 L380 380 L560 270 L740 390 L920 310 L1120 400 L1320 290 L1500 380 L1600 330 L1600 520 L0 520 Z'/%3E%3Cpath fill='%236b7f8c' opacity='.7' d='M0 450 L220 390 L420 460 L620 380 L820 470 L1020 400 L1220 470 L1420 410 L1600 460 L1600 520 L0 520 Z'/%3E%3C/svg%3E"),
    linear-gradient(180deg, #243b55 0%, #5d7f9c 30%, #d9a77e 62%, #f3d2a8 100%);
  --scene-size: 100% 100%, 1600px 520px, 100% 100%;
  --scene-repeat: no-repeat, repeat-x, no-repeat;
  --scene-pos: center top, center bottom, center top;
  --sheet-rotate: .2deg;
  --sheet-lift: -3px;
  --sheet-shadow: 0 2px 2px rgba(20, 40, 60, .14), 0 20px 44px -12px rgba(20, 40, 60, .4), 0 60px 110px -30px rgba(20, 30, 50, .55);
  --note-color: #f7e3c8;
  --note-shadow: 0 1px 6px rgba(0, 0, 0, .5);
}

/* Tropical landscape: sea, sun and two palms. */
[data-style="tropical"] {
  --scene-color: #1e7f86;
  --scene:
    radial-gradient(circle at 82% 14%, rgba(255, 246, 205, .98), rgba(255, 226, 150, .38) 12%, transparent 30%),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1600' height='900'%3E%3Cg id='p' fill='none' stroke='%23063d3f' stroke-linecap='round'%3E%3Cpath d='M132 900 Q152 762 128 636' stroke-width='26'/%3E%3Cpath d='M128 636 Q62 590 14 602' stroke-width='15'/%3E%3Cpath d='M128 636 Q56 632 10 670' stroke-width='15'/%3E%3Cpath d='M128 636 Q72 700 30 744' stroke-width='15'/%3E%3Cpath d='M128 636 Q124 558 92 508' stroke-width='15'/%3E%3Cpath d='M128 636 Q188 590 238 594' stroke-width='15'/%3E%3Cpath d='M128 636 Q192 648 234 692' stroke-width='15'/%3E%3C/g%3E%3Cuse href='%23p'/%3E%3Cuse href='%23p' transform='translate(1600 0) scale(-1 1)'/%3E%3C/svg%3E"),
    linear-gradient(180deg, #6fd0d0 0%, #a8e6e0 32%, #4fb9b8 58%, #1e7f86 100%);
  --scene-size: 100% 100%, 1600px 900px, 100% 100%;
  --scene-repeat: no-repeat, no-repeat, no-repeat;
  --scene-pos: center top, center bottom, center top;
  --sheet-rotate: .3deg;
  --sheet-lift: -5px;
  --sheet-shadow: 0 2px 2px rgba(0, 50, 50, .16), 0 18px 44px -12px rgba(0, 50, 50, .4), 0 55px 110px -30px rgba(0, 30, 30, .55);
  --note-color: #063d3f;
  --note-shadow: 0 1px 0 rgba(255, 255, 255, .35);
}

/* The share card: a fixed 1200×630 frame for social posts. */
.card-body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: var(--paper); }
[data-style="table"] .card-body { background-size: 100% 100%, 600px 600px, 100% 100%; }
.card { box-sizing: border-box; width: 1120px; height: 560px; margin: 35px 40px; padding: 30px 40px 22px; display: flex; flex-direction: column; background: var(--paper); border: 2px solid var(--accent); position: relative; }
[data-style="table"] .card { border: 0; transform: rotate(-.6deg); box-shadow: 0 3px 6px rgba(0,0,0,.25), 0 30px 60px -12px rgba(0,0,0,.6);
  background: var(--grain, none), var(--paper); }
[data-style="sky"] .card-body, [data-style="space"] .card-body, [data-style="nomad"] .card-body, [data-style="overlook"] .card-body, [data-style="tropical"] .card-body {
  background-color: var(--scene-color);
  background-image: var(--scene);
  background-size: var(--scene-size);
  background-repeat: var(--scene-repeat);
  background-position: var(--scene-pos);
}
[data-style="sky"] .card, [data-style="space"] .card, [data-style="nomad"] .card, [data-style="overlook"] .card, [data-style="tropical"] .card {
  border: 0;
  transform: rotate(var(--sheet-rotate, 0deg));
  box-shadow: var(--sheet-shadow);
  background: var(--grain), var(--paper);
}
.card .plate { font-size: 64px; padding: 0; }
.card .dateline { margin-top: 10px; }
.card-main { flex: 1; display: flex; gap: 32px; align-items: stretch; margin-top: 22px; min-height: 0; }
.card-copy { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.card h1 { font-size: 50px; line-height: 1.02; margin-top: 6px; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
.card h1.fit-l { font-size: 96px; letter-spacing: -.025em; -webkit-line-clamp: 2; }
.card h1.fit-m { font-size: 68px; letter-spacing: -.02em; -webkit-line-clamp: 3; }
.card.with-pic h1 { font-size: 42px; }
.card.with-pic h1.fit-l { font-size: 64px; -webkit-line-clamp: 3; }
.card.with-pic h1.fit-m { font-size: 50px; }
.card-stats { display: flex; gap: 34px; margin-top: auto; padding-top: 16px; border-top: 1px solid var(--rule); }
.card-stats b { display: block; font-family: var(--f-serif); font-size: 44px; font-variant-numeric: lining-nums tabular-nums; color: var(--ink); line-height: 1; }
.card-stats span { font-family: var(--f-mono); font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-faint); }
.card-pic { flex: 0 0 470px; margin: 0; position: relative; overflow: hidden; border: 1px solid var(--rule); }
.card-pic img { width: 100%; height: 100%; object-fit: cover; filter: grayscale(1) contrast(1.08); display: block; }
.card-pic blockquote { position: absolute; inset: 0 0 auto; margin: 0; padding: 22px 26px 50px; text-align: center; color: #fff; background: linear-gradient(rgba(0,0,0,.6), rgba(0,0,0,0)); text-shadow: 0 1px 10px rgba(0,0,0,.5); }
.card-pic p { font-family: var(--f-serif); font-style: italic; font-weight: 600; font-size: 22px; line-height: 1.2; margin: 0 0 6px; }
.card-pic cite { font-family: var(--f-mono); font-style: normal; font-size: 10px; letter-spacing: .14em; text-transform: uppercase; }
.card-foot { margin-top: 14px; font-family: var(--f-mono); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-faint); }
@media (max-width: 920px) {
  .fold { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 22px; }
  /* The day book drops under the weather and week, so they keep their width. */
  .ahead-row { grid-template-columns: minmax(0, 1fr); }
  .ahead-row > .slot, .ahead-row > :last-child:not(.ahead-main) { border-top: 1px solid var(--rule); padding-top: 18px; }
  .fold > article:nth-child(odd) { padding-left: 0; border-left: 0; }
  .ahead, .back { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); row-gap: 22px; }
  .perk-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ahead > section:nth-child(3), .back > section:nth-child(3) { grid-column: 1 / -1; padding-left: 0; border-left: 0; border-top: 1px solid var(--rule); padding-top: 16px; }
  .back .directory ~ section:nth-child(3) { grid-column: auto; padding-left: 20px; border-left: 1px solid var(--rule); border-top: 0; padding-top: 0; }
  .back .directory ~ section:nth-child(4) { grid-column: 1 / -1; padding-left: 0; border-left: 0; border-top: 1px solid var(--rule); padding-top: 16px; }
}
@media (max-width: 760px) {
  .front, .desk, .mag-cols, .habit, .models, .trend, .pro, .pro-preview, .desk-row, .desk-pair, .ahead-row { grid-template-columns: minmax(0, 1fr); }
  .pro-mark { display: none; }
  .pro-cta { justify-self: start; }
  .pro-preview-copy h2 { font-size: 26px; }
  .models-month { border-left: 0; padding-left: 0; border-top: 1px solid var(--rule); padding-top: 16px; }
  .lead { padding-right: 0; }
  .wire { padding-left: 0; border-left: 0; border-top: 1px solid var(--rule); }
  .ears span:nth-child(2) { display: none; }
  .seal { width: 78px; height: 78px; font-size: 8px; top: 8px; right: 8px; }
}
@media (max-width: 560px) {
  body { background-attachment: scroll; }
  .fold, .ahead, .ahead.duo, .back { grid-template-columns: minmax(0, 1fr); }
  .fold .wide { grid-column: auto; }
  .ears { flex-wrap: wrap; align-items: flex-start; gap: 6px 12px; font-size: 10px; }
  .ears > span:first-child { flex: 1 1 100%; }
  .ear-w { flex: 1 1 100%; justify-content: space-between; }
  .perk-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .fold > article, .ahead > section, .back > section { padding: 16px 0 0 !important; border-left: 0 !important; border-top: 1px solid var(--rule); }
  .letters { columns: 1; }
  .dir-list { grid-template-columns: 1fr; }
  [data-style] .sheet { transform: none; }
}
/* Paper texture, chosen in Settings and drawn in every style: grain over the
   whole sheet (one pre-rendered tile of random dots: an SVG noise filter
   painted unevenly across WebKit's tiles, as blocks and seams on the page), and the folds of a sheet folded in four. Folds are lit, not
   drawn: a lit buckle either side of each one, shadow gathered in the vale, a
   narrow lit band past the crest, a second faint ridge a fold leaves beside
   itself, and wear where hands held the corners. Every width is in pixels, so
   a long page never smears the bands (the old stretched 1000-square did).
   The vertical fold is struck at half the horizontal's strength: it runs
   straight through the reading column, where the eye must not be caught.
   One layer between the sheet's ground and its type, scrolls with the sheet,
   and is off a printed copy. */
:root { --tex-grain-a: none; --tex-grain-b: none; --tex-creases: none; }
[data-grain="on"] { --tex-grain-a: url("data:image/png;base64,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"); --tex-grain-b: none; }
[data-creases="on"] { --tex-creases:
  linear-gradient(90deg, transparent calc(50% - 120px), rgba(30,25,16,.009) calc(50% - 80px), rgba(30,25,16,.022) calc(50% - 10px), rgba(30,25,16,.035) calc(50% - 2px), rgba(255,255,248,.01) calc(50% + 2px), rgba(255,255,248,.025) calc(50% + 14px), transparent calc(50% + 90px)),
  linear-gradient(90deg, transparent calc(50% - 26px), rgba(45,38,26,.025) calc(50% - 7px), rgba(40,34,24,.05) calc(50% - 2.5px), rgba(32,27,19,.10) calc(50% - .5px), transparent calc(50% + 2px)),
  linear-gradient(90deg, transparent calc(50% + 1px), rgba(255,255,246,.15) calc(50% + 2.5px), rgba(255,255,246,.06) calc(50% + 6px), rgba(255,255,246,.015) calc(50% + 18px), transparent calc(50% + 30px)),
  linear-gradient(90deg, transparent calc(50% - 6px), rgba(40,34,24,.02) calc(50% - 4px), transparent calc(50% - 2px)),
  linear-gradient(180deg, transparent calc(50% - 150px), rgba(30,25,16,.016) calc(50% - 90px), rgba(30,25,16,.04) calc(50% - 10px), rgba(30,25,16,.062) calc(50% - 2px), rgba(255,255,248,.018) calc(50% + 2px), rgba(255,255,248,.045) calc(50% + 16px), transparent calc(50% + 120px)),
  linear-gradient(180deg, transparent calc(50% - 34px), rgba(45,38,26,.045) calc(50% - 8px), rgba(40,34,24,.09) calc(50% - 2.5px), rgba(32,27,19,.18) calc(50% - .5px), transparent calc(50% + 2px)),
  linear-gradient(180deg, transparent calc(50% + 1px), rgba(255,255,246,.26) calc(50% + 2.5px), rgba(255,255,246,.11) calc(50% + 7px), rgba(255,255,246,.025) calc(50% + 22px), transparent calc(50% + 44px)),
  radial-gradient(150px 130px at 0 0, rgba(74,58,32,.05), transparent 72%),
  radial-gradient(150px 130px at 100% 0, rgba(74,58,32,.045), transparent 72%),
  radial-gradient(170px 140px at 0 100%, rgba(74,58,32,.05), transparent 72%),
  radial-gradient(170px 140px at 100% 100%, rgba(74,58,32,.04), transparent 72%),
  radial-gradient(80px 140px at 2% 46%, rgba(74,58,32,.035), transparent 70%); }
/* On a dark sheet the folds stay dark: deeper shadow in the vale, and the
   lit side cut to a whisper. A bright crest on dark paper reads as a drawn
   line across the page, not a fold. Same geometry as the light set. */
[data-tone="dark"][data-creases="on"] { --tex-creases:
  linear-gradient(90deg, transparent calc(50% - 120px), rgba(0,0,0,.03) calc(50% - 80px), rgba(0,0,0,.06) calc(50% - 10px), rgba(0,0,0,.09) calc(50% - 2px), rgba(255,255,255,.004) calc(50% + 2px), rgba(255,255,255,.008) calc(50% + 14px), transparent calc(50% + 90px)),
  linear-gradient(90deg, transparent calc(50% - 26px), rgba(0,0,0,.06) calc(50% - 7px), rgba(0,0,0,.11) calc(50% - 2.5px), rgba(0,0,0,.2) calc(50% - .5px), transparent calc(50% + 2px)),
  linear-gradient(90deg, transparent calc(50% + 1px), rgba(255,255,255,.025) calc(50% + 2.5px), rgba(255,255,255,.01) calc(50% + 6px), transparent calc(50% + 18px)),
  linear-gradient(90deg, transparent calc(50% - 6px), rgba(0,0,0,.05) calc(50% - 4px), transparent calc(50% - 2px)),
  linear-gradient(180deg, transparent calc(50% - 150px), rgba(0,0,0,.045) calc(50% - 90px), rgba(0,0,0,.09) calc(50% - 10px), rgba(0,0,0,.14) calc(50% - 2px), rgba(255,255,255,.006) calc(50% + 2px), rgba(255,255,255,.012) calc(50% + 16px), transparent calc(50% + 120px)),
  linear-gradient(180deg, transparent calc(50% - 34px), rgba(0,0,0,.1) calc(50% - 8px), rgba(0,0,0,.2) calc(50% - 2.5px), rgba(0,0,0,.34) calc(50% - .5px), transparent calc(50% + 2px)),
  linear-gradient(180deg, transparent calc(50% + 1px), rgba(255,255,255,.04) calc(50% + 2.5px), rgba(255,255,255,.015) calc(50% + 7px), transparent calc(50% + 22px)),
  radial-gradient(150px 130px at 0 0, rgba(0,0,0,.14), transparent 72%),
  radial-gradient(150px 130px at 100% 0, rgba(0,0,0,.12), transparent 72%),
  radial-gradient(170px 140px at 0 100%, rgba(0,0,0,.14), transparent 72%),
  radial-gradient(170px 140px at 100% 100%, rgba(0,0,0,.11), transparent 72%),
  radial-gradient(80px 140px at 2% 46%, rgba(0,0,0,.09), transparent 70%); }
[data-tone="dark"][data-grain="on"] { --tex-grain-a: url("data:image/png;base64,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"); --tex-grain-b: none; }
[data-grain="on"] .sheet, [data-creases="on"] .sheet { isolation: isolate; }
/* Each texture on its own layer, so each takes one size: the creases are
   many gradients drawn once across the whole sheet, the grain one tile that
   repeats. In one shared layer the size list cycled over the gradients and
   tiled the folds into a plaid. The creases take the place of the table
   style's single fold. */
[data-creases="on"] .sheet::before {
  content: ""; position: absolute; inset: 0; pointer-events: none; z-index: -1;
  background: none;
  background-image: var(--tex-creases);
  background-size: 100% 100%;
  background-repeat: no-repeat;
}
[data-grain="on"] .sheet::after {
  content: ""; position: absolute; inset: 0; pointer-events: none; z-index: -1;
  background-image: var(--tex-grain-a);
  background-size: 256px 256px;
  background-repeat: repeat;
}
/* On paper: a broadsheet, black on white, no window and no wallpaper. */
@page { size: 11in 17in; margin: 0.5in; }
@media print {
  :root { --paper: #fff; --paper-deep: #f3f3f3; --ink: #000; --ink-soft: #111; --ink-faint: #555; --rule: #999; --accent: #000; --gold: #000; --red: #000; --green: #000; }
  body { background: #fff !important; font-size: 11pt; }
  [data-style] .sheet { transform: none !important; box-shadow: none !important; background: #fff !important; }
  [data-style] .sheet::before { display: none !important; }
  .sheet::after { display: none !important; }
  .share { display: none; }
  .desktop { padding: 0; }
  .sheet { border: 0; box-shadow: none; background: #fff; max-width: none; padding: 0; backdrop-filter: none; }
  .wallnote, .btn, .jtools, .issues, .jrow input, .jrow .mark, .pro-cta { display: none !important; }
  .seal { background: #fff; color: #000; border-color: #000; box-shadow: none; }
  .habit .cell { border-color: #000; }
  .habit .cell.on { background: #000 !important; color: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .habit .cell.future, .habit .cell.before { opacity: 1; }
  .fold, .ahead, .back, .front, .desk, .habit, .models, .perks, .pro, .pro-preview, .slot, .desk-row, .desk-pair, .ahead-row, .directory { break-inside: avoid; }
  .slot-foot a, .notice a, .dir-row .act { display: none !important; }
  .slot.live .slot-status .dot { animation: none !important; }
  .pro { grid-template-columns: auto minmax(0, 1fr); }
  .perk .swatch { display: none; }
  figure img { filter: grayscale(1); }
  a { color: #000; text-decoration: none; }
}
`

function script(ed) {
  const data = {
    name: ed.name,
    temps: ed.weather && !ed.weather.missing ? ed.weather.temps : [],
    days: ed.week.days.map(d => [d.label, d.date, d.count]),
    wall: ed.theme.wallpaper ? "Printed over your desktop · " + ed.theme.wallpaper + ", " + ed.theme.theme : "",
    art: ed.picks.easel && ed.picks.easel.title ? "Printed over " + (ed.picks.easel.artist ? ed.picks.easel.artist + " · " : "") + ed.picks.easel.title : ""
  }
  return "<script>var DAILY = " + JSON.stringify(data).replace(/</g, "\\u003c") + ";\n" + String.raw`
(function () {
  var g = document.getElementById("greet");
  if (g) {
    var h = new Date().getHours(), n = DAILY.name ? ", " + DAILY.name + "." : ".";
    g.textContent = (h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening") + n;
  }
  var NS = "http://www.w3.org/2000/svg";
  function el(tag, attrs, parent, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    parent.appendChild(e);
    return e;
  }
  var sp = document.getElementById("spark"), temps = DAILY.temps;
  if (sp && temps.length > 1) {
    var lo = Math.floor(Math.min.apply(null, temps) - 1), hi = Math.ceil(Math.max.apply(null, temps) + 1);
    var L = 26, R = 292, T = 8, B = 72, last = temps.length - 1;
    var x = function (i) { return L + (R - L) * i / last; };
    var y = function (t) { return B - (B - T) * (t - lo) / Math.max(1, hi - lo); };
    [lo, Math.round((lo + hi) / 2), hi].forEach(function (t) {
      el("line", { "class": "grid", x1: L, x2: R, y1: y(t), y2: y(t) }, sp);
      el("text", { x: L - 5, y: y(t) + 3, "text-anchor": "end" }, sp, t + "°");
    });
    var pts = temps.map(function (t, i) { return x(i).toFixed(1) + "," + y(t).toFixed(1); });
    el("polygon", { "class": "area", points: x(0) + "," + B + " " + pts.join(" ") + " " + x(last) + "," + B }, sp);
    el("polyline", { "class": "line", points: pts.join(" ") }, sp);
    var hiI = temps.indexOf(Math.max.apply(null, temps));
    el("circle", { "class": "dot", cx: x(hiI), cy: y(temps[hiI]), r: 3.2 }, sp);
    [[0, "12a"], [6, "6a"], [12, "12p"], [18, "6p"], [last, "11p"]].forEach(function (h) {
      el("text", { x: x(h[0]), y: 88, "text-anchor": h[0] === 0 ? "start" : h[0] === last ? "end" : "middle" }, sp, h[1]);
    });
  }
  var bs = document.getElementById("bars");
  if (bs) {
    var max = Math.max(5, Math.max.apply(null, DAILY.days.map(function (d) { return d[2]; })));
    var top = 14, base = 112, slot = 300 / 7, w = slot * 0.56;
    [0, max].forEach(function (v) { var yy = base - (base - top) * v / max; el("line", { "class": "grid", x1: 0, x2: 300, y1: yy, y2: yy }, bs); });
    DAILY.days.forEach(function (d, i) {
      var cx = slot * i + slot / 2, hgt = Math.max(2, (base - top) * d[2] / max);
      el("rect", { "class": "bar" + (d[2] ? " on" : ""), x: cx - w / 2, y: base - hgt, width: w, height: hgt }, bs);
      if (d[2]) el("text", { "class": "val", x: cx, y: base - hgt - 5, "text-anchor": "middle" }, bs, d[2]);
      el("text", { x: cx, y: base + 16, "text-anchor": "middle" }, bs, d[0]);
      el("text", { x: cx, y: base + 29, "text-anchor": "middle" }, bs, d[1]);
    });
  }
  document.querySelectorAll(".cycle").forEach(function (c) {
    var pos = +c.dataset.pos, total = +c.dataset.total;
    for (var i = 1; i <= total; i++) { var t = document.createElement("i"); if (i < pos) t.className = "done"; if (i === pos) t.className = "today"; c.appendChild(t); }
  });
  var hang = document.getElementById("hang"), art = document.getElementById("easel-img"), note = document.getElementById("wallnote");
  if (hang && art) {
    var wall = getComputedStyle(document.body).backgroundImage;
    hang.addEventListener("click", function () {
      var on = hang.getAttribute("aria-pressed") !== "true";
      hang.setAttribute("aria-pressed", on ? "true" : "false");
      document.body.style.backgroundImage = on ? 'url("' + art.src + '")' : wall;
      document.body.classList.toggle("hung", on);
      hang.textContent = on ? "Take it down" : "Hang it behind the paper";
      if (note) note.textContent = on ? DAILY.art : DAILY.wall;
    });
  }
  // The page can't write to disk, so a verdict goes to the menu bar app by its
  // inkwell-daily:// link; the command is shown for anyone without the app.
  var pf = document.querySelector(".portrait");
  if (pf) {
    var store = "inkwell-portrait-" + pf.dataset.date, said = pf.querySelector(".rated");
    var mark = function (v) {
      pf.querySelectorAll(".rate").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.verdict === v ? "true" : "false"); });
      if (v) said.textContent = "Sent to Inkwell. Without the menu bar app: inkwell-daily portrait " + v + " " + pf.dataset.date;
    };
    try { mark(localStorage.getItem(store)); } catch (e) {}
    pf.querySelectorAll(".rate").forEach(function (b) {
      b.addEventListener("click", function () {
        mark(b.dataset.verdict);
        try { localStorage.setItem(store, b.dataset.verdict); } catch (e) {}
        location.href = "inkwell-daily://portrait?verdict=" + b.dataset.verdict + "&date=" + encodeURIComponent(pf.dataset.date);
      });
    });
  }
  var inputs = document.querySelectorAll("#jumble input"), score = document.getElementById("jscore");
  function check() {
    var n = 0;
    inputs.forEach(function (inp) {
      var ok = inp.value.trim().toUpperCase() === inp.dataset.a;
      inp.classList.toggle("right", ok);
      inp.nextElementSibling.textContent = ok ? "✓" : "";
      if (ok) n++;
    });
    if (score) score.textContent = n === inputs.length ? "All " + n + ". Nicely done" + (DAILY.name ? ", " + DAILY.name : "") + "." : n + " of " + inputs.length + " solved";
  }
  inputs.forEach(function (inp) { inp.addEventListener("input", check); });
  var reveal = document.getElementById("reveal");
  if (reveal) reveal.addEventListener("click", function () { inputs.forEach(function (inp) { inp.value = inp.dataset.a; }); check(); });
})();
</script>`
}

function rootTokens(t, wallCss, f) {
  return ":root { color-scheme: " + t.scheme + "; --paper: " + t.paper + "; --paper-deep: " + t.deep + "; --ink: " + t.ink + "; --ink-soft: " + t.soft +
    "; --ink-faint: " + t.faint + "; --rule: " + t.rule + "; --accent: " + t.accent + "; --gold: " + t.gold + "; --red: " + t.red + "; --green: " + t.green +
    "; --sheet: " + t.paper + "; --wall: " + wallCss +
    "; --f-plate: " + f.plate + "; --f-serif: " + f.serif + "; --f-mono: " + f.mono + "; }"
}

// The same tokens as CSS custom properties, for a page already on screen.
function styleTokens(palette, font, look, texture) {
  const t = tokens(palette), f = font && font.url ? font : Fonts.get(font)
  return {
    look: paperStyle(look),
    texture: paperTexture(texture),
    vars: { "color-scheme": t.scheme, "--paper": t.paper, "--paper-deep": t.deep, "--ink": t.ink, "--ink-soft": t.soft, "--ink-faint": t.faint, "--rule": t.rule,
      "--accent": t.accent, "--gold": t.gold, "--red": t.red, "--green": t.green, "--sheet": t.paper, "--f-plate": f.plate, "--f-serif": f.serif, "--f-mono": f.mono },
    fontUrl: f.url
  }
}

// A set page in a new theme and type, without setting it again: only the
// colour and font tokens and the font link change, so it takes no time.
function restyle(html, palette, font, look, texture) {
  const f = font && font.url ? font : Fonts.get(font)
  const out = String(html)
  const root = /<style>:root \{[^}]*\}/.exec(out)
  if (!root) return ""
  const wall = /--wall: (url\("data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+\/=]+"\)|none)/.exec(root[0])
  // The whole stylesheet is today's, so an older edition takes new looks too.
  const sheet = /<style>:root \{[^}]*\}[\s\S]*?<\/style><\/head>/.exec(out)
  if (!sheet) return ""
  // No palette means "keep the theme it was set in": the edition's own tokens
  // stay, and only the type changes. Resetting the tokens here would silently
  // turn a Sunday Paper into a default dark page.
  let rootCss
  let tone
  if (palette) {
    rootCss = rootTokens(tokens(palette), wall ? wall[1] : "none", f)
    tone = tokens(palette).scheme
  } else {
    rootCss = root[0]
      .replace(/--f-plate: [^;]+;/, "--f-plate: " + f.plate + ";")
      .replace(/--f-serif: [^;]+;/, "--f-serif: " + f.serif + ";")
      .replace(/--f-mono: [^;]+;/, "--f-mono: " + f.mono + ";")
    const scheme = /color-scheme: (light|dark)/.exec(root[0])
    tone = scheme ? scheme[1] : "light"
  }
  return out.replace(sheet[0], () => "<style>" + rootCss + STYLE + "</style></head>")
    .replace(/(<link rel="stylesheet" href=")[^"]*(">)/, (m, a, b) => a + esc(f.url) + b)
    .replace(/<html lang="en"(?: data-[a-z]+="[\w-]+")*>/, () => htmlTag(look, texture, tone))
}

// Grain and creases, from config.json's "texture". Only true turns one on.
function paperTexture(texture) {
  const tx = texture && typeof texture === "object" ? texture : {}
  return { grain: tx.grain === true, creases: tx.creases === true }
}

// The page's opening tag: the look, the texture switched on, and the tone.
// "light" is the page's default and carries no attribute; dark says so, so the
// grain can be struck for paper under a dark ink.
function htmlTag(look, texture, tone) {
  const tx = paperTexture(texture)
  return '<html lang="en" data-style="' + paperStyle(look) + '"' + (tx.grain ? ' data-grain="on"' : "") +
    (tx.creases ? ' data-creases="on"' : "") + (tone === "dark" ? ' data-tone="dark"' : "") + ">"
}

const STYLES = ["table", "sky", "space", "nomad", "overlook", "tropical", "flat"]
const DEFAULT_STYLE = "table"

function paperStyle(id) {
  return STYLES.includes(id) ? id : DEFAULT_STYLE
}

function head(title, t, wall, font, look, texture) {
  const f = font && font.url ? font : Fonts.get(font)
  return "<!doctype html>" + htmlTag(look, texture, t.scheme) + "<head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
    "<title>" + esc(title) + "</title>" +
    '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="' + esc(f.url) + '">' +
    "<style>" + rootTokens(t, img(wall) ? 'url("' + img(wall) + '")' : "none", f) +
    STYLE + "</style></head>"
}

// What the reader has connected, as a card each. This is the pre-cut slot: a
// tool appears here the morning after it is connected, and never reorders the
// five named desks above it.
function wiresBlock(ed) {
  const list = ed.wires || []
  if (!list.length) return ""
  const href = ed.integrations ? "integrations.html" : "https://app.composio.dev"
  const note = ed.integrations ? "Open the library →" : "Manage in Composio →"
  return '<div class="fold-head"><h2>The wires</h2><span class="fold-note">' + list.length + " connected · " +
    '<a href="' + href + '"' + (ed.integrations ? "" : ' rel="noreferrer"') + ">" + note + "</a></span></div>" +
    '<section class="wires" aria-label="Connected integrations"><div class="wire-grid">' +
    list.map(i => '<a class="wire-card" href="' + href + '"' + (ed.integrations ? "" : ' rel="noreferrer"') + ">" +
      '<span class="int-mark" aria-hidden="true">' + (Brands.mark(i.name) || esc(monogram(i.name))) + "</span>" +
      '<span class="wire-body"><b>' + esc(i.name) + "</b>" +
      (i.category ? '<span class="wire-cat">' + esc(i.category) + "</span>" : "") +
      (i.description ? '<span class="wire-desc">' + esc(cut(describe(i), 150)) + "</span>" : "") +
      "</span>" +
      (i.isNew ? '<span class="wire-new" data-slug="' + esc(i.slug) + '" title="New this week. Click to dismiss.">New</span>' : "") +
      "</a>").join("") +
    "</div></section>" +
    (list.some(i => i.isNew) ? `<script>
(function () {
  var K = 'inkwell.wires.dismissed', off = {};
  try { off = JSON.parse(localStorage.getItem(K) || '{}') || {} } catch (e) {}
  document.querySelectorAll('.wire-new').forEach(function (el) {
    var s = el.getAttribute('data-slug');
    if (off[s]) { el.remove(); return }
    el.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      off[s] = Date.now();
      try { localStorage.setItem(K, JSON.stringify(off)) } catch (e) {}
      el.remove();
    });
  });
})();
</script>` : "")
}

// The sections the readers filled, grouped by desk. The band is fixed at four
// folds and its order is set by compose(); this is only the last guard against
// a longer list, so the rest of the paper keeps its place.
const MAX_READER_FOLDS = 4

function sectionsBlock(ed) {
  const list = ed.sections || []
  if (!list.length) return ""
  return list.slice(0, MAX_READER_FOLDS).map(s => {
    const apps = (s.apps || []).map(a => '<span class="app">' + Brands.mark(a) + esc(a) + "</span>").join("")
    const items = (s.items || []).map(i => "<li><time>" + esc(i.time) + '</time><span class="s"></span><span><b>' +
      esc(i.title) + "</b>" + (i.detail ? " — " + esc(i.detail) : "") +
      (i.tag ? " <em>" + esc(i.tag) + "</em>" : "") + "</span></li>").join("")
    return '<div class="fold-head"><h2>' + esc(s.title) + '</h2><span class="fold-note">' + apps +
      '</span></div><section class="wires-section"><h2>' + esc(s.headline) +
      '</h2><ul class="log">' + items + "</ul></section>"
  }).join("")
}

function renderEdition(ed) {
  const t = tokens(ed.theme.palette)
  // Escape first, then wrap the last word: the name comes from GECOS.
  const plate = esc(ed.title).replace(/(Inkwell|Sunday)$/, "<span>$1</span>")
  const late = ed.late ? '<div class="seal" role="note" aria-label="Late edition"><div><b>Late</b>edition<br>' + esc(ed.late.time) + "</div></div>" : ""
  return head(ed.title + " · " + Model.shortDate(ed.editionKey || ed.key), t, ed.wallpaper, ed.font, ed.paperStyle, ed.paperTexture) +
    '<body><div class="desktop"><div class="sheet">' + late +
    '<header><div class="ears"><span>Edition <b>' + esc(ed.editionNo) + "</b> · " + esc(Model.readingLine(ed.minutes)) + "</span>" +
    "<span>" + esc(ed.streak || ed.theme.theme) + "</span>" +
    '<span class="ear-w">' + icon(ed.ear.icon) + "<b>" + esc(ed.ear.text) + "</b>" +
    '<a class="share" href="inkwell-daily://share?date=' + esc(ed.editionKey || ed.key) + '" title="Share a card of this edition">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M5 12v7.5h14V12"/></svg>Share</a></span></div>' +
    '<div class="plate">' + plate + "</div>" +
    '<p class="motto"><span id="greet">' + esc(Model.greeting(9, ed.name)) + "</span> All of yesterday's work, set on one page.</p>" +
    '<div class="dateline"><span>' + esc(ed.longDate) + "</span><span>" + esc(ed.delivered) + '</span><span class="live">' + esc(ed.press) + "</span></div></header>" +
    issuesNav(ed) +
    '<section class="front">' + leadBlock(ed.lead) + wireBlock(ed.wire, ed.pace) + "</section>" +
    proPreviewBlock(ed.pro) +
    proWrap(deskSlot(deskFor(ed, "mail"), "mail")) +
    deskRow(ed) +
    wiresBlock(ed) +
    // Reader folds quote private issues and file names, so they stay on the
    // machine like the Pro desks do.
    proWrap(sectionsBlock(ed)) +
    magazineBlock(ed.magazine) +
    picksBlock(ed.picks, ed.key) +
    belowPair(ed) +
    aheadRow(ed) +
    trendBlock(ed.trend) +
    modelBlock(ed.models) +
    habitBlock(ed.habit) +
    perksBlock(ed.perks, ed.theme) +
    proWrap(otherDesksBlock(ed)) +
    backBlock(ed.back, ed.corrections, proWrap(directoryBlock(ed.desks))) +
    '<footer class="colophon"><span>Set on this machine from your agent logs and git' + (ed.proseUsed ? "; headlines rewritten by Claude from those facts" : "") + ".</span>" +
    "<span>" + (ed.weather && ed.weather.source ? "Weather from " + esc(ed.weather.source) + (ed.weather.source === "Open-Meteo" ? "." : " (Open-Meteo data).") : "") + "</span></footer>" +
    "</div>" + (ed.theme.wallpaper ? '<p class="wallnote" id="wallnote">Printed over your desktop · ' + esc(ed.theme.wallpaper) + ", " + esc(ed.theme.theme) + "</p>" : "") +
    "</div>" + script(ed) + "</body></html>\n"
}

// The share card: 1200×630, made to be posted. It carries the masthead, the
// day's headline, the picture and quote if there is one, and counts. Never
// a prompt, a commit subject, a message or anything from a plugin desk.
function renderShareCard(ed) {
  const t = tokens(ed.theme.palette)
  const p = ed.lead.portrait && ed.lead.portrait.quote ? ed.lead.portrait : null
  const pic = p ? img(p.image) : ""
  const n = ed.share || { prompts: 0, commits: 0 }
  const stat = (v, label) => "<div><b>" + esc(v) + "</b><span>" + esc(label) + "</span></div>"
  const stats = [stat(n.prompts, n.prompts === 1 ? "prompt" : "prompts"), stat(n.commits, n.commits === 1 ? "commit" : "commits")]
  if (ed.pace && ed.pace.rows) {
    const focus = ed.pace.rows.find(r => r.id === "focus")
    if (focus) stats.push(stat(focus.value, focus.value === "1" ? "focus block" : "focus blocks"))
  }
  const plate = esc(ed.title).replace(/(Inkwell|Sunday)$/, "<span>$1</span>")
  // The headline is the card: set it as large as its length allows.
  const len = String(ed.lead.headline || "").length
  const fit = len <= 30 ? "fit-l" : len <= 64 ? "fit-m" : "fit-s"
  return head(ed.title + " · " + Model.shortDate(ed.editionKey || ed.key), t, "", ed.font, ed.paperStyle) +
    '<body class="card-body"><main class="card' + (pic ? " with-pic" : "") + '">' +
    '<header><div class="plate">' + plate + '</div><div class="dateline"><span>' + esc(ed.longDate) + "</span><span>Edition " + esc(ed.editionNo) + "</span></div></header>" +
    '<section class="card-main"><div class="card-copy"><p class="kicker">' + esc(ed.lead.kicker || "Yesterday") + '</p><h1 class="' + fit + '">' + esc(ed.lead.headline) + "</h1>" +
    '<div class="card-stats">' + stats.join("") + "</div></div>" +
    (pic ? '<figure class="card-pic"><img src="' + pic + '" alt="The day\'s photograph"><blockquote><p>' + esc(p.quote) + "</p><cite>" + esc(p.author) + "</cite></blockquote></figure>" : "") +
    '</section><footer class="card-foot">Set by Inkwell · a morning paper about yesterday\'s agent work</footer></main></body></html>\n'
}

// Two initials from the name, so a card has a mark without a remote image.
// A one-word name takes its first two letters (GM, GI) rather than a single G.
function monogram(name) {
  const words = String(name || "?").replace(/[^A-Za-z0-9]+/g, " ").trim().split(" ").filter(Boolean)
  if (!words.length) return "?"
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}

function cut(s, n) {
  const v = String(s || "").replace(/\s+/g, " ").trim()
  if (v.length <= n) return v
  return v.slice(0, n - 1).replace(/\s+\S*$/, "") + "…"
}

// A catalogue blurb often opens with the app's own name ("Gmail is Google's…"),
// which the card has already said. Drop it once.
function describe(i) {
  const name = String(i.name || "").trim()
  let d = String(i.description || "").replace(/\s+/g, " ").trim()
  if (name && d.toLowerCase().startsWith(name.toLowerCase() + " ")) {
    d = d.slice(name.length + 1).replace(/^is\s+/i, "")
    if (d) d = d[0].toUpperCase() + d.slice(1)
  }
  return d
}

// The card library: every popular integration, with what is on. Each card
// carries its slug as an id, so the paper's links can open the right one, and
// Plan & license points back to the app's Pro window.
function renderIntegrations(lib, palette, name, font, backKey) {
  const t = tokens(palette)
  const list = (lib && lib.integrations) || []
  const on = list.filter(i => i.connected).length
  const state = (lib && lib.state) || ""
  const title = Model.mastheadTitle(name, false)

  const card = i => '<article class="int-card ' + (i.connected ? "on" : "off") + '" id="' + esc(i.slug) + '" data-slug="' + esc(i.slug) + '">' +
    '<div class="int-top"><span class="int-mark" aria-hidden="true">' + (Brands.mark(i.name) || esc(monogram(i.name))) + "</span>" +
    '<span class="int-pill ' + (i.connected ? "on" : "off") + '">' + (i.connected ? "Enabled" : "Not enabled") + "</span></div>" +
    "<h3>" + esc(i.name) + "</h3>" +
    (i.description ? '<p class="int-desc">' + esc(cut(describe(i), 105)) + "</p>" : "") +
    (i.connected
      ? '<a class="int-cta on" href="https://app.composio.dev" target="_blank" rel="noreferrer" aria-label="Manage ' + esc(i.name) + '">Manage →</a>'
      : '<a class="int-cta" href="' + esc(i.connect || "https://app.composio.dev") + '" target="_blank" rel="noreferrer" aria-label="Connect ' + esc(i.name) + '">Connect →</a>') +
    "</article>"

  // Pre-cut sections: one per category, in the order the catalogue first shows
  // them, so a tool always lands in the same block.
  const order = []
  const groups = new Map()
  for (const i of list) {
    const key = String(i.category || "Other").trim() || "Other"
    if (!groups.has(key)) { groups.set(key, []); order.push(key) }
    groups.get(key).push(i)
  }
  const section = key => '<section class="lib-group"><h2 class="lib-head">' + esc(key) + '</h2><div class="lib">' + groups.get(key).map(card).join("") + "</div></section>"

  // On a served page the library asks the service for its state, so a card
  // flips to Enabled as soon as the provider finishes, without a rebuild.
  const script = state ? `<script>
(function () {
  var w = document.querySelector('.lib-wrap'); if (!w || !w.dataset.state) return;
  function apply(j) {
    if (!j || j.ok !== true) return;
    var n = 0;
    (j.integrations || []).forEach(function (i) {
      if (i.connected) n++;
      var c = w.querySelector('[data-slug="' + i.slug + '"]'); if (!c) return;
      c.classList.toggle('on', i.connected); c.classList.toggle('off', !i.connected);
      var p = c.querySelector('.int-pill');
      if (p) { p.className = 'int-pill ' + (i.connected ? 'on' : 'off'); p.textContent = i.connected ? 'Enabled' : 'Not enabled'; }
      var a = c.querySelector('.int-cta');
      if (a) {
        a.className = 'int-cta' + (i.connected ? ' on' : '');
        a.textContent = i.connected ? 'Manage →' : 'Connect →';
        a.setAttribute('aria-label', (i.connected ? 'Manage ' : 'Connect ') + (i.name || i.slug));
        a.href = i.connected ? 'https://app.composio.dev' : (i.connect || 'https://app.composio.dev');
      }
    });
    var e = document.getElementById('lib-count'); if (e) e.textContent = n;
  }
  function tick() { fetch(w.dataset.state, { cache: 'no-store' }).then(function (r) { return r.json() }).then(apply).catch(function () {}); }
  tick(); setInterval(tick, 4000);
})();
</script>` : ""

  return head("Integrations · " + title, t, "", font) +
    '<body><div class="desktop"><div class="sheet lib-sheet">' +
    '<nav class="topnav"><a href="' + esc(backKey) + '.html">← Back to the paper</a>' +
    '<a href="index.html">All editions</a>' +
    '<span class="navlinks"><a href="inkwell-daily://pro">Plan &amp; license</a>' +
    '<a href="https://app.composio.dev" rel="noreferrer">Manage in Composio →</a></span></nav>' +
    '<header><div class="plate">Integrations</div>' +
    '<div class="dateline"><span>' + (list.length || 25) + ' integrations</span><span><span id="lib-count">' + on + '</span> enabled</span></div></header>' +
    '<p class="motto">The apps Inkwell can read through Composio, grouped by what they are, and which ones are already on. Connect one here; the next paper prints it.</p>' +
    '<div class="lib-wrap" data-state="' + esc(state) + '">' + order.map(section).join("") + "</div>" +
    '<nav class="issues" aria-label="Integrations">' +
    '<a href="' + esc(backKey) + '.html">← Back to the paper</a>' +
    '<span class="allgroup"><a class="all" href="index.html">All editions</a></span>' +
    '<span class="navlinks"><a href="inkwell-daily://pro">Plan &amp; license</a>' +
    '<a href="https://app.composio.dev" rel="noreferrer">Manage in Composio →</a></span>' +
    "</nav></div></div>" + script + "</body></html>\n"
}

// The bound volume: every edition's masthead and lead, newest first.
function renderIndex(entries, palette, name, font) {
  const t = tokens(palette)
  const newest = entries && entries[0] && entries[0].date ? entries[0].date + ".html" : ""
  return head("All editions · " + Model.mastheadTitle(name, false), t, "", font) +
    '<body><div class="desktop"><div class="sheet">' +
    '<nav class="topnav">' +
    (newest ? '<a href="' + esc(newest) + '">← Back to the paper</a>' : "<span></span>") +
    '<span>All editions</span>' +
    '<span>' + num(entries.length) + (entries.length === 1 ? " edition" : " editions") + "</span></nav>" +
    '<header><div class="plate">All editions</div><p class="motto">Every edition, newest first.</p></header>' +
    '<div class="table-wrap"><table class="contents"><thead><tr><th>Date</th><th>Edition</th><th>Lead</th><th>Read</th></tr></thead><tbody>' +
    entries.map(e => '<tr><td><a href="' + esc(e.date) + '.html">' + esc(Model.longDate(e.date)) + "</a>" + (e.weekend ? ' <span class="tag">Sunday</span>' : "") + (e.late ? ' <span class="tag">Late</span>' : "") +
      "</td><td>" + esc(Model.editionNumber(e.date)) + "</td><td>" + esc(e.headline) + "</td><td>" + num(e.minutes) + " min</td></tr>").join("") +
    "</tbody></table></div></div></div></body></html>\n"
}

function plainText(html) {
  return String(html).replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/g, " ")
}

module.exports = { STYLES, renderEdition, renderIndex, renderIntegrations, renderShareCard, restyle, styleTokens, plainText, esc, tokens }
