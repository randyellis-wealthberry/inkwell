// The text `inkwell-daily help` prints. It lives in its own module so the
// bundled, standalone build never has to read the executable it runs from.

"use strict"

const USAGE = `Inkwell for macOS and Windows: a morning newspaper about yesterday's
agent work and commits, set from your own machine.

  inkwell-daily build [--date YYYY-MM-DD] [--prose] [--offline] [--print-prompt] [--out DIR]
  inkwell-daily morning              set yesterday's edition if it isn't yet, toast, publish
  inkwell-daily open [YYYY-MM-DD]    read the newest (or that) edition in your browser
  inkwell-daily index                every edition, in your browser
  inkwell-daily latest               the newest edition's path
  inkwell-daily status               {"latest": …, "unread": …, "web": …}
  inkwell-daily theme [id]           the earned themes; set one, or auto
  inkwell-daily font [id]            the type pairing for the paper
  inkwell-daily style [id]           the paper on a table, in a scene, or flat
  inkwell-daily texture [grain|creases on|off]
                                     grain and creases over the paper
  inkwell-daily restyle [--date D]   put the newest (or that) edition in today's theme, font and style, at once
  inkwell-daily trend [--days N] [--date D] [--json]
                                     prompts and tokens per day, with a forecast
  inkwell-daily portrait [good|bad [YYYY-MM-DD] | test]
                                     Pro: rate an edition's portrait, try the generator, or see how each does
  inkwell-daily publish [--date D] [--dry-run]   put an edition on claude.ai
  inkwell-daily install [--hour H]   set the paper each morning (launchd / Task Scheduler)
  inkwell-daily uninstall            stop the morning run
  inkwell-daily config               where the settings file is, and what's in it
  inkwell-daily telemetry [on --accept|off|show|send]
                                     anonymous performance data; off by default
  inkwell-daily location [place|--clear]
                                     where the weather is for; pin any town, or let the machine choose
  inkwell-daily sources              the integrations and plugin sources that will report
  inkwell-daily pro activate <key> [--url U]
                                     turn on Inkwell Pro's five integrations with your license key
  inkwell-daily pro status           whether Pro is activated (the key is never printed)
`

module.exports = { USAGE }
