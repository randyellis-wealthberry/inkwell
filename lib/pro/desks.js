// The five standing features, as the paper sees them.
//
// Each source is one desk and one GET. `collect` receives the paper's context
// ({ key, from, to, net, config, dataDir }) and returns the desk payload the
// service shaped: { state, lastSet, action, sections, meter, classifieds }.
// lib/sources.js in inkwell-daily cuts it to size and escapes it, so nothing
// here has to trust the answer.

"use strict"

const Settings = require("./settings")
const Client = require("./client")

const DESKS = [
  { id: "gmail", name: "Gmail", desk: "mail" },
  { id: "slack", name: "Slack", desk: "city" },
  { id: "notion", name: "Notion", desk: "notebook" },
  { id: "calendar", name: "Google Calendar", desk: "daybook" },
  { id: "basecamp", name: "Basecamp", desk: "project" }
]

// The zone the paper is being read in, so the service can print "9:30 am"
// rather than a UTC timestamp. Falls back to the machine's zone, then to UTC.
function zone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" } catch (e) { return "UTC" }
}

function sourceFor(meta) {
  return {
    id: meta.id,
    name: meta.name,
    desk: meta.desk,
    async collect(ctx) {
      ctx = ctx || {}
      const pro = Settings.read(ctx.dataDir, ctx.cfg)
      // A desk's own settings may point it at another service.
      const own = ctx.config && typeof ctx.config === "object" ? ctx.config : {}
      const settings = { license: pro.license, url: String(own.url || "").trim().replace(/\/+$/, "") || pro.url }
      if (!settings.license || !settings.url) {
        return {
          state: "closed",
          note: "Inkwell Pro is not activated. Add your license key in the menu bar app's Pro settings, or run `inkwell-daily pro activate <your license key>`."
        }
      }
      // --offline means no network at all, the same promise the free paper makes.
      if (ctx.net === false) return { state: "offline", note: "Skipped: the edition was built offline." }

      try {
        const body = await Client.get(settings, "/desk/" + meta.id, {
          date: ctx.key,
          from: ctx.from,
          to: ctx.to,
          tz: zone()
        })
        // `served`: the desks service accepted the key and answered. Set here,
        // never taken from the body, so the service can't claim it either way.
        return body && typeof body === "object" && !Array.isArray(body)
          ? Object.assign({}, body, { served: true })
          : { state: "error", note: "The integrations service returned nothing." }
      } catch (e) {
        const out = { state: Client.stateOf(e), note: String(e && e.message || e).slice(0, 300) }
        if (e && e.license) out.license = e.license
        return out
      }
    }
  }
}

// Marked with the old package's name, so the paper treats them as Pro desks.
const sources = DESKS.map(meta => Object.assign(sourceFor(meta), { plugin: "inkwell-pro" }))

module.exports = { sources, DESKS, zone }
