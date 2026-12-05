// Who may read the desks, and on which versions of Inkwell.
//
// Two kinds of key:
//
//   Hand-made keys (lib/licenses.js): INKWELL_LICENSES and the license file.
//   They are "comp" licenses, good for every version, and keep the Composio
//   user id they have always had, so nobody reconnects anything.
//
//   Lemon Squeezy keys, from a purchase. Each one is checked with the License
//   API and judged by its variant:
//     LEMONSQUEEZY_SUBSCRIPTION_VARIANTS   "101,102"      every version, while
//                                                          the subscription lasts
//     LEMONSQUEEZY_LIFETIME_VARIANTS       "1:201,2:202"  a major version (and
//                                                          the ones before it)
//
// A purchased key's Composio user comes from the Lemon Squeezy customer, not
// from the key. Upgrading from Pro 1 to Pro 2, or moving between lifetime and
// a subscription, issues a new key for the same customer, and the reader's
// connected accounts must survive that.
//
// Lemon Squeezy being slow or down must not lock out paying readers: the last
// good answer for a key is kept for a grace period and used while the License
// API cannot be reached. A key that was never seen to be good gets
// "unavailable", which the router answers with 503, not as a failed guess.

"use strict"

import { createHash } from "node:crypto"

import { fromEnv as localFromEnv } from "./licenses.js"

const VALIDATE_URL = "https://api.lemonsqueezy.com/v1/licenses/validate"

const MINUTE = 60 * 1000
const DEFAULTS = {
  okTtlMs: 10 * MINUTE, // how long a good answer is trusted before asking again
  failTtlMs: 1 * MINUTE, // how long a refusal is remembered
  graceMs: 72 * 60 * MINUTE, // how long a good answer is used while the API is down
  timeoutMs: 8000,
  breakerMs: 30 * 1000, // after a failed call, how long to stop asking
  maxEntries: 10000
}

// Statuses a working key can have. "inactive" is a key with no activations,
// which is every key the service checks without an instance id.
const USABLE = new Set(["active", "inactive"])

// Lemon Squeezy keys are UUIDs. Anything else is not worth a network call.
const KEY_SHAPE = /^[A-Za-z0-9-]{8,100}$/

function sha(s) { return createHash("sha256").update(s).digest("hex") }

function positiveInt(v) {
  const n = Number(v)
  return Number.isSafeInteger(n) && n > 0 ? n : 0
}

// "101, 102" -> Set{101, 102}
function variantSet(text) {
  return new Set(String(text || "").split(",").map(positiveInt).filter(Boolean))
}

// "1:201, 2:202" -> Map{201 => 1, 202 => 2}
function lifetimeMap(text) {
  const out = new Map()
  for (const part of String(text || "").split(",")) {
    const m = part.trim().match(/^(\d+)\s*:\s*(\d+)$/)
    if (!m) continue
    const major = positiveInt(m[1])
    const variant = positiveInt(m[2])
    if (major && variant) out.set(variant, major)
  }
  return out
}

// Stable for the customer, opaque, under Composio's 256-character limit, and
// in a different space from the hand-made keys' "ink_" ids.
function customerUserId(storeId, customerId) {
  return "ink_ls_" + sha("lemonsqueezy:" + storeId + ":" + customerId).slice(0, 24)
}

// A plan opens the desks on a version when it is a comp or a subscription,
// or a lifetime license for that major version or a later one (a Pro 2 key
// still works on Inkwell 1.x, so upgrading the key first locks nothing out).
function allowsMajor(who, major) {
  if (!who || !who.ok) return false
  if (who.plan === "comp" || who.plan === "subscription") return true
  return who.plan === "lifetime" && Number.isInteger(who.major) && who.major >= major
}

function create(opts) {
  opts = opts || {}
  const env = opts.env || process.env
  const local = opts.local || localFromEnv(env)
  const fetchFn = opts.fetch || globalThis.fetch
  const now = opts.now || Date.now
  const cfg = Object.assign({}, DEFAULTS, opts.limits || {})

  const storeId = positiveInt(env.LEMONSQUEEZY_STORE_ID)
  const subscriptions = variantSet(env.LEMONSQUEEZY_SUBSCRIPTION_VARIANTS)
  const lifetimes = lifetimeMap(env.LEMONSQUEEZY_LIFETIME_VARIANTS)
  // A store with no variants named would accept nothing; say it is off.
  const remote = storeId > 0 && (subscriptions.size > 0 || lifetimes.size > 0)

  // key hash -> { at, result, good, goodAt }
  const cache = new Map()
  // key hash -> the check already asking Lemon Squeezy, so concurrent
  // requests for one key share one call.
  const pending = new Map()
  // While Lemon Squeezy is failing, stop asking until this time. Without it,
  // an outage turns every request with an unseen key into an 8-second wait.
  let quietUntil = 0

  function remember(h, value) {
    cache.delete(h)
    cache.set(h, value)
    // Oldest first: a flood of guesses cannot grow this without bound.
    while (cache.size > cfg.maxEntries) cache.delete(cache.keys().next().value)
  }

  // Asks the License API. Throws only when there is no answer to judge: the
  // network failed, it timed out, or Lemon Squeezy had an error of its own.
  async function ask(key) {
    const res = await fetchFn(VALIDATE_URL, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ license_key: key }).toString(),
      signal: AbortSignal.timeout(cfg.timeoutMs)
    })
    if (res.status === 429 || res.status >= 500) throw new Error("lemonsqueezy " + res.status)
    let body
    try { body = await res.json() } catch (e) { throw new Error("lemonsqueezy sent no json") }
    if (!body || typeof body !== "object") throw new Error("lemonsqueezy sent no json")
    return body
  }

  function judge(a) {
    const lk = a.license_key && typeof a.license_key === "object" ? a.license_key : {}
    const meta = a.meta && typeof a.meta === "object" ? a.meta : {}
    const status = String(lk.status || "")
    if (status === "expired") return { ok: false, reason: "expired" }
    if (a.valid !== true || !USABLE.has(status)) return { ok: false, reason: "license" }
    // A key from someone else's store validates too. It is not ours.
    if (positiveInt(meta.store_id) !== storeId) return { ok: false, reason: "license" }
    const customer = positiveInt(meta.customer_id)
    if (!customer) return { ok: false, reason: "license" }
    const variant = positiveInt(meta.variant_id)
    const userId = customerUserId(storeId, customer)
    // The buyer's own email, so a renewal or upgrade checkout can be filled
    // in for the same customer. Only ever returned to the key's holder.
    const email = typeof meta.customer_email === "string" && meta.customer_email.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(meta.customer_email) ? meta.customer_email : ""
    if (subscriptions.has(variant)) return { ok: true, userId, plan: "subscription", major: null, email }
    if (lifetimes.has(variant)) return { ok: true, userId, plan: "lifetime", major: lifetimes.get(variant), email }
    return { ok: false, reason: "license" }
  }

  async function check(given) {
    if (typeof given !== "string" || !given) return { ok: false, reason: "license" }
    const own = local.check(given)
    if (own.ok) return { ok: true, userId: own.userId, plan: "comp", major: null }
    if (!remote || !KEY_SHAPE.test(given)) return { ok: false, reason: "license" }

    const h = sha(given)
    const t = now()
    const seen = cache.get(h)
    if (seen && t - seen.at < (seen.result.ok ? cfg.okTtlMs : cfg.failTtlMs)) return seen.result

    const fallback = () => seen && seen.good && t - seen.goodAt < cfg.graceMs ? seen.good : { ok: false, reason: "unavailable" }
    if (t < quietUntil) return fallback()

    if (!pending.has(h)) {
      const call = refresh(given, h, seen, t).finally(() => pending.delete(h))
      pending.set(h, call)
    }
    return pending.get(h)
  }

  async function refresh(given, h, seen, t) {
    let result
    try {
      result = judge(await ask(given))
    } catch (e) {
      quietUntil = now() + cfg.breakerMs
      if (seen && seen.good && t - seen.goodAt < cfg.graceMs) return seen.good
      return { ok: false, reason: "unavailable" }
    }

    if (result.ok) {
      remember(h, { at: t, result, good: result, goodAt: t })
      return result
    }
    // A key that was good and is now refused: the router drops its session.
    if (seen && seen.good) result = Object.assign({}, result, { formerUserId: seen.good.userId })
    remember(h, { at: t, result, good: null, goodAt: 0 })
    return result
  }

  return {
    check,
    remote() { return remote },
    // The hand-made keys, for the startup warnings in index.js.
    count() { return local.count() },
    weak() { return local.weak() },
    refused() { return local.refused() },
    cached() { return cache.size }
  }
}

function fromEnv(env) { return create({ env: env || process.env }) }

export { create, fromEnv, allowsMajor, customerUserId, variantSet, lifetimeMap, VALIDATE_URL }
