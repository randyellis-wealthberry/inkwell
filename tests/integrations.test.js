const test = require("node:test")
const assert = require("node:assert/strict")

const { settings, secure } = require("../lib/integrations.js")

// A data folder with no pro.json, so the reader's real one is never read.
const NONE = require("node:path").join(require("node:os").tmpdir(), "inkwell-no-pro-" + process.pid)

test("the library settings come from whichever source has them", () => {
  delete process.env.INKWELL_PRO_API
  delete process.env.INKWELL_PRO_LICENSE
  assert.deepEqual(
    settings({ sources: { gmail: { proxyUrl: "http://127.0.0.1:8787", license: "dev-license" } } }, NONE),
    { url: "http://127.0.0.1:8787", license: "dev-license" }
  )
  assert.deepEqual(
    settings({ sources: { slack: { url: "https://desks.example/", license: "k" } } }, NONE),
    { url: "https://desks.example", license: "k" }
  )
  assert.equal(settings({ sources: { gmail: { proxyUrl: "http://127.0.0.1:8787" } } }, NONE), null, "no license, no page")
  assert.equal(settings({ sources: { gmail: { proxyUrl: "http://desks.example", license: "k" } } }, NONE), null, "never a license over plain http")
})

test("the library uses the license in pro.json, where the app keeps it", () => {
  const fs = require("node:fs")
  const dir = fs.mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "inkwell-pro-"))
  try {
    fs.writeFileSync(require("node:path").join(dir, "pro.json"), JSON.stringify({ license: "from-pro-json" }))
    assert.deepEqual(
      settings({ sources: { gmail: { proxyUrl: "https://desks.example" } } }, dir),
      { url: "https://desks.example", license: "from-pro-json" }
    )
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test("the library says which Inkwell is asking", async () => {
  const http = require("node:http")
  const { get } = require("../lib/integrations.js")
  const { VERSION } = require("../lib/version")
  let seen = ""
  const server = http.createServer((req, res) => { seen = req.headers["x-inkwell-version"]; res.end('{"ok":true}') })
  await new Promise(r => server.listen(0, "127.0.0.1", r))
  delete process.env.INKWELL_PRO_API
  delete process.env.INKWELL_PRO_LICENSE
  try {
    const cfg = { sources: { gmail: { proxyUrl: "http://127.0.0.1:" + server.address().port, license: "k" } } }
    await get(cfg, "/integrations", {}, true, NONE)
    assert.equal(seen, VERSION)
  } finally { await new Promise(r => server.close(r)) }
})

test("only https, or http to this machine", () => {
  assert.equal(secure("https://desks.example"), true)
  assert.equal(secure("http://127.0.0.1:8787"), true)
  assert.equal(secure("http://localhost:8787"), true)
  assert.equal(secure("http://desks.example"), false)
  assert.equal(secure("ftp://desks.example"), false)
})
