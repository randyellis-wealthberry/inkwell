// The text `inkwell help` prints. It lives in its own module so the
// bundled, standalone build never has to read the executable it runs from.

"use strict"

const USAGE = `Inkwell for macOS and Windows: a morning newspaper about yesterday's
agent work and commits, set from your own machine.

  inkwell build [--date YYYY-MM-DD] [--prose] [--offline] [--print-prompt] [--out DIR]
  inkwell morning              set yesterday's edition if it isn't yet, toast, publish
  inkwell open [YYYY-MM-DD]    read the newest (or that) edition in your browser
  inkwell index                every edition, in your browser
  inkwell latest               the newest edition's path
  inkwell status               {"latest": …, "unread": …, "web": …}
  inkwell theme [id]           the earned themes; set one, or auto
  inkwell font [id]            the type pairing for the paper
  inkwell style [id]           the paper on a table, in a scene, or flat
  inkwell texture [grain|creases on|off]
                                     grain and creases over the paper
  inkwell restyle [--date D]   put the newest (or that) edition in today's theme, font and style, at once
  inkwell trend [--days N] [--date D] [--json]
                                     prompts and tokens per day, with a forecast
  inkwell portrait [good|bad [YYYY-MM-DD] | test]
                                     Pro: rate an edition's portrait, try the generator, or see how each does
  inkwell publish [--date D] [--dry-run]   put an edition on claude.ai
  inkwell install [--hour H]   set the paper each morning (launchd / Task Scheduler)
  inkwell uninstall            stop the morning run
  inkwell config               where the settings file is, and what's in it
  inkwell telemetry [on --accept|off|show|send]
                                     anonymous performance data; off by default
  inkwell location [place|--clear]
                                     where the weather is for; pin any town, or let the machine choose
  inkwell sources              the integrations and plugin sources that will report
  inkwell pro activate <key> [--url U]
                                     turn on Inkwell Pro's five integrations with your license key
  inkwell pro status           whether Pro is activated (the key is never printed)
`

module.exports = { USAGE }
