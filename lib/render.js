// Prints the edition as one self-contained page: a broadsheet in the theme's
// own colours, set on the wallpaper like a window. Pure — an edition object
// in, HTML out.

"use strict"

const Model = require("../Model.js")
const Fonts = require("./fonts.js")
const Trend = require("./trend.js")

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
    '<div class="slot-head"><p class="slot-kicker">' + esc(meta.persona) + (d.name ? '<span class="src">' + esc(d.name) + "</span>" : "") + "</p>" +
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
    '<a class="act" href="' + esc(href) + '">' + esc(act) + " →</a></div>"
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
    ? '<div class="dir-row"><div class="name">A new desk<span>Inkwell Pro</span></div><div class="state">—</div><div class="detail">Connect Gmail, Slack, Notion, Calendar or Basecamp</div><a class="act" href="inkwell-daily://desks">Connect →</a></div>'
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

function proPreviewHtml(p) {
  const desks = (p.desks || []).map(d =>
    '<div class="pro-desk"><p class="slot-kicker">' + esc(d.persona) + (d.product ? '<span class="src">' + esc(d.product) + "</span>" : "") +
    '</p><span class="pro-tag">With Pro</span><p>' + esc(d.line) + "</p></div>").join("")
  return '<div class="fold-head"><h2>The Pro desks</h2><span class="fold-note">Five standing features · ' + esc(p.status) + "</span></div>" +
    '<section class="pro-preview" aria-labelledby="pro-h">' +
    '<div class="pro-preview-copy"><p class="kicker">' + esc(p.kicker) + '</p><h2 id="pro-h">' + esc(p.headline) + "</h2>" +
    '<p class="deck">' + esc(p.deck) + "</p>" +
    // Opens the menu bar app's Pro window, from its paper window or a browser.
    '<div class="pro-cta"><a class="btn pro-btn" id="add-desks" href="inkwell-daily://desks" data-paywall="inkwell-daily-pro" aria-describedby="pro-note">' +
    esc(p.cta) + '</a><span class="pro-soon">' + esc(p.status) + "</span></div>" +
    '<p class="note" id="pro-note">' + esc(p.note) + "</p></div>" +
    '<div class="pro-preview-desks">' + desks + "</div></section>"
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
  let note = "Themes stay unlocked once earned. Auto-advance uses your newest earned theme; Auto follows your Mac; choose one with <code>inkwell-daily theme &lt;name&gt;</code>."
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
.btn.pro-btn { border-color: var(--gold); color: var(--gold); padding: 9px 14px; font-size: 12px; letter-spacing: .02em; text-transform: none; }
a.btn.pro-btn { display: inline-block; text-decoration: none; }
.btn.pro-btn:hover { background: var(--gold); color: var(--paper); }
span.btn.pro-btn { cursor: default; }
span.btn.pro-btn:hover { background: transparent; color: var(--gold); }
.pro-soon { font-family: var(--f-mono); font-size: 10.5px; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-faint); }
.pro-preview { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 18px 32px; margin-block: 4px 22px; padding: 18px 20px; background: var(--paper-deep); border: 1px solid var(--rule); border-left: 3px solid var(--gold); }
.pro-preview-copy { min-width: 0; }
.pro-preview-copy .kicker { color: var(--ink-soft); }
.pro-preview-copy h2 { font-size: 30px; margin-bottom: 6px; }
.pro-preview-copy .deck { font-size: 17px; margin: 0 0 12px; }
.pro-preview-copy .note { color: var(--ink-soft); margin: 8px 0 0; }
.pro-preview .pro-cta { justify-self: start; }
.pro-preview-desks { min-width: 0; }
.pro-desk { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; padding: 10px 0; border-bottom: 1px dotted var(--rule); }
.pro-desk:last-child { border-bottom: 0; }
.pro-desk .slot-kicker { margin: 0; color: var(--ink); }
.pro-desk .slot-kicker .src { color: var(--ink-soft); }
.pro-desk > p:last-child { grid-column: 1 / -1; font-size: 14px; margin: 0; }
.pro-tag { display: inline-block; font-family: var(--f-mono); font-size: 9.5px; letter-spacing: .1em; text-transform: uppercase; color: var(--ink); border: 1px solid var(--gold); padding: 1px 6px; white-space: nowrap; }
.pro-preview .pro-soon { color: var(--ink-soft); }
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
.int-mark { grid-area: mark; align-self: start; display: inline-grid; place-items: center; width: 34px; height: 34px; border: 1px solid var(--rule); font-family: var(--f-mono); font-size: 12px; font-weight: 700; letter-spacing: .04em; color: var(--ink-faint); }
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
[data-grain="on"] .sheet::after, [data-creases="on"] .sheet::after {
  content: ""; position: absolute; inset: 0; pointer-events: none; z-index: -1;
  background-image: var(--tex-creases), var(--tex-grain-a), var(--tex-grain-b);
  background-size: 100% 100%, 128px 128px, 128px 128px;
  background-repeat: no-repeat, repeat, repeat;
}
[data-tone="dark"][data-grain="on"] .sheet::after { background-size: 100% 100%, 128px 128px, 128px 128px; }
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
      '<span class="int-mark" aria-hidden="true">' + esc(monogram(i.name)) + "</span>" +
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

// The sections the readers filled, grouped by desk. Fixed slots, so a fold
// never changes its name or position because a different app answered.
function sectionsBlock(ed) {
  const list = ed.sections || []
  if (!list.length) return ""
  return list.slice(0, 7).map(s => {
    const apps = (s.apps || []).join(" · ")
    const items = (s.items || []).map(i => "<li><time>" + esc(i.time) + '</time><span class="s"></span><span><b>' +
      esc(i.title) + "</b>" + (i.detail ? " — " + esc(i.detail) : "") +
      (i.tag ? " <em>" + esc(i.tag) + "</em>" : "") + "</span></li>").join("")
    return '<div class="fold-head"><h2>' + esc(s.title) + '</h2><span class="fold-note">' + esc(apps) +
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
    sectionsBlock(ed) +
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
    (pic ? '<figure class="card-pic"><img src="' + pic + '" alt=""><blockquote><p>' + esc(p.quote) + "</p><cite>" + esc(p.author) + "</cite></blockquote></figure>" : "") +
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

// The card library: every popular integration, with what is on.
function renderIntegrations(lib, palette, name, font, backKey) {
  const t = tokens(palette)
  const list = (lib && lib.integrations) || []
  const on = list.filter(i => i.connected).length
  const state = (lib && lib.state) || ""
  const title = Model.mastheadTitle(name, false)

  const card = i => '<article class="int-card ' + (i.connected ? "on" : "off") + '" data-slug="' + esc(i.slug) + '">' +
    '<div class="int-top"><span class="int-mark" aria-hidden="true">' + esc(monogram(i.name)) + "</span>" +
    '<span class="int-pill ' + (i.connected ? "on" : "off") + '">' + (i.connected ? "Enabled" : "Not enabled") + "</span></div>" +
    "<h3>" + esc(i.name) + "</h3>" +
    (i.description ? '<p class="int-desc">' + esc(cut(describe(i), 105)) + "</p>" : "") +
    (i.connected
      ? '<a class="int-cta on" href="https://app.composio.dev" target="_blank" rel="noreferrer">Manage →</a>'
      : '<a class="int-cta" href="' + esc(i.connect || "https://app.composio.dev") + '" target="_blank" rel="noreferrer">Connect →</a>') +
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
    '<a href="https://app.composio.dev" rel="noreferrer">Manage in Composio →</a></nav>' +
    '<header><div class="plate">Integrations</div>' +
    '<div class="dateline"><span>' + (list.length || 25) + ' integrations</span><span><span id="lib-count">' + on + '</span> enabled</span></div></header>' +
    '<p class="motto">The apps Inkwell can read through Composio, grouped by what they are, and which ones are already on.</p>' +
    '<div class="lib-wrap" data-state="' + esc(state) + '">' + order.map(section).join("") + "</div>" +
    '<nav class="issues" aria-label="Integrations">' +
    '<a href="' + esc(backKey) + '.html">← Back to the paper</a>' +
    '<span class="allgroup"><a class="all" href="index.html">All editions</a></span>' +
    '<a href="https://app.composio.dev" rel="noreferrer">Manage in Composio →</a>' +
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
