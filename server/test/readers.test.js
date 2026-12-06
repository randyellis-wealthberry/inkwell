import test from "node:test"
import assert from "node:assert"

import { group, reasonTag, kind, READER_TOOLS, SECTIONS, SECTION_ORDER, MAX_SECTIONS } from "../lib/readers.js"

const item = (app, at, title) => ({ app, at, title, detail: "detail", tag: "" })

test("two apps in one section make one fold, newest first", () => {
  const parts = [
    { section: "code", app: "GitHub", items: [item("GitHub", 1000, "one"), item("GitHub", 3000, "three")] },
    { section: "code", app: "Linear", items: [item("Linear", 2000, "two")] }
  ]
  const out = group(parts, { tz: "UTC" })
  assert.equal(out.length, 1)
  assert.equal(out[0].title, SECTIONS.code.title)
  assert.deepEqual(out[0].apps, ["GitHub", "Linear"])
  assert.deepEqual(out[0].items.map(i => i.title), ["three", "two", "one"])
  assert.equal(out[0].headline, "3 things waiting")
})

test("a section is capped at six items", () => {
  const items = Array.from({ length: 10 }, (_, i) => item("GitHub", i, "t" + i))
  const out = group([{ section: "code", app: "GitHub", items }], { tz: "UTC" })
  assert.equal(out[0].items.length, 6)
  assert.deepEqual(out[0].items.map(i => i.title), ["t9", "t8", "t7", "t6", "t5", "t4"])
})

test("empty parts are dropped rather than printed", () => {
  assert.deepEqual(group([{ section: "code", app: "GitHub", items: [] }], { tz: "UTC" }), [])
})

test("the band keeps its page order however the readers answer", () => {
  const parts = ["shelf", "code"].map(id => ({ section: id, app: id, items: [item(id, 1, id)] }))
  const out = group(parts, { tz: "UTC" })
  assert.deepEqual(out.map(s => s.id), SECTION_ORDER)
  assert.deepEqual(out.map(s => s.title), SECTION_ORDER.map(id => SECTIONS[id].title))
})

test("the band is capped, so a new reader cannot push the paper down", () => {
  const parts = ["shelf", "code", "zeta", "alpha", "beta"].map(id => ({ section: id, app: id, items: [item(id, 1, id)] }))
  assert.equal(group(parts, { tz: "UTC" }).length, MAX_SECTIONS)
})

test("no reader fold claims a Pro desk's name", () => {
  const titles = Object.values(SECTIONS).map(s => s.title)
  for (const claimed of ["The Project Desk", "The City Desk"]) assert.ok(!titles.includes(claimed), claimed + " belongs to a Pro desk")
})

test("notification reasons and file kinds read like a paper", () => {
  assert.equal(reasonTag("review_requested"), "Review")
  assert.equal(reasonTag("mention"), "Mention")
  assert.equal(reasonTag("ci_activity"), "CI")
  assert.equal(reasonTag("nonsense"), "")
  assert.equal(kind("application/vnd.google-apps.spreadsheet"), "Sheet")
  assert.equal(kind("application/pdf"), "PDF")
})

test("the session enables exactly the reader tools", () => {
  assert.deepEqual(READER_TOOLS.github.enable, ["GITHUB_LIST_ISSUES_ASSIGNED_TO_THE_AUTHENTICATED_USER"])
  assert.deepEqual(READER_TOOLS.linear.enable, ["LINEAR_GET_CURRENT_USER", "LINEAR_LIST_LINEAR_ISSUES"])
  assert.deepEqual(READER_TOOLS.googledrive.enable, ["GOOGLEDRIVE_LIST_FILES"])
})
