// Purchase claims: how a key bought in the browser reaches the app that
// opened the checkout, without the reader copying it from an email.
//
//   1. The app makes a random claim (32 bytes, base64url) and opens the
//      checkout with it as hidden custom data.
//   2. Lemon Squeezy's license_key_created webhook carries it back; the
//      service keeps the new key under a hash of the claim.
//   3. The app asks for its claim and gets the key exactly once.
//
// Only the app that made the claim knows it, and it is 256 bits, so it can't
// be guessed. The claim itself is never stored, only its hash. A key that is
// never collected is dropped after a day; the reader still has it by email.
//
// The service runs as a single instance, so claims live in memory and, when
// INKWELL_CLAIMS_FILE is set, in a 0600 file that survives a restart.

"use strict"

import fs from "node:fs"
import path from "node:path"
import { createHash } from "node:crypto"

const TTL_MS = 24 * 60 * 60 * 1000
const MAX_CLAIMS = 5000

// What the app sends: 32 random bytes in base64url is 43 characters.
const CLAIM_SHAPE = /^[A-Za-z0-9_-]{32,128}$/

function sha(s) { return createHash("sha256").update(s).digest("hex") }

function isClaim(v) { return typeof v === "string" && CLAIM_SHAPE.test(v) }

function create(opts) {
  opts = opts || {}
  const file = opts.file || ""
  const now = opts.now || Date.now
  const ttl = opts.ttlMs || TTL_MS
  // claim hash -> { key, at }
  const held = new Map()

  if (file) {
    try {
      const saved = JSON.parse(fs.readFileSync(file, "utf8"))
      for (const [h, v] of Object.entries(saved || {})) {
        if (/^[0-9a-f]{64}$/.test(h) && v && typeof v.key === "string" && Number.isFinite(v.at)) held.set(h, { key: v.key, at: v.at })
      }
    } catch (e) { /* no file yet, or unreadable: start empty */ }
  }

  function prune() {
    const t = now()
    for (const [h, v] of held) if (t - v.at >= ttl) held.delete(h)
    while (held.size > MAX_CLAIMS) held.delete(held.keys().next().value)
  }

  function save() {
    if (!file) return
    const tmp = file + ".tmp"
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
    fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(held)), { mode: 0o600 })
    fs.renameSync(tmp, file)
  }

  return {
    // From a verified webhook. Returns false for a claim that isn't one.
    hold(claim, key) {
      if (!isClaim(claim) || typeof key !== "string" || !key || key.length > 200) return false
      prune()
      held.set(sha(claim), { key, at: now() })
      save()
      return true
    },
    // The key for this claim, once; "" while it hasn't arrived (or never will).
    take(claim) {
      if (!isClaim(claim)) return ""
      prune()
      const h = sha(claim)
      const v = held.get(h)
      if (!v) return ""
      held.delete(h)
      save()
      return v.key
    },
    size() { prune(); return held.size }
  }
}

export { create, isClaim, CLAIM_SHAPE, TTL_MS }
