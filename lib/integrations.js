// The integration library is optional. If a desks service is configured with a
// license, the build asks it for the 25 most popular integrations and whether
// this reader has each one. Any failure means no page, never a failed paper.

"use strict"

const ProSettings = require("./pro/settings")
const { VERSION } = require("./version")

const TIMEOUT_MS = 15000
const MAX_BYTES = 512 * 1024

function isLoopback(host) {
  return host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]"
}

// The license travels in a header, so plain http is allowed only to this machine.
function secure(url) {
  let u
  try { u = new URL(String(url || "")) } catch (e) { return false }
  if (u.protocol === "https:") return true
  return u.protocol === "http:" && isLoopback(u.hostname)
}

// The same license and service the Pro desks use (lib/pro/settings.js):
// pro.json first, then older settings in config.json, then the environment.
// `dir` is the data folder; it defaults to the paper's own.
function settings(cfg, dir) {
  const s = ProSettings.read(dir, cfg)
  return s.licensed ? { url: s.url, license: s.license } : null
}

async function library(cfg, net) {
  return get(cfg, "/integrations", {}, net)
}

// Any JSON from the desks service, or null. The integrations and the sections
// share the same licence, host and limits. `dir` is the data folder (tests).
async function get(cfg, route, query, net, dir) {
  if (net === false) return null
  const s = settings(cfg, dir)
  if (!s || !secure(s.url)) return null

  const url = new URL(s.url + route)
  for (const [k, v] of Object.entries(query || {})) if (v) url.searchParams.set(k, String(v))

  try {
    const res = await fetch(url, {
      headers: { authorization: "Bearer " + s.license, accept: "application/json", "x-inkwell-version": VERSION },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
    if (!res.ok) return null
    if (Number(res.headers.get("content-length") || 0) > MAX_BYTES) return null
    const text = await res.text()
    if (text.length > MAX_BYTES) return null
    const body = JSON.parse(text)
    return body && body.ok === true ? body : null
  } catch (e) {
    return null
  }
}

module.exports = { library, get, settings, secure }
