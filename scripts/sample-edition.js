#!/usr/bin/env node
// Renders a sample edition for the marketing page: invented work, invented
// repos, invented weather. Nothing is read from the reader's machine, so the
// page can show the paper without printing anyone's prompts or commits.
//
//   node scripts/sample-edition.js [out.html]
//
// The same pure path the app uses — compose() then renderEdition() — so the
// sample cannot drift from the real paper's markup.

"use strict"

const fs = require("fs")
const path = require("path")
const Model = require("../Model.js")
const { compose } = require("../lib/compose.js")
const { renderEdition } = require("../lib/render.js")

const KEY = "2026-12-07"          // what the paper reports
const EDITION = "2026-12-08"      // the morning it is read

const at = (h, m) => {
  const d = Model.parseDateKey(KEY)
  d.setHours(h, m || 0)
  return d.getTime()
}

// A believable Open-Meteo payload: one rainy day, two days of outlook.
function forecast() {
  const days = [KEY, Model.shiftDateKey(KEY, 1), Model.shiftDateKey(KEY, 2)]
  const hourly = { time: [], temperature_2m: [], weather_code: [], wind_speed_10m: [] }
  for (let h = 0; h < 24; h++) {
    hourly.time.push(KEY + "T" + Model.pad2(h) + ":00")
    // cool morning, a mild afternoon, rain from mid-morning to evening
    hourly.temperature_2m.push(+(6.4 + 4.6 * Math.sin((h - 6) / 12 * Math.PI)).toFixed(1))
    hourly.weather_code.push(h >= 9 && h <= 18 ? 61 : 3)
    hourly.wind_speed_10m.push(+(9 + 7 * Math.sin((h - 3) / 9 * Math.PI)).toFixed(1))
  }
  return {
    timezone: "America/Los_Angeles",
    hourly,
    daily: {
      time: days,
      weather_code: [61, 63, 2],
      temperature_2m_max: [11.2, 10.4, 12.8],
      temperature_2m_min: [4.9, 6.1, 5.2],
      precipitation_sum: [7.4, 14.2, 0.4],
      precipitation_probability_max: [82, 94, 24],
      wind_speed_10m_max: [17.3, 22.6, 13.1],
      sunrise: [KEY + "T07:24", days[1] + "T07:25", days[2] + "T07:25"],
      sunset: [KEY + "T16:41", days[1] + "T16:41", days[2] + "T16:42"]
    }
  }
}

const prompt = (h, m, text) => ({ at: at(h, m), key: KEY, text })

const gathering = {
  key: KEY,
  editionKey: EDITION,
  home: "/Users/rae",
  reader: { name: "Rae" },
  theme: {
    theme: "First Light",
    wallpaper: "Saltmarsh at dawn",
    palette: Model.parseColors(
      'background = "#f4f0e6"\nforeground = "#151513"\naccent = "#8c2f27"\nyellow = "#d9b483"'
    )
  },
  wallpaperImage: "",
  font: "inkwell",
  paperStyle: "flat",
  paperTexture: { grain: true, creases: true },
  streak: null,
  late: null,

  kickoff: [],
  kickoffWeek: [],

  elevation: {
    name: "Tuschinski Theatre", architect: "Hijman Louis de Jong", year: "1921",
    place: "Amsterdam, Netherlands", style: "Art Deco", note: "A cinema that refuses to be a box.",
    position: 87, total: 250, remaining: 163,
    extract: "The Tuschinski Theatre opened in 1921, a cinema on the Reguliersbreestraat.",
    image: "", imageAlt: "Tuschinski Theatre", problem: ""
  },
  elevationTomorrow: null,
  easel: {
    title: "The Harbour at Low Tide", artist: "After Eugène Boudin", date: "c. 1885",
    medium: "Oil on panel", size: "", department: "", accession: "SAMPLE.001", image: ""
  },
  easelTomorrow: null,
  munger: { text: "The best way to get a good idea is to get a lot of ideas.", tag: "Thinking", card: 12 },
  mungerTomorrow: null,

  sessions: [
    {
      id: "s1", agent: "Claude Code", cwd: "/Users/rae/Work/saltmarsh",
      files: ["/x"], commits: 3, published: 1, installs: 214, outputTokens: 48210,
      model: "claude-opus-5-5",
      prompts: [
        prompt(9, 42, "the tide table should fold under the weather, not above it"),
        prompt(10, 18, "keep the fold closed when the desk is empty"),
        prompt(14, 6, "add a share card for the Sunday paper")
      ],
      days: { [KEY]: 3 }, firstAt: at(9, 42), lastAt: at(14, 6)
    },
    {
      id: "s2", agent: "Codex", cwd: "/Users/rae/Work/fieldnotes",
      files: ["/x"], commits: 2, published: 0, installs: 0, outputTokens: 21870,
      model: "gpt-5-codex",
      prompts: [
        prompt(11, 2, "the explorer loses its scroll position on refresh"),
        prompt(16, 31, "cache the thumbnails, they refetch on every page")
      ],
      days: { [KEY]: 2 }, firstAt: at(11, 2), lastAt: at(16, 31)
    },
    {
      id: "s3", agent: "OpenCode", cwd: "/Users/rae/Work/ledger",
      files: ["/x"], commits: 1, published: 0, installs: 0, outputTokens: 9340,
      model: "grok-code-fast-1",
      prompts: [prompt(20, 12, "the CSV export drops rows with a comma in the note")],
      days: { [KEY]: 1 }, firstAt: at(20, 12), lastAt: at(20, 48)
    }
  ],

  // The provider meters, as the agents report them.
  usage: [
    { name: "Claude", needsAuth: false, limits: [{ label: "5-hour", percent: 0.36 }, { label: "Weekly", percent: 0.12 }] },
    { name: "Codex", needsAuth: false, limits: [{ label: "Weekly", percent: 0.24 }] }
  ],

  desk: [
    {
      id: "saltmarsh", name: "saltmarsh", tracked: true, dirty: false,
      commits: [
        { at: at(9, 58), key: KEY, subject: "Fold the tide table under the weather" },
        { at: at(10, 24), key: KEY, subject: "Keep the fold closed when the desk is empty" },
        { at: at(14, 19), key: KEY, subject: "Share card: the Sunday paper as an image" }
      ]
    },
    {
      id: "fieldnotes", name: "fieldnotes", tracked: true, dirty: true,
      commits: [
        { at: at(11, 16), key: KEY, subject: "Keep the explorer's scroll position on refresh" },
        { at: at(16, 44), key: KEY, subject: "Cache thumbnails for a day" }
      ]
    },
    {
      id: "ledger", name: "ledger", tracked: true, dirty: false,
      commits: [{ at: at(20, 40), key: KEY, subject: "Quote notes in the CSV export" }]
    }
  ],

  carrel: {
    total: 7,
    lists: { inbox: [1, 2], next: [3, 4, 5], waiting: [6, 7] }
  },

  weather: {
    raw: forecast(),
    place: "Saltmarsh Bay",
    source: "Open-Meteo",
    imperial: true,
    places: []
  },

  week: {
    [Model.shiftDateKey(KEY, -6)]: 4, [Model.shiftDateKey(KEY, -5)]: 7,
    [Model.shiftDateKey(KEY, -4)]: 2, [Model.shiftDateKey(KEY, -3)]: 9,
    [Model.shiftDateKey(KEY, -2)]: 5, [Model.shiftDateKey(KEY, -1)]: 12,
    [KEY]: 6
  },

  index: []
}

const out = process.argv[2] || path.join(__dirname, "..", "dist", "sample-edition.html")
const html = renderEdition(compose(gathering))
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, html)
process.stdout.write(out + "\n")
