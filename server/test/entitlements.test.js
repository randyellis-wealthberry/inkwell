import test from "node:test"
import assert from "node:assert"

import { create, allowsMajor, customerUserId, variantSet, lifetimeMap, VALIDATE_URL } from "../lib/entitlements.js"
import { fromEnv as localFromEnv, userId as localUserId } from "../lib/licenses.js"

const STORE = 4242
const ENV = {
  LEMONSQUEEZY_STORE_ID: String(STORE),
  LEMONSQUEEZY_SUBSCRIPTION_VARIANTS: "101,102",
  LEMONSQUEEZY_LIFETIME_VARIANTS: "1:201, 2:202"
}
const KEY = "38b1460a-5104-4067-a91d-77b872934d51"
const COMP = "comp-key-that-is-long-enough"

// The validate response, shaped like the example in Lemon Squeezy's License
// API docs. Only the fields the service reads are varied.
function answer(over) {
  over = over || {}
  return {
    valid: over.valid !== undefined ? over.valid : true,
    error: null,
    license_key: { id: 1, status: over.status || "active", key: KEY, activation_limit: 1, activation_usage: 0, created_at: "2026-12-01T00:00:00Z", expires_at: null },
    instance: null,
    meta: {
      store_id: over.store !== undefined ? over.store : STORE,
      order_id: 2, order_item_id: 3, product_id: 4, product_name: "Inkwell Pro",
      variant_id: over.variant !== undefined ? over.variant : 101, variant_name: "Monthly",
      customer_id: over.customer !== undefined ? over.customer : 6, customer_name: "A Reader", customer_email: "reader@example.com"
    }
  }
}

// A fake fetch that records calls and plays back a script of replies. A reply
// is a body (200), { status, body }, or an Error to throw.
function lemon(...replies) {
  const calls = []
  const fn = async (url, init) => {
    calls.push({ url, init })
    const r = replies.length > 1 ? replies.shift() : replies[0]
    if (r instanceof Error) throw r
    const status = r && r.status ? r.status : 200
    const body = r && r.status ? r.body : r
    return { status, ok: status < 300, json: async () => { if (body === undefined) throw new Error("no body"); return body } }
  }
  fn.calls = calls
  return fn
}

function clock(start) {
  let t = start || 1_000_000
  const now = () => t
  now.advance = ms => { t += ms }
  return now
}

function make(fetch, over) {
  over = over || {}
  return create({
    env: over.env || ENV,
    local: over.local || localFromEnv({ INKWELL_LICENSES: COMP }),
    fetch,
    now: over.now || clock()
  })
}

test("a hand-made key is a comp license with its old Composio user, and never asks Lemon Squeezy", async () => {
  const f = lemon(answer())
  const who = await make(f).check(COMP)
  assert.deepEqual(who, { ok: true, userId: localUserId(COMP), plan: "comp", major: null })
  assert.equal(f.calls.length, 0)
})

test("a subscription key opens every version; the request is a form POST to the validate endpoint", async () => {
  const f = lemon(answer({ variant: 102 }))
  const who = await make(f).check(KEY)
  assert.deepEqual(who, { ok: true, userId: customerUserId(STORE, 6), plan: "subscription", major: null, email: "reader@example.com" })
  assert.equal(f.calls[0].url, VALIDATE_URL)
  assert.equal(f.calls[0].init.method, "POST")
  assert.equal(f.calls[0].init.headers["content-type"], "application/x-www-form-urlencoded")
  assert.equal(new URLSearchParams(f.calls[0].init.body).get("license_key"), KEY)
  assert.ok(allowsMajor(who, 1) && allowsMajor(who, 2) && allowsMajor(who, 9))
})

test("a lifetime key opens its own major version and older ones, never a newer one", async () => {
  const one = await make(lemon(answer({ variant: 201 }))).check(KEY)
  assert.equal(one.plan, "lifetime")
  assert.equal(one.major, 1)
  assert.ok(allowsMajor(one, 1))
  assert.ok(!allowsMajor(one, 2))
  const two = await make(lemon(answer({ variant: 202 }))).check(KEY)
  assert.equal(two.major, 2)
  assert.ok(allowsMajor(two, 2) && !allowsMajor(two, 3))
  assert.ok(allowsMajor(two, 1), "a newer key still opens an older Inkwell")
})

test("the Composio user follows the customer, so an upgrade keeps the reader's accounts", async () => {
  const f = lemon(answer({ variant: 201, customer: 77 }), answer({ variant: 202, customer: 77 }))
  const e = make(f)
  const pro1 = await e.check(KEY)
  const pro2 = await e.check("11111111-2222-3333-4444-555555555555")
  assert.equal(pro1.userId, pro2.userId)
  assert.notEqual(pro1.userId, customerUserId(STORE, 78))
  assert.match(pro1.userId, /^ink_ls_[0-9a-f]{24}$/)
})

test("a key from another store, an unknown variant, or no customer is refused", async () => {
  assert.deepEqual(await make(lemon(answer({ store: 999 }))).check(KEY), { ok: false, reason: "license" })
  assert.deepEqual(await make(lemon(answer({ variant: 555 }))).check(KEY), { ok: false, reason: "license" })
  assert.deepEqual(await make(lemon(answer({ customer: 0 }))).check(KEY), { ok: false, reason: "license" })
})

test("an expired key says expired; a disabled or invalid key says license", async () => {
  assert.deepEqual(await make(lemon(answer({ status: "expired", valid: false }))).check(KEY), { ok: false, reason: "expired" })
  assert.deepEqual(await make(lemon(answer({ status: "expired" }))).check(KEY), { ok: false, reason: "expired" })
  assert.deepEqual(await make(lemon(answer({ status: "disabled" }))).check(KEY), { ok: false, reason: "license" })
  assert.deepEqual(await make(lemon({ status: 404, body: { valid: false, error: "license_key not found." } })).check(KEY), { ok: false, reason: "license" })
})

test("an inactive key (no activations yet) is a working key", async () => {
  const who = await make(lemon(answer({ status: "inactive" }))).check(KEY)
  assert.equal(who.ok, true)
})

test("a good answer is reused until it goes stale, then asked again", async () => {
  const now = clock()
  const f = lemon(answer())
  const e = make(f, { now })
  await e.check(KEY)
  now.advance(9 * 60 * 1000)
  await e.check(KEY)
  assert.equal(f.calls.length, 1)
  now.advance(2 * 60 * 1000)
  await e.check(KEY)
  assert.equal(f.calls.length, 2)
})

test("a refusal is remembered for a minute, so guesses don't each cost a call", async () => {
  const now = clock()
  const f = lemon({ status: 404, body: { valid: false } })
  const e = make(f, { now })
  await e.check(KEY)
  await e.check(KEY)
  assert.equal(f.calls.length, 1)
  now.advance(61 * 1000)
  await e.check(KEY)
  assert.equal(f.calls.length, 2)
})

test("while Lemon Squeezy is down, a key seen good keeps working through the grace period", async () => {
  const now = clock()
  const f = lemon(answer(), new Error("fetch failed"))
  const e = make(f, { now })
  const first = await e.check(KEY)
  now.advance(11 * 60 * 1000)
  assert.deepEqual(await e.check(KEY), first)
  now.advance(72 * 60 * 60 * 1000)
  assert.deepEqual(await e.check(KEY), { ok: false, reason: "unavailable" })
})

test("a 5xx, a 429, a timeout or a non-JSON answer is unavailable, not a refusal", async () => {
  assert.equal((await make(lemon({ status: 500, body: {} })).check(KEY)).reason, "unavailable")
  assert.equal((await make(lemon({ status: 429, body: {} })).check(KEY)).reason, "unavailable")
  const timeout = new Error("timed out"); timeout.name = "TimeoutError"
  assert.equal((await make(lemon(timeout)).check(KEY)).reason, "unavailable")
  assert.equal((await make(lemon({ status: 200, body: undefined })).check(KEY)).reason, "unavailable")
})

test("after a failed call, nothing is asked for 30 seconds; a key seen good still works meanwhile", async () => {
  const now = clock()
  const f = lemon(answer(), new Error("fetch failed"), new Error("fetch failed"), answer())
  const e = make(f, { now })
  const good = await e.check(KEY)
  now.advance(11 * 60 * 1000)
  assert.deepEqual(await e.check(KEY), good) // this call fails; grace answers
  assert.equal(f.calls.length, 2)
  const other = "11111111-2222-3333-4444-555555555555"
  assert.deepEqual(await e.check(other), { ok: false, reason: "unavailable" })
  assert.deepEqual(await e.check(KEY), good)
  assert.equal(f.calls.length, 2, "no calls while quiet")
  now.advance(31 * 1000)
  await e.check(other) // asks again, fails, quiet again
  assert.equal(f.calls.length, 3)
  now.advance(31 * 1000)
  assert.equal((await e.check(other)).ok, true)
  assert.equal(f.calls.length, 4)
})

test("concurrent checks of one key share one call", async () => {
  let release
  const gate = new Promise(r => { release = r })
  const calls = []
  const slow = async (url, init) => { calls.push(init); await gate; return { status: 200, ok: true, json: async () => answer() } }
  const e = make(slow)
  const all = Promise.all([e.check(KEY), e.check(KEY), e.check(KEY)])
  release()
  const results = await all
  assert.equal(calls.length, 1)
  assert.ok(results.every(r => r.ok))
  // And the next check after it settles is a cache hit, not a new call.
  await e.check(KEY)
  assert.equal(calls.length, 1)
})

test("a key that was good and is now refused names its former user, so the session can be dropped", async () => {
  const now = clock()
  const f = lemon(answer({ customer: 9 }), answer({ status: "disabled" }))
  const e = make(f, { now })
  await e.check(KEY)
  now.advance(11 * 60 * 1000)
  const who = await e.check(KEY)
  assert.equal(who.ok, false)
  assert.equal(who.formerUserId, customerUserId(STORE, 9))
})

test("without a store id or variants, Lemon Squeezy is off and only hand-made keys work", async () => {
  const f = lemon(answer())
  const off = make(f, { env: { LEMONSQUEEZY_STORE_ID: String(STORE) } })
  assert.equal(off.remote(), false)
  assert.deepEqual(await off.check(KEY), { ok: false, reason: "license" })
  assert.equal(f.calls.length, 0)
  assert.equal((await off.check(COMP)).ok, true)
})

test("junk that cannot be a Lemon Squeezy key is refused without a call", async () => {
  const f = lemon(answer())
  const e = make(f)
  for (const k of ["", "short", "x".repeat(101), "has spaces in it", "../../etc/passwd", null, 42]) {
    assert.equal((await e.check(k)).ok, false)
  }
  assert.equal(f.calls.length, 0)
})

test("the cache is bounded", async () => {
  const e = create({ env: ENV, local: localFromEnv({}), fetch: lemon({ status: 404, body: { valid: false } }), limits: { maxEntries: 3 } })
  for (let i = 0; i < 10; i++) await e.check("aaaaaaaa-0000-0000-0000-00000000000" + i)
  assert.equal(e.cached(), 3)
})

test("a malformed customer email is dropped, not passed on", async () => {
  const bad = answer()
  bad.meta.customer_email = "not an email <script>"
  assert.equal((await make(lemon(bad)).check(KEY)).email, "")
})

test("variant lists ignore junk", () => {
  assert.deepEqual([...variantSet(" 101, x, -3, 102 ,")], [101, 102])
  assert.deepEqual([...lifetimeMap("1:201, junk, 0:5, 2 : 202")], [[201, 1], [202, 2]])
})

test("allowsMajor refuses a refusal", () => {
  assert.equal(allowsMajor({ ok: false, reason: "license" }, 1), false)
  assert.equal(allowsMajor(null, 1), false)
})
