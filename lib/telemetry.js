// Anonymous, opt-in performance data. Off unless the reader turns it on in
// Settings > Privacy (or `inkwell-daily telemetry on --accept`). No identifier,
// no content: every field is an allowlisted enum or a short fixed value, and a
// payload is capped at 1 KB and sent at most once a day.

"use strict"

const fs = require("node:fs")
const path = require("node:path")
const { VERSION } = require("./version")

// The one constant to point at the telemetry worker. A config key
// (`telemetryUrl`) or INKWELL_TELEMETRY_URL overrides it without a rebuild.
const DEFAULT_URL = "https://telemetry.inkwell.app/v1/events"
const DISCLOSURE_VERSION = "1.0"
const MAX_BYTES = 1024
const KEEP_DAYS = 7
const MAX_EVENTS = 120

const PAGES = ["general", "appearance", "headlines", "pro", "privacy"]
const THEMES = ["auto", "firstlight", "sunday", "nocturne", "sepia", "gilt", "century"]
const PRO_STATES = ["free", "active", "expired", "refused", "upgrade", "unverified", "checking"]
const SLUGS = ["gmail", "slack", "notion", "calendar", "googlecalendar", "basecamp", "github", "linear", "googledrive"]
const STEPS = ["1", "2", "3", "4"]
const ACTIONS = ["seen", "next", "skip", "pro", "done"]

const FIELDS = {
  build: { ok: ["ok", "fail"], os: true, arch: true, version: true, channel: true, duration: ["0-2", "3-5", "6-15", "16-60", "60+"] },
  morning: { ok: ["ok", "fail"], os: true, version: true },
  settings: { page: PAGES },
  theme: { id: THEMES },
  pro: { state: PRO_STATES },
  integration: { slug: SLUGS, connected: ["yes", "no"] },
  onboarding: { step: STEPS, action: ACTIONS }
}

function queueFile(dir) { return path.join(dir, "telemetry.jsonl") }
function stateFile(dir) { return path.join(dir, "telemetry-state.json") }

function today() { return new Date().toISOString().slice(0, 10) }

function channel() {
  const file = String(process.argv[1] || "")
  if (/Cellar|homebrew/i.test(file)) return "brew"
  if (/\/Applications\/.*\.app\//.test(file)) return "app"
  if (/inkwell-daily\/(bin|scripts)\//.test(file)) return "dev"
  return "other"
}

function base() {
  return { os: process.platform, arch: process.arch, version: VERSION, channel: channel() }
}

function readState(dir) {
  try { return JSON.parse(fs.readFileSync(stateFile(dir), "utf8")) || {} } catch (e) { return {} }
}

function writeState(dir, state) {
  try {
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(stateFile(dir), JSON.stringify(state, null, 2) + "\n", { mode: 0o600 })
  } catch (e) {}
}

function enabled(cfg) {
  return !!cfg && cfg.telemetry === "anonymous"
}

function endpoint(cfg) {
  const url = (cfg && cfg.telemetryUrl) || process.env.INKWELL_TELEMETRY_URL || DEFAULT_URL
  return /^https:\/\//.test(url) ? url : ""
}

// Keep only the fields an event is allowed to carry, and only enum values.
function sanitize(event, props) {
  const spec = FIELDS[event]
  if (!spec) return null
  const out = {}
  for (const [key, allowed] of Object.entries(spec)) {
    const value = props && props[key]
    if (allowed === true) {
      if (typeof value === "string" && value.length > 0 && value.length <= 32) out[key] = value
    } else if (Array.isArray(allowed) && allowed.includes(value)) {
      out[key] = value
    }
  }
  return Object.keys(out).length ? out : null
}

function readQueue(dir) {
  let text = ""
  try { text = fs.readFileSync(queueFile(dir), "utf8") } catch (e) { return [] }
  const out = []
  for (const line of text.split("\n")) {
    if (!line.trim()) continue
    try {
      const row = JSON.parse(line)
      if (row && typeof row.e === "string" && row.p && typeof row.p === "object" && typeof row.d === "string") out.push(row)
    } catch (e) {}
  }
  return out
}

function writeQueue(dir, rows) {
  try {
    fs.mkdirSync(dir, { recursive: true })
    if (!rows.length) { fs.rmSync(queueFile(dir), { force: true }); return }
    fs.writeFileSync(queueFile(dir), rows.map(r => JSON.stringify(r)).join("\n") + "\n", { mode: 0o600 })
  } catch (e) {}
}

function fresh(rows) {
  const oldest = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  return rows.filter(r => r.d >= oldest)
}

// Add one event to the local queue. Returns false when telemetry is off or the
// event or its fields are not on the allowlist.
function record(cfg, dir, event, props) {
  if (!enabled(cfg)) return false
  const payload = sanitize(event, Object.assign({}, base(), props || {}))
  if (!payload) return false
  const rows = fresh(readQueue(dir))
  rows.push({ e: event, p: payload, d: today() })
  writeQueue(dir, rows.slice(-MAX_EVENTS))
  return true
}

// The exact JSON that would be sent, trimmed to 1 KB from the oldest end.
function payload(cfg, dir) {
  const rows = fresh(readQueue(dir))
  const events = rows.map(r => ({ e: r.e, p: r.p }))
  let body = { v: 1, events }
  while (JSON.stringify(body).length > MAX_BYTES && body.events.length > 1) body.events.shift()
  if (!body.events.length) return { json: "", rows: [] }
  return { json: JSON.stringify(body), rows }
}

// Send at most once a day. `force` is for `telemetry send`. Failures keep the
// queue and never throw: telemetry must not break a build.
async function flush(cfg, dir, net, force) {
  if (!enabled(cfg) || net === false) return { sent: 0, reason: "off" }
  const url = endpoint(cfg)
  if (!url) return { sent: 0, reason: "no endpoint" }
  const state = readState(dir)
  if (!force && state.lastSent === today()) return { sent: 0, reason: "already sent today" }
  const { json, rows } = payload(cfg, dir)
  if (!json) return { sent: 0, reason: "empty" }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-inkwell-version": VERSION },
      body: json,
      signal: AbortSignal.timeout(10000)
    })
    if (!res.ok) return { sent: 0, reason: "http " + res.status }
    const sentKeys = new Set(rows.map(r => r.d + "|" + r.e + "|" + JSON.stringify(r.p)))
    writeQueue(dir, readQueue(dir).filter(r => !sentKeys.has(r.d + "|" + r.e + "|" + JSON.stringify(r.p))))
    writeState(dir, Object.assign({}, state, { lastSent: today(), disclosure: state.disclosure || DISCLOSURE_VERSION }))
    return { sent: rows.length, reason: "ok" }
  } catch (e) {
    return { sent: 0, reason: "offline" }
  }
}

function clear(dir) {
  writeQueue(dir, [])
}

function consent(dir, version) {
  const state = readState(dir)
  state.disclosure = version || DISCLOSURE_VERSION
  state.consentedAt = new Date().toISOString()
  writeState(dir, state)
}

function status(cfg, dir) {
  const state = readState(dir)
  return {
    enabled: enabled(cfg),
    endpoint: endpoint(cfg),
    disclosure: state.disclosure || "",
    consentedAt: state.consentedAt || "",
    lastSent: state.lastSent || "",
    queued: fresh(readQueue(dir)).length
  }
}

module.exports = {
  DEFAULT_URL, DISCLOSURE_VERSION, MAX_BYTES, enabled, endpoint, record, payload,
  flush, clear, consent, status, sanitize, channel, FIELDS
}
