const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const S = require("../lib/sources.js")

test("a source's answer is cut to size and kept to plain strings", () => {
  const r = S.cleanResult({
    sections: [{ headline: "x".repeat(500), items: [{ title: { evil: 1 }, detail: "d" }, null, "str"] }, { headline: "" }],
    meter: [{ label: "Mail", value: 3 }, { label: "", value: "1" }],
    classifieds: [{ kind: "SCAM", text: "t" }]
  }, { name: "Mail" })
  assert.equal(r.sections.length, 1)
  assert.equal(r.sections[0].headline.length, 140)
  assert.deepEqual(r.sections[0].items, [{ time: "", title: "", detail: "d", tag: "" }])
  assert.deepEqual(r.meter, [{ label: "Mail", value: "3" }])
  assert.equal(r.classifieds[0].kind, "NOTICE")
})

test("a source that throws becomes a note, and a disabled one is skipped", async () => {
  const out = await S.collectAll([
    { id: "a", name: "Broken", collect: () => { throw new Error("no auth") } },
    { id: "b", name: "Off", collect: () => ({ sections: [{ headline: "never" }] }) }
  ], {}, { sources: { b: { enabled: false } } })
  assert.equal(out.sections.length, 1)
  assert.equal(out.sections[0].headline, "Broken didn't report")
  assert.equal(out.sections[0].note, "no auth")
})

test("a source's answer carries its desk, state, last-set line and safe action", () => {
  const r = S.cleanResult({
    state: "expired",
    lastSet: "Thursday, 6:12 am",
    action: { label: "Reconnect Slack", href: "inkwell-daily://desk?desk=slack" },
    sections: [{ headline: "The connection has lapsed", note: "Slack stopped answering." }]
  }, { id: "slack", name: "Slack", desk: "city" })
  assert.equal(r.desk, "city")
  assert.equal(r.state, "expired")
  assert.equal(r.lastSet, "Thursday, 6:12 am")
  assert.equal(r.action.label, "Reconnect Slack")
  assert.equal(r.sections[0].desk, "city")
})

test("a source cannot choose a javascript action or a slot it did not declare", () => {
  const r = S.cleanResult({
    state: "open",
    action: { label: "Click", href: "javascript:alert(1)" },
    sections: [{ headline: "x" }]
  }, { id: "gmail", name: "Gmail" })
  assert.equal(r.desk, "mail", "the id maps to the mail desk")
  assert.equal(r.action.href, "", "the unsafe scheme is dropped")
})

test("every source leaves a desk record, even when it is closed or throws", async () => {
  const out = await S.collectAll([
    { id: "gmail", name: "Gmail", desk: "mail", collect: () => ({ state: "open", sections: [{ headline: "29 emails" }] }) },
    { id: "slack", name: "Slack", desk: "city", collect: () => null },
    { id: "notion", name: "Notion", desk: "notebook", collect: () => { throw new Error("no auth") } },
    { id: "calendar", name: "Calendar", desk: "daybook", collect: () => ({ state: "closed" }) }
  ], {}, { sources: { calendar: { enabled: false } } })
  assert.equal(out.desks.length, 4)
  assert.equal(out.desks[0].state, "open")
  assert.equal(out.desks[1].state, "closed")
  assert.equal(out.desks[2].state, "error")
  assert.match(out.desks[2].action.label, /Retry Notion/)
  assert.equal(out.desks[3].state, "closed")
  assert.equal(out.desks[3].disabled, true)
  assert.ok(out.sections.some(s => /Notion didn't report/.test(s.headline)))
})

test("an installed Inkwell Pro is recognized among the sources", () => {
  assert.equal(S.hasPro([{ id: "gmail", plugin: S.PRO_PLUGIN }]), true)
  assert.equal(S.hasPro([{ id: "demo", plugin: "/tmp/demo.js" }]), false)
  assert.equal(S.hasPro([]), false)
})

test("a separately installed inkwell-pro is skipped, since Pro is built in", () => {
  const said = []
  const found = S.loadPlugins({ plugins: [S.PRO_PLUGIN] }, "/nonexistent/inkwell", m => said.push(m))
  assert.deepEqual(found, [])
  assert.match(said[0], /part of inkwell-daily now/)
})

test("inkwell-pro named by its path is skipped too", () => {
  const fs = require("node:fs")
  const path = require("node:path")
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "inkwell-oldpro-"))
  try {
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "inkwell-pro", main: "index.js" }))
    fs.writeFileSync(path.join(dir, "index.js"), "module.exports = { sources: [{ id: 'gmail', collect: async () => ({}) }] }")
    const said = []
    assert.deepEqual(S.loadPlugins({ plugins: [dir] }, dir, m => said.push(m)), [])
    assert.match(said[0], /skipped/)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test("a desk the license closed leads to the Pro settings, not a connect page", async () => {
  const src = (license) => ({ id: "gmail", name: "Gmail", desk: "mail", plugin: S.PRO_PLUGIN, collect: async () => ({ state: "closed", note: "x", license }) })
  const expired = await S.collectAll([src("expired")], {}, {})
  assert.deepEqual(expired.desks[0].action, { label: "Renew Inkwell Pro", href: "inkwell-daily://desks" })
  assert.equal(expired.desks[0].license, "expired")
  const refused = await S.collectAll([src("refused")], {}, {})
  assert.deepEqual(refused.desks[0].action, { label: "Check your Pro key", href: "inkwell-daily://desks" })
  const none = await S.collectAll([src(undefined)], {}, {})
  assert.equal(none.desks[0].action.label, "Connect Gmail")
  assert.equal(none.desks[0].license, "")
  const junk = await S.collectAll([src("javascript:alert(1)")], {}, {})
  assert.equal(junk.desks[0].license, "", "only the two known words get through")
})

test("once the Pro key is turned away, the other Pro desks aren't asked; other plugins still are", async () => {
  let asked = 0
  const pro = (id) => ({ id, name: id, desk: "other", plugin: S.PRO_PLUGIN, collect: async () => { asked++; return { state: "closed", license: "expired", sections: [{ kicker: id, headline: "Closed", note: "Your Inkwell Pro subscription has ended." }] } } })
  let theirs = 0
  const other = { id: "standup", name: "Standup", desk: "other", plugin: "/tmp/standup.js", collect: async () => { theirs++; return { state: "empty" } } }
  const out = await S.collectAll([pro("gmail"), pro("slack"), pro("notion"), other], {}, {})
  assert.equal(asked, 1)
  assert.equal(theirs, 1)
  assert.equal(out.desks.length, 4)
  assert.deepEqual(out.desks.slice(0, 3).map(d => d.license), ["expired", "expired", "expired"])
  assert.equal(out.desks[1].action.label, "Renew Inkwell Pro")
  assert.equal(out.desks[1].note, "Your Inkwell Pro subscription has ended.")
})

test("the key counts as accepted only when the desks service answered a Pro desk", async () => {
  const pro = (r) => ({ id: "gmail", name: "Gmail", desk: "mail", plugin: S.PRO_PLUGIN, collect: async () => r })
  const run = async (r) => S.proAccepted((await S.collectAll([pro(r)], {}, {})).desks)
  assert.equal(await run({ state: "open", served: true }), true)
  assert.equal(await run({ state: "closed", served: true }), true, "not connected yet is still an accepted key")
  assert.equal(await run({ state: "closed", license: "expired" }), false)
  assert.equal(await run({ state: "closed", license: "refused" }), false)
  assert.equal(await run({ state: "offline" }), false)
  assert.equal(await run({ state: "closed", note: "must use https" }), false, "a local refusal is not the service's answer")
  assert.equal(await run({ state: "open", served: "yes" }), false, "only a real true counts")
  const other = { id: "standup", name: "Standup", desk: "other", plugin: "/tmp/standup.js", collect: async () => ({ state: "open", served: true }) }
  assert.equal(S.proAccepted((await S.collectAll([other], {}, {})).desks), false, "another plugin can't claim it")
  const off = await S.collectAll([pro({ state: "open", served: true })], {}, { sources: { gmail: { enabled: false } } })
  assert.equal(S.proAccepted(off.desks), false, "a desk turned off asked nothing")
})

test("an older lifetime key's desks lead to the upgrade", async () => {
  const src = { id: "gmail", name: "Gmail", desk: "mail", plugin: S.PRO_PLUGIN, collect: async () => ({ state: "closed", license: "upgrade" }) }
  const out = await S.collectAll([src], {}, {})
  assert.equal(out.desks[0].license, "upgrade")
  assert.deepEqual(out.desks[0].action, { label: "Upgrade Inkwell Pro", href: "inkwell-daily://desks" })
  assert.equal(S.proAccepted(out.desks), false, "no Pro photo on a version the key doesn't cover")
})

test("plugins named in config load from an absolute path", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "inkwell-plugin-"))
  const file = path.join(dir, "p.js")
  fs.writeFileSync(file, "module.exports = { sources: [{ id: 'demo', name: 'Demo', collect: () => null }, { id: 3 }] }")
  const found = S.loadPlugins({ plugins: [file] }, dir)
  assert.deepEqual(found.map(s => s.id), ["demo"])
  fs.rmSync(dir, { recursive: true, force: true })
})
