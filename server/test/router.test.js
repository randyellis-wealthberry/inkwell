import test from "node:test"
import assert from "node:assert"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { createHmac } from "node:crypto"

import { createServer, classify, toolkitSlug, clientIp } from "../index.js"
import { create as createClaims } from "../lib/claims.js"
import { create as createLicenses, fromEnv } from "../lib/licenses.js"
import { createLimiter, createAuthGuard } from "../lib/ratelimit.js"

const LICENSES = fromEnv({ INKWELL_LICENSES: "key-one,key-two" })

function fake(over) {
  return Object.assign({
    connected: async () => new Set(["gmail"]),
    connectLink: async () => "https://connect.example/abc",
    execute: async () => ({ successful: true, data: { messages: [] } }),
    integrations: async () => ([
      { slug: "gmail", name: "Gmail", category: "email", description: "Mail.", connected: true },
      { slug: "slack", name: "Slack", category: "chat", description: "Chat.", connected: false }
    ]),
    sections: async () => ([
      { id: "code", title: "The Code Report", apps: ["GitHub"], headline: "2 things waiting", items: [{ time: "9:12 AM", app: "GitHub", title: "org/repo", detail: "Fix the ledger", tag: "Review" }], meter: [] }
    ]),
    forget: () => {}
  }, over || {})
}

async function up(composio, opts) {
  opts = opts || {}
  const entries = []
  const server = createServer({
    composio,
    licenses: opts.licenses || LICENSES,
    limiter: opts.limiter,
    authGuard: opts.authGuard,
    audit: opts.audit || { write: (e) => entries.push(e) },
    signing: opts.signing || "test-signing-secret",
    env: opts.env || {},
    webhookSecret: opts.webhookSecret,
    upgradeDiscount: opts.upgradeDiscount,
    plans: opts.plans,
    claims: opts.claims
  })
  await new Promise(r => server.listen(0, "127.0.0.1", r))
  const base = "http://127.0.0.1:" + server.address().port
  return { base, entries, close: () => new Promise(r => server.close(r)) }
}

const get = (base, path, license) => fetch(base + path, {
  headers: license ? { authorization: "Bearer " + license } : {}
})

const post = (base, path, license, body) => fetch(base + path, {
  method: "POST",
  headers: Object.assign({ "content-type": "application/json" }, license ? { authorization: "Bearer " + license } : {}),
  body: JSON.stringify(body || {})
})

test("health needs no license; everything else does", async () => {
  const s = await up(fake())
  try {
    assert.equal((await get(s.base, "/health")).status, 200)
    assert.equal((await get(s.base, "/status")).status, 401)
    assert.equal((await get(s.base, "/desk/gmail")).status, 401)
    assert.equal((await post(s.base, "/connect", "", { toolkit: "gmail" })).status, 401)
    assert.equal((await get(s.base, "/status", "not-on-the-list")).status, 401)
  } finally { await s.close() }
})

// These two mirror menubar/Tests/InkwellCoreTests/InkwellCoreTests.swift, so a
// change here that breaks the Pro sheet fails in both places.
test("/status says ACTIVE when the toolkit is connected", async () => {
  const s = await up(fake())
  try {
    const body = await (await get(s.base, "/status", "key-one")).json()
    assert.deepEqual(body, { ok: true, connected: true, status: "ACTIVE" })
  } finally { await s.close() }
})

test("/status says missing when it is not", async () => {
  const s = await up(fake({ connected: async () => new Set() }))
  try {
    const body = await (await get(s.base, "/status", "key-one")).json()
    assert.deepEqual(body, { ok: true, connected: false, status: "missing" })
  } finally { await s.close() }
})

test("/status reports a broken proxy in the sheet, not as a 500", async () => {
  const s = await up(fake({ connected: async () => { throw new Error("No Composio API key provided") } }))
  try {
    const res = await get(s.base, "/status", "key-one")
    const body = await res.json()
    assert.equal(res.status, 200)
    assert.equal(body.status, "error")
    assert.match(body.error, /api key/i)
    assert.equal(body.connected, false)
  } finally { await s.close() }
})

test("/connect returns a Connect Link", async () => {
  const s = await up(fake())
  try {
    const res = await post(s.base, "/connect", "key-one", { toolkit: "gmail" })
    const body = await res.json()
    assert.equal(res.status, 200)
    assert.equal(body.ok, true)
    assert.equal(body.url, "https://connect.example/abc")
  } finally { await s.close() }
})

test("/connect refuses an unknown toolkit, a bad token, and a POST to the token route", async () => {
  let calls = 0
  const s = await up(fake({ connectLink: async () => { calls++; return "" } }))
  try {
    assert.equal((await post(s.base, "/connect", "key-one", { toolkit: "myspace" })).status, 400)
    assert.equal((await get(s.base, "/connect", "key-one")).status, 400, "no token")
    await fetch(s.base + "/connect?t=nope", { redirect: "manual" }).then(r => assert.equal(r.status, 400))
    assert.equal(calls, 0)
  } finally { await s.close() }
})

test("a connected desk comes back shaped, with no provider detail", async () => {
  const s = await up(fake())
  try {
    const res = await get(s.base, "/desk/gmail?to=2026-11-07&tz=UTC", "key-one")
    const body = await res.json()
    assert.equal(body.state, "empty")
    assert.equal(body.sections[0].kicker, "Mail")
    assert.equal(res.headers.get("cache-control"), "no-store")
    assert.ok(!JSON.stringify(body).includes("composio"), "no provider names reach the client")
  } finally { await s.close() }
})

test("an unconnected desk offers the Connect Link instead of calling the tool", async () => {
  let called = 0
  const s = await up(fake({ execute: async () => { called++; return {} } }))
  try {
    const body = await (await get(s.base, "/desk/slack", "key-one")).json()
    assert.equal(body.state, "closed")
    assert.equal(body.action.label, "Connect Slack")
    assert.match(body.action.href, /^https:\/\//)
    assert.equal(called, 0, "an unconnected toolkit is never executed")
  } finally { await s.close() }
})

test("a provider 401 is an expired desk with a Reconnect action", async () => {
  const s = await up(fake({ execute: async () => { throw new Error("401 invalid_grant") } }))
  try {
    const body = await (await get(s.base, "/desk/gmail", "key-one")).json()
    assert.equal(body.state, "expired")
    assert.equal(body.action.label, "Reconnect Gmail")
  } finally { await s.close() }
})

test("a misconfigured project key is an error, not an unconnected desk", async () => {
  const s = await up(fake({ connected: async () => { throw new Error("No Composio API key provided") } }))
  try {
    const body = await (await get(s.base, "/desk/gmail", "key-one")).json()
    assert.equal(body.state, "error")
    assert.match(body.note, /api key/i)
    assert.equal(body.action, undefined)
  } finally { await s.close() }
})

test("an unknown desk is a 404, not a 500", async () => {
  const s = await up(fake())
  try {
    assert.equal((await get(s.base, "/desk/twitter", "key-one")).status, 404)
    assert.equal((await get(s.base, "/nope", "key-one")).status, 404)
  } finally { await s.close() }
})

test("desk names and toolkit slugs mean the same app", () => {
  assert.equal(toolkitSlug("mail"), "gmail")
  assert.equal(toolkitSlug("calendar"), "googlecalendar")
  assert.equal(toolkitSlug("daybook"), "googlecalendar")
  assert.equal(toolkitSlug("project"), "basecamp")
  assert.equal(toolkitSlug("myspace"), "")
  assert.equal(toolkitSlug(undefined), "gmail", "the sheet only ever connects Gmail today")
})

test("/integrations lists the library with connection state", async () => {
  const s = await up(fake())
  try {
    const body = await (await get(s.base, "/integrations", "key-one")).json()
    assert.equal(body.ok, true)
    assert.equal(body.total, 2)
    assert.equal(body.connected, 1)
    assert.equal(body.integrations[0].slug, "gmail")
    assert.equal(body.integrations[1].connected, false)
    assert.match(body.state, /\/integrations\?t=/, "a token so the page can refresh itself")
  } finally { await s.close() }
})

test("the library can refresh itself with its signed token", async () => {
  const s = await up(fake())
  try {
    const body = await (await get(s.base, "/integrations", "key-one")).json()
    const res = await fetch(body.state)
    assert.equal(res.status, 200)
    assert.equal(res.headers.get("access-control-allow-origin"), "*")
    const j = await res.json()
    assert.equal(j.ok, true)
    assert.equal(j.connected, 1)
    assert.equal(j.integrations.find(i => i.slug === "slack").connected, false)
  } finally { await s.close() }
})

test("a bad library token is refused", async () => {
  const s = await up(fake())
  try {
    const res = await fetch(s.base + "/integrations?t=nope")
    assert.equal(res.status, 403)
  } finally { await s.close() }
})

test("a card's Connect link redirects to Composio", async () => {
  const s = await up(fake())
  try {
    const body = await (await get(s.base, "/integrations", "key-one")).json()
    const slack = body.integrations.find(i => i.slug === "slack")
    assert.ok(slack.connect && slack.connect.startsWith(s.base + "/connect?t="), "signed link back to the service")
    assert.equal(body.integrations.find(i => i.slug === "gmail").connect, "", "connected cards need no link")

    const res = await fetch(slack.connect, { redirect: "manual" })
    assert.equal(res.status, 302)
    assert.equal(res.headers.get("location"), "https://connect.example/abc")
  } finally { await s.close() }
})

test("a bad or expired connect token is refused", async () => {
  const s = await up(fake())
  try {
    const res = await fetch(s.base + "/connect?t=nope", { redirect: "manual" })
    assert.equal(res.status, 400)
  } finally { await s.close() }
})

test("/sections returns the folds the readers filled", async () => {
  const s = await up(fake())
  try {
    const body = await (await get(s.base, "/sections?date=2026-11-07&tz=UTC", "key-one")).json()
    assert.equal(body.ok, true)
    assert.equal(body.sections[0].title, "The Code Report")
    assert.equal(body.sections[0].items[0].tag, "Review")
  } finally { await s.close() }
})

test("/integrations fails softly so the paper still builds", async () => {
  const s = await up(fake({ integrations: async () => { throw new Error("catalogue down") } }))
  try {
    const res = await get(s.base, "/integrations", "key-one")
    const body = await res.json()
    assert.equal(res.status, 200)
    assert.equal(body.ok, false)
    assert.match(body.error, /catalogue/)
  } finally { await s.close() }
})

test("a license is rate limited, with a retry-after header", async () => {
  const limiter = createLimiter({ limit: 2, windowMs: 60000, maxInFlight: 10, now: () => 0 })
  const s = await up(fake(), { limiter })
  try {
    assert.equal((await get(s.base, "/status", "key-one")).status, 200)
    assert.equal((await get(s.base, "/status", "key-one")).status, 200)

    const res = await get(s.base, "/status", "key-one")
    assert.equal(res.status, 429)
    assert.equal((await res.json()).error, "rate limited")
    assert.ok(Number(res.headers.get("retry-after")) >= 1)

    assert.equal((await get(s.base, "/status", "key-two")).status, 200, "another license is unaffected")
  } finally { await s.close() }
})

test("a revoked license is refused and its session dropped at once", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "inkwell-rev-"))
  const file = path.join(dir, "licenses.json")
  const write = (body, secs) => {
    fs.writeFileSync(file, JSON.stringify(body))
    const when = new Date(secs * 1000)
    fs.utimesSync(file, when, when)
  }

  write(["key-one"], 100)
  const licenses = createLicenses({ env: { INKWELL_LICENSE_FILE: file } })
  const forgotten = []
  const s = await up(fake({ forget: (u) => forgotten.push(u) }), { licenses })

  try {
    assert.equal((await get(s.base, "/desk/gmail", "key-one")).status, 200)

    write([], 200) // revoke, no restart
    assert.equal((await get(s.base, "/desk/gmail", "key-one")).status, 401)
    assert.equal(forgotten.length, 1, "the cached Composio session is dropped immediately")
    assert.match(forgotten[0], /^ink_[0-9a-f]{24}$/)
  } finally {
    await s.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test("a guessed license is refused, and repeated guesses are blocked", async () => {
  const authGuard = createAuthGuard({ limit: 2, windowMs: 600000, now: () => 0 })
  const s = await up(fake(), { authGuard })
  try {
    assert.equal((await get(s.base, "/status", "bad-1")).status, 401)
    assert.equal((await get(s.base, "/status", "bad-2")).status, 401)

    const blocked = await get(s.base, "/status", "bad-3")
    assert.equal(blocked.status, 429)
    assert.ok(Number(blocked.headers.get("retry-after")) >= 1)

    assert.equal((await get(s.base, "/status", "key-one")).status, 429,
      "even a real key waits out the block")
  } finally { await s.close() }
})

// Lemon Squeezy keys go through lib/entitlements.js; these stand in for it,
// so the router's side of each answer is tested on its own.
function scripted(answers) {
  return { check: async (key) => answers[key] || { ok: false, reason: "license" } }
}

test("when Lemon Squeezy cannot be asked, the answer is a 503 to retry, and no strike against the address", async () => {
  const authGuard = createAuthGuard({ limit: 1, windowMs: 600000, now: () => 0 })
  const licenses = scripted({
    "down-key": { ok: false, reason: "unavailable" },
    "good-key": { ok: true, userId: "ink_ls_000000000000000000000000", plan: "subscription", major: null }
  })
  const s = await up(fake(), { licenses, authGuard })
  try {
    for (let i = 0; i < 3; i++) {
      const r = await get(s.base, "/status", "down-key")
      assert.equal(r.status, 503)
      assert.equal(r.headers.get("retry-after"), "60")
    }
    assert.equal((await get(s.base, "/status", "good-key")).status, 200, "an outage never blocks the address")
    assert.equal(s.entries[0].outcome, "license-unavailable")
  } finally { await s.close() }
})

test("an expired subscription says expired, and a key that was good drops its customer's session", async () => {
  const forgotten = []
  const licenses = scripted({
    "lapsed-key": { ok: false, reason: "expired", formerUserId: "ink_ls_111111111111111111111111" }
  })
  const s = await up(fake({ forget: (u) => forgotten.push(u) }), { licenses })
  try {
    const r = await get(s.base, "/desk/gmail", "lapsed-key")
    assert.equal(r.status, 401)
    assert.deepEqual(await r.json(), { ok: false, error: "expired" })
    assert.deepEqual(forgotten, ["ink_ls_111111111111111111111111"])
    assert.equal(s.entries[0].outcome, "expired")
  } finally { await s.close() }
})

test("an expired key is not counted as a guess, so a lapsed reader's address is never blocked", async () => {
  const authGuard = createAuthGuard({ limit: 1, windowMs: 600000, now: () => 0 })
  const licenses = scripted({
    "lapsed-key": { ok: false, reason: "expired" },
    "good-key": { ok: true, userId: "ink_ls_333333333333333333333333", plan: "subscription", major: null }
  })
  const s = await up(fake(), { licenses, authGuard })
  try {
    for (let i = 0; i < 5; i++) assert.equal((await get(s.base, "/status", "lapsed-key")).status, 401)
    assert.equal((await get(s.base, "/status", "good-key")).status, 200)
  } finally { await s.close() }
})

test("a Lemon Squeezy customer reads under their own user id", async () => {
  const seen = []
  const licenses = scripted({
    "paid-key": { ok: true, userId: "ink_ls_222222222222222222222222", plan: "lifetime", major: 1 }
  })
  const s = await up(fake({ connected: async (u) => { seen.push(u); return new Set(["gmail"]) } }), { licenses })
  try {
    assert.equal((await get(s.base, "/status", "paid-key")).status, 200)
    assert.deepEqual(seen, ["ink_ls_222222222222222222222222"])
  } finally { await s.close() }
})

test("/license tells the app the plan, and nothing about the customer", async () => {
  const licenses = scripted({
    "life-key": { ok: true, userId: "ink_ls_444444444444444444444444", plan: "lifetime", major: 1, email: "owner@example.com" },
    "sub-key": { ok: true, userId: "ink_ls_555555555555555555555555", plan: "subscription", major: null }
  })
  const s = await up(fake(), { licenses })
  try {
    assert.deepEqual(await (await get(s.base, "/license", "life-key")).json(), { ok: true, plan: "lifetime", major: 1, email: "owner@example.com", allowed: true })
    assert.deepEqual(await (await get(s.base, "/license", "sub-key")).json(), { ok: true, plan: "subscription", major: null, email: "", allowed: true })
    assert.equal((await post(s.base, "/license", "sub-key", {})).status, 405)
    assert.equal((await get(s.base, "/license", "nope")).status, 401)
  } finally { await s.close() }
  const hand = await up(fake())
  try {
    assert.deepEqual(await (await get(hand.base, "/license", "key-one")).json(), { ok: true, plan: "comp", major: null, email: "", allowed: true }, "a hand-made key is a comp")
  } finally { await hand.close() }
})

// A license_key_created webhook, shaped like Lemon Squeezy's: the license
// key object in data.attributes, the checkout's custom data in meta.
function webhook(over) {
  over = over || {}
  return JSON.stringify({
    meta: { event_name: over.event || "license_key_created", custom_data: over.custom !== undefined ? over.custom : { claim: CLAIM } },
    data: { type: "license-keys", id: "1", attributes: { store_id: over.store !== undefined ? over.store : 4242, customer_id: 6, key: over.key || "bought-key-uuid", status: "inactive" } }
  })
}
const CLAIM = "c".repeat(43)
const HOOK_SECRET = "hook-secret"
const sign = (body, secret) => createHmac("sha256", secret || HOOK_SECRET).update(body).digest("hex")
const hook = (base, body, sig) => fetch(base + "/webhooks/lemonsqueezy", {
  method: "POST", headers: { "content-type": "application/json", "x-signature": sig }, body
})
const claim = (base, c) => fetch(base + "/claim", { headers: { "x-inkwell-claim": c } })

test("a signed purchase webhook holds the key, and the app collects it once with its claim", async () => {
  const s = await up(fake(), { webhookSecret: HOOK_SECRET, env: { LEMONSQUEEZY_STORE_ID: "4242" }, claims: createClaims() })
  try {
    assert.equal((await claim(s.base, CLAIM)).status, 404, "pending before the purchase")
    const body = webhook()
    const r = await hook(s.base, body, sign(body))
    assert.equal(r.status, 200)
    const got = await claim(s.base, CLAIM)
    assert.equal(got.status, 200)
    assert.deepEqual(await got.json(), { ok: true, key: "bought-key-uuid" })
    assert.equal((await claim(s.base, CLAIM)).status, 404, "only once")
    assert.ok(!JSON.stringify(s.entries).includes("bought-key-uuid"), "the key is never in the audit log")
    assert.ok(s.entries.some(e => e.outcome === "webhook:held"))
  } finally { await s.close() }
})

test("an unsigned or wrongly signed webhook is refused and holds nothing", async () => {
  const s = await up(fake(), { webhookSecret: HOOK_SECRET, env: { LEMONSQUEEZY_STORE_ID: "4242" }, claims: createClaims() })
  try {
    const body = webhook()
    assert.equal((await hook(s.base, body, "")).status, 401)
    assert.equal((await hook(s.base, body, sign(body, "other-secret"))).status, 401)
    assert.equal((await hook(s.base, body, "zz-not-hex")).status, 401)
    assert.equal((await hook(s.base, body, sign(body).slice(0, 10))).status, 401, "a short signature")
    const tampered = webhook({ key: "attacker-key" })
    assert.equal((await hook(s.base, tampered, sign(body))).status, 401, "a signature for another body")
    assert.equal((await claim(s.base, CLAIM)).status, 404)
  } finally { await s.close() }
})

test("a webhook for another store, another event or with no claim is answered but ignored", async () => {
  const s = await up(fake(), { webhookSecret: HOOK_SECRET, env: { LEMONSQUEEZY_STORE_ID: "4242" }, claims: createClaims() })
  try {
    for (const body of [webhook({ store: 999 }), webhook({ event: "order_created" }), webhook({ custom: null }), webhook({ custom: { claim: "short" } })]) {
      assert.equal((await hook(s.base, body, sign(body))).status, 200)
    }
    assert.equal((await claim(s.base, CLAIM)).status, 404)
  } finally { await s.close() }
})

test("without a signing secret the webhook is off", async () => {
  const s = await up(fake(), { webhookSecret: "", claims: createClaims() })
  try {
    const body = webhook()
    assert.equal((await hook(s.base, body, sign(body))).status, 503)
  } finally { await s.close() }
})

test("a malformed claim is a 400, and /claim needs no license", async () => {
  const s = await up(fake(), { claims: createClaims() })
  try {
    assert.equal((await claim(s.base, "nope")).status, 400)
    assert.equal((await fetch(s.base + "/claim")).status, 400)
    assert.equal((await claim(s.base, CLAIM)).status, 404)
  } finally { await s.close() }
})

test("/plans lists only https checkout links, with no license", async () => {
  const s = await up(fake(), { env: {
    LEMONSQUEEZY_CHECKOUT_MONTHLY: "https://inkwell.lemonsqueezy.com/checkout/buy/aaa",
    LEMONSQUEEZY_CHECKOUT_YEARLY: "http://inkwell.lemonsqueezy.com/checkout/buy/bbb",
    LEMONSQUEEZY_CHECKOUT_LIFETIME: "not a url"
  } })
  try {
    const body = await (await fetch(s.base + "/plans")).json()
    assert.deepEqual(body, { ok: true, plans: [{ id: "monthly", url: "https://inkwell.lemonsqueezy.com/checkout/buy/aaa" }], delivery: false })
  } finally { await s.close() }
})

test("/plans says delivery is on only with both the webhook secret and the store", async () => {
  const both = await up(fake(), { webhookSecret: HOOK_SECRET, env: { LEMONSQUEEZY_STORE_ID: "4242" } })
  try { assert.equal((await (await fetch(both.base + "/plans")).json()).delivery, true) } finally { await both.close() }
  const noStore = await up(fake(), { webhookSecret: HOOK_SECRET, env: {} })
  try { assert.equal((await (await fetch(noStore.base + "/plans")).json()).delivery, false) } finally { await noStore.close() }
  const noSecret = await up(fake(), { webhookSecret: "", env: { LEMONSQUEEZY_STORE_ID: "4242" } })
  try { assert.equal((await (await fetch(noSecret.base + "/plans")).json()).delivery, false) } finally { await noSecret.close() }
})

const versioned = (base, path, license, version) => fetch(base + path, {
  headers: Object.assign({ authorization: "Bearer " + license }, version ? { "x-inkwell-version": version } : {})
})

test("a lifetime key opens the desks on its own major version, and says upgrade on a newer one", async () => {
  const authGuard = createAuthGuard({ limit: 1, windowMs: 600000, now: () => 0 })
  const licenses = scripted({
    "life-1": { ok: true, userId: "ink_ls_666666666666666666666666", plan: "lifetime", major: 1, email: "o@example.com" },
    "sub": { ok: true, userId: "ink_ls_777777777777777777777777", plan: "subscription", major: null }
  })
  const s = await up(fake(), { licenses, authGuard, upgradeDiscount: "PRO2HALF" })
  try {
    assert.equal((await versioned(s.base, "/desk/gmail", "life-1", "1.9.3")).status, 200)
    assert.equal((await versioned(s.base, "/desk/gmail", "life-1", "")).status, 200, "no header is a 1.x app")
    for (const path of ["/desk/gmail", "/integrations", "/sections", "/status"]) {
      const r = await versioned(s.base, path, "life-1", "2.0.0")
      assert.equal(r.status, 403, path)
      assert.deepEqual(await r.json(), { ok: false, error: "upgrade", licensed: 1, needed: 2 })
    }
    assert.equal((await versioned(s.base, "/desk/gmail", "sub", "2.0.0")).status, 200, "a subscription opens every version")
    assert.equal((await versioned(s.base, "/desk/gmail", "sub", "7.1.0")).status, 200)
    assert.equal((await versioned(s.base, "/desk/gmail", "sub", "")).status, 200, "an upgrade is never a strike against the address")
  } finally { await s.close() }
})

test("/license tells an older lifetime key it needs an upgrade, with the discount only then", async () => {
  const licenses = scripted({
    "life-1": { ok: true, userId: "ink_ls_666666666666666666666666", plan: "lifetime", major: 1, email: "o@example.com" },
    "life-2": { ok: true, userId: "ink_ls_666666666666666666666666", plan: "lifetime", major: 2, email: "o@example.com" }
  })
  const s = await up(fake(), { licenses, upgradeDiscount: "PRO2HALF" })
  try {
    assert.deepEqual(await (await versioned(s.base, "/license", "life-1", "2.0.1")).json(),
      { ok: true, plan: "lifetime", major: 1, email: "o@example.com", allowed: false, needed: 2, discount: "PRO2HALF" })
    const current = await (await versioned(s.base, "/license", "life-2", "2.0.1")).json()
    assert.equal(current.allowed, true)
    assert.equal(current.discount, undefined, "no discount for a current key")
    const old = await (await versioned(s.base, "/license", "life-2", "1.4.0")).json()
    assert.equal(old.allowed, true, "a Pro 2 key still opens an Inkwell 1.x")
    assert.equal(old.discount, undefined)
  } finally { await s.close() }
})

test("a junk version header is read as 1.x", async () => {
  const licenses = scripted({ "life-1": { ok: true, userId: "ink_ls_666666666666666666666666", plan: "lifetime", major: 1 } })
  const s = await up(fake(), { licenses })
  try {
    for (const v of ["banana", "0.9.0", "-2.0", "99999999.0"]) {
      assert.equal((await versioned(s.base, "/status", "life-1", v)).status, 200, v)
    }
  } finally { await s.close() }
})

test("a name from Object.prototype is not a desk or a toolkit", async () => {
  const s = await up(fake())
  try {
    assert.equal((await get(s.base, "/desk/constructor", "key-one")).status, 404)
    assert.equal((await get(s.base, "/desk/tostring", "key-one")).status, 404)
    assert.equal((await post(s.base, "/connect", "key-one", { toolkit: "constructor" })).status, 400)
  } finally { await s.close() }
})

test("the audit line names the reader and the desk, never the license", async () => {
  const s = await up(fake())
  try {
    await get(s.base, "/desk/gmail?to=2026-11-07", "key-one")
    await new Promise(r => setTimeout(r, 20))

    const line = s.entries.find(e => e.path === "/desk/gmail")
    assert.ok(line, "a line was written")
    assert.equal(line.status, 200)
    assert.equal(line.outcome, "desk:empty")
    assert.match(line.user, /^ink_[0-9a-f]{24}$/)
    assert.ok(!JSON.stringify(line).includes("key-one"), "the raw key is never logged")
  } finally { await s.close() }
})

test("a declared proxy uses the hop it added, not the client's", () => {
  const req = { headers: { "x-forwarded-for": "1.1.1.1, 9.9.9.9" }, socket: { remoteAddress: "10.0.0.1" } }
  assert.equal(clientIp(req, {}), "10.0.0.1")
  assert.equal(clientIp(req, { INKWELL_TRUST_PROXY: "1" }), "9.9.9.9")
})

test("network failures read as offline, not broken", () => {
  assert.equal(classify(new Error("fetch failed")), "offline")
  assert.equal(classify(new Error("connect ECONNREFUSED")), "offline")
  assert.equal(classify(new Error("the tool failed")), "error")
})
