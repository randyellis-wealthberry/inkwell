import test from "node:test"
import assert from "node:assert"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { accept } from "../lib/telemetry.js"

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), "inkwell-tel-"))

test("the endpoint keeps only allowlisted fields", () => {
  const file = path.join(dir(), "telemetry.ndjson")
  const n = accept({ v: 1, events: [
    { e: "build", p: { ok: "ok", os: "darwin", path: "/Users/me", prompt: "secret" } },
    { e: "theme", p: { id: "sepia" } },
    { e: "unknown", p: { ok: "ok" } }
  ] }, file)
  assert.equal(n, 2)
  const line = JSON.parse(fs.readFileSync(file, "utf8").trim())
  assert.equal(line.events[0].p.path, undefined)
  assert.equal(line.events[0].p.prompt, undefined)
  assert.ok(!fs.readFileSync(file, "utf8").includes("secret"))
})

test("a bad payload is refused", () => {
  const file = path.join(dir(), "telemetry.ndjson")
  assert.throws(() => accept({ v: 2, events: [] }, file))
  assert.throws(() => accept({ v: 1, events: [{ e: "build", p: { ok: "nope" } }] }, file))
})
