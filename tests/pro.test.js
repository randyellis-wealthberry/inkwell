"use strict"

const test = require("node:test")
const assert = require("node:assert")
const http = require("node:http")

const Pro = require("../lib/pro")
const { sources } = Pro
const { secure } = require("../lib/pro/client")

// A stand-in for the desks service. Real desks are shaped server-side, so the
// plugin's whole job is: send the right request, and turn every answer into a
// state the paper understands.
function stub(handler) {
  return new Promise(resolve => {
    const seen = []
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, "http://stub")
      seen.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), auth: req.headers.authorization })
      handler(req, res, url)
    })
    server.listen(0, "127.0.0.1", () => {
      const base = "http://127.0.0.1:" + server.address().port
      resolve({ base, seen, close: () => new Promise(r => server.close(r)) })
    })
  })
}

const ctx = (over) => Object.assign({ key: "2026-11-07", from: "2026-11-01", to: "2026-11-07", net: true, config: {}, dataDir: "/nonexistent/inkwell" }, over || {})

test("a desk returns what the service shaped", async () => {
  const s = await stub((req, res) => {
    res.setHeader("content-type", "application/json")
    res.end(JSON.stringify({ state: "open", sections: [{ kicker: "Mail", headline: "4 still unread", items: [] }], meter: [{ label: "Unread", value: "4" }] }))
  })
  process.env.INKWELL_PRO_API = s.base
  process.env.INKWELL_PRO_LICENSE = "test-key"
  try {
    const out = await sources[0].collect(ctx())
    assert.equal(out.state, "open")
    assert.equal(out.served, true, "an answer from the service is marked served")
    assert.equal(out.sections[0].headline, "4 still unread")
    assert.equal(s.seen[0].path, "/desk/gmail")
    assert.equal(s.seen[0].auth, "Bearer test-key")
    assert.equal(s.seen[0].query.date, "2026-11-07")
    assert.equal(s.seen[0].query.to, "2026-11-07")
    assert.ok(s.seen[0].query.tz, "the reader's zone is sent so times print locally")
  } finally { await s.close() }
})

test("a rejected license closes the desk instead of failing the paper", async () => {
  const s = await stub((req, res) => { res.statusCode = 401; res.end('{"ok":false,"error":"license"}') })
  process.env.INKWELL_PRO_API = s.base
  process.env.INKWELL_PRO_LICENSE = "wrong"
  try {
    const out = await sources[0].collect(ctx())
    assert.equal(out.state, "closed")
    assert.equal(out.license, "refused")
    assert.match(out.note, /not accepted/i)
  } finally { await s.close() }
})

test("an ended subscription says so, and is told apart from a bad key", async () => {
  const s = await stub((req, res) => { res.statusCode = 401; res.end('{"ok":false,"error":"expired"}') })
  process.env.INKWELL_PRO_API = s.base
  process.env.INKWELL_PRO_LICENSE = "lapsed"
  try {
    const out = await sources[0].collect(ctx())
    assert.equal(out.state, "closed")
    assert.equal(out.license, "expired")
    assert.match(out.note, /subscription has ended/i)
  } finally { await s.close() }
})

test("every request says which Inkwell is asking, and an older lifetime key says upgrade", async () => {
  const { VERSION } = require("../lib/version")
  let version = ""
  const s = await stub((req, res) => {
    version = req.headers["x-inkwell-version"]
    res.statusCode = 403
    res.end('{"ok":false,"error":"upgrade","licensed":1,"needed":2}')
  })
  process.env.INKWELL_PRO_API = s.base
  process.env.INKWELL_PRO_LICENSE = "life-1"
  try {
    const out = await sources[0].collect(ctx())
    assert.equal(version, VERSION)
    assert.equal(VERSION, require("../package.json").version)
    assert.equal(out.state, "closed")
    assert.equal(out.license, "upgrade")
    assert.equal(out.note, "Your Pro license covers Inkwell 1, and this is Inkwell 2. Upgrade to keep your integrations.")
  } finally { await s.close() }
})

test("a garbled refusal is still a refused license", async () => {
  const s = await stub((req, res) => { res.statusCode = 401; res.end("not json") })
  process.env.INKWELL_PRO_API = s.base
  process.env.INKWELL_PRO_LICENSE = "wrong"
  try {
    const out = await sources[0].collect(ctx())
    assert.equal(out.license, "refused")
  } finally { await s.close() }
})

test("when the license can't be checked (503), the desk is offline and the license isn't blamed", async () => {
  const s = await stub((req, res) => { res.statusCode = 503; res.end('{"ok":false}') })
  process.env.INKWELL_PRO_API = s.base
  process.env.INKWELL_PRO_LICENSE = "good"
  try {
    const out = await sources[0].collect(ctx())
    assert.equal(out.state, "offline")
    assert.equal(out.license, undefined)
    assert.match(out.note, /couldn't be checked/i)
  } finally { await s.close() }
})

test("the desks run only when a license and a service are set", () => {
  delete process.env.INKWELL_PRO_API
  delete process.env.INKWELL_PRO_LICENSE
  assert.deepEqual(Pro.desks({}, "/nonexistent/inkwell"), [])
  assert.deepEqual(Pro.desks({ sources: { gmail: { proxyUrl: "https://desks.example" } } }, "/nonexistent/inkwell"), [], "no key")
  assert.deepEqual(Pro.desks({ sources: { gmail: { license: "k" } } }, "/nonexistent/inkwell"), [], "no service")
  assert.deepEqual(Pro.desks({ sources: { gmail: { proxyUrl: "http://desks.example", license: "k" } } }, "/nonexistent/inkwell"), [], "never over plain http")
  const on = Pro.desks({ sources: { gmail: { proxyUrl: "https://desks.example", license: "k" } } }, "/nonexistent/inkwell")
  assert.equal(on.length, 5)
  assert.ok(on.every(s => s.plugin === "inkwell-pro"))
})

test("a third-party plugin's url never becomes the Pro service", () => {
  delete process.env.INKWELL_PRO_API
  delete process.env.INKWELL_PRO_LICENSE
  const cfg = { sources: { standup: { url: "https://standup.example", license: "theirs" }, gmail: { proxyUrl: "https://desks.example", license: "k" } } }
  const s = Pro.settings("/nonexistent/inkwell", cfg)
  assert.equal(s.url, "https://desks.example")
  assert.equal(s.license, "k")
  assert.equal(Pro.settings("/nonexistent/inkwell", { sources: { standup: { url: "https://standup.example", license: "k" } } }).licensed, false)
})

test("activate writes pro.json at 0600 and keeps what else is there", () => {
  const fs = require("node:fs")
  const path = require("node:path")
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "inkwell-pro-"))
  try {
    fs.writeFileSync(path.join(dir, "pro.json"), JSON.stringify({ license: "old", other: 1 }))
    Pro.write({ license: " new-key ", url: "https://desks.example/" }, dir)
    const saved = JSON.parse(fs.readFileSync(path.join(dir, "pro.json"), "utf8"))
    assert.deepEqual(saved, { license: "new-key", other: 1, url: "https://desks.example" })
    if (process.platform !== "win32") assert.equal(fs.statSync(path.join(dir, "pro.json")).mode & 0o777, 0o600)
    assert.deepEqual(Pro.settings(dir, {}), { license: "new-key", url: "https://desks.example", licensed: true })
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test("offline editions make no request at all", async () => {
  const s = await stub((req, res) => res.end("{}"))
  process.env.INKWELL_PRO_API = s.base
  process.env.INKWELL_PRO_LICENSE = "test-key"
  try {
    const out = await sources[0].collect(ctx({ net: false }))
    assert.equal(out.state, "offline")
    assert.equal(s.seen.length, 0)
  } finally { await s.close() }
})

test("an unactivated install says how to activate", async () => {
  delete process.env.INKWELL_PRO_API
  delete process.env.INKWELL_PRO_LICENSE
  const out = await sources[0].collect(ctx())
  assert.equal(out.state, "closed")
  assert.match(out.note, /activate/i)
})

test("a dead service is offline, not an error", async () => {
  process.env.INKWELL_PRO_API = "http://127.0.0.1:1"
  process.env.INKWELL_PRO_LICENSE = "test-key"
  const out = await sources[0].collect(ctx())
  assert.equal(out.state, "offline")
})

test("plain http is refused except to this machine", () => {
  assert.equal(secure("https://desks.example.com"), true)
  assert.equal(secure("https://desks.example.com:8443/x"), true)
  assert.equal(secure("http://127.0.0.1:8787"), true)
  assert.equal(secure("http://localhost:8787"), true)
  assert.equal(secure("http://[::1]:8787"), true)
  assert.equal(secure("http://desks.example.com"), false)
  assert.equal(secure("ftp://desks.example.com"), false)
  assert.equal(secure("not a url"), false)
})

test("a remote http service is refused before the license is sent", async () => {
  process.env.INKWELL_PRO_API = "http://desks.example.com"
  process.env.INKWELL_PRO_LICENSE = "test-key"
  const out = await sources[0].collect(ctx())
  assert.equal(out.state, "closed")
  assert.match(out.note, /https/)
})

test("a huge answer is refused instead of read into memory", async () => {
  const s = await stub((req, res) => {
    res.setHeader("content-type", "application/json")
    res.end('"' + "a".repeat(600 * 1024) + '"')
  })
  process.env.INKWELL_PRO_API = s.base
  process.env.INKWELL_PRO_LICENSE = "test-key"
  try {
    const out = await sources[0].collect(ctx())
    assert.equal(out.state, "error")
    assert.match(out.note, /larger than/i)
  } finally { await s.close() }
})

test("the menu bar app's proxyUrl is accepted as the service url", async () => {
  const s = await stub((req, res) => {
    res.setHeader("content-type", "application/json")
    res.end(JSON.stringify({ state: "open", sections: [] }))
  })
  delete process.env.INKWELL_PRO_API
  delete process.env.INKWELL_PRO_LICENSE
  try {
    const out = await sources[0].collect(ctx({ cfg: { sources: { gmail: { proxyUrl: s.base, license: "cab-key" } } } }))
    assert.equal(out.state, "open")
    assert.equal(s.seen[0].auth, "Bearer cab-key")
  } finally { await s.close() }
})

test("all five desks are declared with the paper's own desk names", () => {
  const byId = Object.fromEntries(sources.map(s => [s.id, s.desk]))
  assert.deepEqual(byId, { gmail: "mail", slack: "city", notion: "notebook", calendar: "daybook", basecamp: "project" })
})
