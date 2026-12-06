import test from "node:test"
import assert from "node:assert"

import { createServer } from "../index.js"
import { createDemoClient, route, demoUsers, withDemoLicenses, answer } from "../lib/demo.js"
import { userId } from "../lib/licenses.js"
import * as Desks from "../lib/desks.js"
import * as J from "../lib/json.js"

const DEMO = "Zr2bW9qk1mXvP4tL7cN0aH3sJ6dF8gYe5uRiOo2pQwE"
const REAL = "Kp8sL2vX9mQ4tB7nC1wZ6hJ3dF0gR5yE8uAiOo4pTqM"

// A real Composio client that must never hear about the demo user.
function guarded(seen) {
  const no = (id) => { if (id === userId(DEMO)) throw new Error("demo user reached the real client") }
  return {
    connected: async (id) => { no(id); seen.push("connected"); return new Set(["gmail"]) },
    connectLink: async (id) => { no(id); return "https://connect.example/abc" },
    execute: async (id) => { no(id); seen.push("execute"); return { successful: true, data: { messages: [] } } },
    integrations: async (id) => { no(id); return [] },
    sections: async (id) => { no(id); return [] },
    forget: (id) => { no(id) }
  }
}

const ENV = {
  INKWELL_LICENSES: REAL,
  INKWELL_DEMO_LICENSES: DEMO,
  INKWELL_SIGNING_SECRET: "s".repeat(43),
  INKWELL_AUDIT: "0"
}

async function up(env, composio) {
  const server = createServer({ env, composio, audit: { write() {} } })
  await new Promise(r => server.listen(0, "127.0.0.1", r))
  const base = "http://127.0.0.1:" + server.address().port
  const get = async (key, path) => {
    const res = await fetch(base + path, { headers: { authorization: "Bearer " + key } })
    return { status: res.status, body: await res.json() }
  }
  return { get, close: () => new Promise(r => server.close(r)) }
}

test("every demo desk prints from the real shaping", () => {
  const ctx = { to: "2026-12-05", from: "", tz: "America/Denver" }
  for (const spec of Desks.all()) {
    const out = spec.shape(J.unwrap(answer(spec.tool, spec.args(ctx))), ctx)
    assert.equal(out.state, "open", spec.id)
    assert.ok(out.sections[0].items.length >= 3, spec.id + " has items")
    assert.ok(out.sections[0].items.every(i => i.title), spec.id + " items have titles")
  }
})

test("demo times fall on the edition's dates", () => {
  const ctx = { to: "2026-12-05", from: "", tz: "UTC" }
  const mail = J.unwrap(answer("GMAIL_FETCH_EMAILS", Desks.get("gmail").args(ctx)))
  assert.ok(mail.messages.every(m => m.messageTimestamp.startsWith("2026-12-04")))
  const cal = J.unwrap(answer("GOOGLECALENDAR_EVENTS_LIST", Desks.get("calendar").args(ctx)))
  assert.ok(cal.items.every(e => (e.start.dateTime || e.start.date).startsWith("2026-12-05")))
  const slack = J.unwrap(answer("SLACK_SEARCH_MESSAGES", Desks.get("slack").args(ctx)))
  assert.ok(slack.messages.every(m => /^\d{10}\./.test(m.ts)))
  assert.ok(slack.messages.every(m => new Date(Number(m.ts) * 1000).toISOString().startsWith("2026-12-04")))
})

test("the late Basecamp to-do is flagged, and is wanted", () => {
  const ctx = { to: new Date().toISOString().slice(0, 10), from: "", tz: "UTC" }
  const spec = Desks.get("basecamp")
  const out = spec.shape(J.unwrap(answer(spec.tool, spec.args(ctx))), ctx)
  assert.match(out.sections[0].headline, /past due/)
  assert.ok(out.classifieds.some(c => c.kind === "WANTED"))
})

test("the demo client answers only desk tools", async () => {
  const demo = createDemoClient()
  const res = await demo.execute("u", "GMAIL_SEND_EMAIL", {})
  assert.equal(res.successful, false)
})

test("demo keys join the license list; without any, env is untouched", () => {
  assert.equal(withDemoLicenses(ENV).INKWELL_LICENSES, REAL + "," + DEMO)
  const plain = { INKWELL_LICENSES: REAL }
  assert.equal(withDemoLicenses(plain), plain)
  assert.deepEqual([...demoUsers(ENV)], [userId(DEMO)])
})

test("route sends demo users to the demo and everyone else to the real client", async () => {
  const seen = []
  const r = route(guarded(seen), createDemoClient(), demoUsers(ENV))
  assert.equal((await r.connected(userId(DEMO))).size, 5)
  assert.equal((await r.connected(userId(REAL))).size, 1)
  assert.deepEqual(seen, ["connected"])
})

test("over HTTP: a demo key opens all five desks; a real key is unchanged", async () => {
  const seen = []
  const s = await up(ENV, guarded(seen))
  try {
    const lic = await s.get(DEMO, "/license")
    assert.equal(lic.status, 200)
    assert.equal(lic.body.plan, "comp")
    for (const id of ["gmail", "slack", "notion", "calendar", "basecamp"]) {
      const d = await s.get(DEMO, "/desk/" + id + "?date=2026-12-05&tz=UTC")
      assert.equal(d.status, 200, id)
      assert.equal(d.body.state, "open", id)
      assert.ok(d.body.sections[0].items.length > 0, id)
    }
    const st = await s.get(DEMO, "/status?toolkit=slack")
    assert.equal(st.body.connected, true)

    const real = await s.get(REAL, "/desk/slack?date=2026-12-05&tz=UTC")
    assert.equal(real.body.state, "closed")
    assert.ok(seen.includes("connected"))
  } finally {
    await s.close()
  }
})
