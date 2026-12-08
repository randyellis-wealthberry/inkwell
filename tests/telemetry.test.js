const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const T = require("../lib/telemetry.js")

function dir() { return fs.mkdtempSync(path.join(os.tmpdir(), "inkwell-tel-")) }
const on = { telemetry: "anonymous" }
const off = { telemetry: "off" }

test("telemetry is off until it is turned on", () => {
  const d = dir()
  assert.equal(T.enabled(off), false)
  assert.equal(T.record(off, d, "build", { ok: "ok" }), false)
  assert.equal(T.record(on, d, "build", { ok: "ok" }), true)
})

test("only allowlisted fields and values leave the machine", () => {
  const d = dir()
  T.record(on, d, "build", {
    ok: "ok",
    duration: "3-5",
    os: "darwin",
    path: "/Users/randy/secret",
    repo: "private-repo",
    prompt: "do not send",
    channel: "dev"
  })
  T.record(on, d, "theme", { id: "not-a-theme", path: "/tmp/x" })
  const { json } = T.payload(on, d)
  const body = JSON.parse(json)
  const build = body.events.find(e => e.e === "build")
  assert.equal(build.p.ok, "ok")
  assert.equal(build.p.duration, "3-5")
  assert.equal(build.p.path, undefined)
  assert.equal(build.p.repo, undefined)
  assert.equal(build.p.prompt, undefined)
  assert.ok(!json.includes("secret") && !json.includes("private-repo") && !json.includes("do not send"))
  assert.equal(body.events.some(e => e.e === "theme"), false, "an unknown theme is dropped")
})

test("the payload stays under a kilobyte", () => {
  const d = dir()
  for (let i = 0; i < 120; i++) T.record(on, d, "integration", { slug: "gmail", connected: "yes" })
  const { json } = T.payload(on, d)
  assert.ok(Buffer.byteLength(json) <= T.MAX_BYTES, "1 KB cap")
})

test("events older than a week are dropped", () => {
  const d = dir()
  T.record(on, d, "build", { ok: "ok" })
  const file = path.join(d, "telemetry.jsonl")
  const old = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  fs.appendFileSync(file, JSON.stringify({ e: "build", p: { ok: "fail" }, d: old }) + "\n")
  const body = JSON.parse(T.payload(on, d).json)
  assert.equal(body.events.length, 1)
  assert.equal(body.events[0].p.ok, "ok")
})

test("a send failure keeps the queue; success clears what was sent", async () => {
  const d = dir()
  T.record(on, d, "build", { ok: "ok" })
  const saved = globalThis.fetch
  try {
    globalThis.fetch = async () => ({ ok: false, status: 500 })
    const bad = await T.flush(on, d, true, true)
    assert.equal(bad.sent, 0)
    assert.equal(T.payload(on, d).rows.length, 1)
    globalThis.fetch = async () => ({ ok: true, status: 204 })
    const good = await T.flush(on, d, true, true)
    assert.equal(good.sent, 1)
    assert.equal(T.payload(on, d).rows.length, 0)
  } finally {
    globalThis.fetch = saved
  }
})

test("nothing is sent when telemetry is off or the network is off", async () => {
  const d = dir()
  T.record(on, d, "build", { ok: "ok" })
  assert.equal((await T.flush(off, d, true, true)).sent, 0)
  assert.equal((await T.flush(on, d, false, true)).sent, 0)
})
