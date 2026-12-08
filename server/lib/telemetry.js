// Anonymous performance events. The same allowlist as lib/telemetry.js, so the
// endpoint cannot be used to store anything a reader's app would not send.
// No IP, no headers, no identifier: one line of counted events per request.

import fs from "node:fs"
import path from "node:path"

const MAX_EVENTS = 40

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

export function accept(body, file) {
  if (!body || body.v !== 1 || !Array.isArray(body.events)) throw new Error("bad payload")
  const events = []
  for (const event of body.events.slice(0, MAX_EVENTS)) {
    const spec = event && FIELDS[event.e]
    if (!spec) continue
    const props = {}
    for (const [key, allowed] of Object.entries(spec)) {
      const value = event.p && event.p[key]
      if (allowed === true) {
        if (typeof value === "string" && value.length > 0 && value.length <= 32) props[key] = value
      } else if (Array.isArray(allowed) && allowed.includes(value)) {
        props[key] = value
      }
    }
    if (Object.keys(props).length) events.push({ e: event.e, p: props })
  }
  if (!events.length) throw new Error("no events")
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString().slice(0, 10), events }) + "\n")
  return events.length
}
