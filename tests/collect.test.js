const test = require("node:test")
const assert = require("node:assert/strict")
const C = require("../lib/collect.js")

test("Codex's cumulative token count becomes one usage record", () => {
  const text = [
    '{"type":"session_meta","payload":{"id":"s","model":"gpt-5.1-codex"}}',
    '{"type":"event_msg","payload":{"type":"token_count","info":{"total_token_usage":{"input_tokens":1000,"cached_input_tokens":400,"output_tokens":200,"reasoning_output_tokens":50,"total_tokens":1200}}}}',
    '{"type":"event_msg","payload":{"type":"token_count","info":{"total_token_usage":{"input_tokens":3000,"cached_input_tokens":1000,"output_tokens":500,"reasoning_output_tokens":100,"total_tokens":3500}}}}'
  ].join("\n")
  const u = C.parseCodexUsage(text, "2026-11-06")
  assert.equal(u.source, "codex")
  assert.equal(u.provider, "openai")
  assert.equal(u.model, "gpt-5.1-codex")
  assert.equal(u.input, 2000, "cached input is billed separately")
  assert.equal(u.cacheRead, 1000)
  assert.equal(u.output, 500)
  assert.equal(u.key, "2026-11-06")
})

test("a Codex session with no token count is left out", () => {
  assert.equal(C.parseCodexUsage('{"type":"turn_context","payload":{"model":"gpt-5.1-codex"}}', "2026-11-06"), null)
  assert.equal(C.parseCodexUsage("", "2026-11-06"), null)
})

test("a timezone names the city it is set for", () => {
  assert.equal(C.zonePlace("Europe/London"), "London")
  assert.equal(C.zonePlace("America/Argentina/Buenos_Aires"), "Buenos Aires")
  assert.equal(C.zonePlace("America/Indiana/Indianapolis"), "Indianapolis")
  assert.equal(C.zonePlace("America/Port-au-Prince"), "Port-au-Prince")
  for (const z of ["Etc/GMT+5", "Etc/UTC", "UTC", "", "GMT"]) assert.equal(C.zonePlace(z), "", z)
})

test("a zone's coordinates are only trusted when the geocoder agrees", () => {
  const london = [
    { name: "London", latitude: 42.98, longitude: -81.23, timezone: "America/Toronto" },
    { name: "London", latitude: 51.51, longitude: -0.13, timezone: "Europe/London" }
  ]
  assert.deepEqual(C.zoneCoords("Europe/London", () => ({ results: london })), { latitude: 51.51, longitude: -0.13, place: "London" })
  assert.equal(C.zoneCoords("Europe/London", () => ({ results: [london[0]] })), null, "a London in another zone is not ours")
  assert.equal(C.zoneCoords("Etc/UTC", () => ({ results: london })), null, "an offset zone names no city")
  assert.equal(C.zoneCoords("Europe/London", () => null), null)
  assert.equal(C.zoneCoords("Europe/London", () => ({ results: [{ name: "London", latitude: 200, longitude: 0, timezone: "Europe/London" }] })), null, "impossible coordinates are dropped")
})

test("an older name for a zone still finds the city", () => {
  const old = { results: [{ name: "Kolkata", latitude: 22.57, longitude: 88.36, timezone: "Asia/Calcutta" }] }
  const got = C.zoneCoords("Asia/Kolkata", () => old)
  assert.ok(got && got.place === "Kolkata", "Kolkata and Calcutta are the same place")
})

test("the machine's own zone is a real IANA zone", () => {
  const z = C.systemZone()
  assert.ok(z && C.zoneOffset(z) !== "", z)
})

test("no network leaves the weather out rather than guessing", () => {
  const w = C.weather("2026-11-06", false, {})
  assert.equal(w.raw, null)
  assert.equal(w.source, "")
  assert.deepEqual(w.places, [])
})

test("an IP in another zone is a tunnel, so the clock's city is used", () => {
  const json = url => {
    if (/wttr\.in/.test(url)) return { nearest_area: [{ areaName: [{ value: "Atlanta" }], latitude: "33.749", longitude: "-84.388" }] }
    if (/geocoding/.test(url)) return { results: [{ name: "Denver", latitude: 39.74, longitude: -104.98, timezone: "America/Denver" }] }
    if (/latitude=33\.749/.test(url)) return { timezone: "America/New_York", daily: { time: [] } }
    if (/latitude=39\.74/.test(url)) return { timezone: "America/Denver", daily: { time: [] } }
    return null
  }
  const w = C.weather("2026-12-05", true, { latitude: null, longitude: null, place: "" }, { json, zone: "America/Denver" })
  assert.equal(w.place, "Denver", "the VPN's Atlanta is not believed")
  assert.equal(w.source, "Open-Meteo")
})

test("an IP that agrees with the clock is the weather's own town", () => {
  const calls = []
  const json = url => {
    calls.push(url)
    if (/wttr\.in/.test(url)) return { nearest_area: [{ areaName: [{ value: "Hobbs" }], latitude: "32.7026", longitude: "-103.136" }] }
    if (/latitude=32\.7026/.test(url)) return { timezone: "America/Denver", daily: { time: [] } }
    return null
  }
  const w = C.weather("2026-12-05", true, { latitude: null, longitude: null, place: "" }, { json, zone: "America/Denver" })
  assert.equal(w.place, "Hobbs", "no timezone anchor is needed when the IP is local")
  assert.ok(!calls.some(u => /geocoding/.test(u)))
})

test("a pinned place is used as it is", () => {
  const json = url => /latitude=32\.7026/.test(url) ? { timezone: "America/Denver", daily: { time: [] } } : null
  const w = C.weather("2026-12-05", true, { latitude: 32.7026, longitude: -103.136, place: "Hobbs" }, { json, zone: "America/Denver" })
  assert.equal(w.place, "Hobbs")
  assert.equal(w.source, "Open-Meteo")
})

test("a place name is geocoded with its region", () => {
  const list = { results: [
    { name: "Hobbs", admin1: "Indiana", latitude: 40.28, longitude: -85.94, timezone: "America/Indiana/Indianapolis" },
    { name: "Hobbs", admin1: "New Mexico", latitude: 32.7026, longitude: -103.136, timezone: "America/Denver" }
  ] }
  assert.deepEqual(C.geocodePlace("Hobbs, New Mexico", () => list), { latitude: 32.7026, longitude: -103.136, place: "Hobbs, New Mexico" })
  assert.equal(C.geocodePlace("Hobbs, New Mexico", () => ({ results: [] })), null)
  assert.equal(C.geocodePlace("", () => list), null)
})
