import test from "node:test"
import assert from "node:assert"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { create, isClaim } from "../lib/claims.js"

const CLAIM = "q".repeat(43)

test("a held key is taken exactly once", () => {
  const c = create()
  assert.equal(c.hold(CLAIM, "the-key"), true)
  assert.equal(c.take(CLAIM), "the-key")
  assert.equal(c.take(CLAIM), "")
})

test("a claim that isn't one is neither held nor taken", () => {
  const c = create()
  for (const bad of ["", "short", "has spaces in it and is long enough to pass", "x".repeat(129), null, 42]) {
    assert.equal(c.hold(bad, "k"), false)
    assert.equal(c.take(bad), "")
    assert.equal(isClaim(bad), false)
  }
  assert.equal(c.hold(CLAIM, ""), false, "no empty key")
  assert.equal(c.hold(CLAIM, "k".repeat(201)), false, "no huge key")
})

test("an uncollected key is dropped after a day", () => {
  let t = 0
  const c = create({ now: () => t })
  c.hold(CLAIM, "k")
  t = 24 * 60 * 60 * 1000
  assert.equal(c.take(CLAIM), "")
  assert.equal(c.size(), 0)
})

test("with a file, a held key survives a restart; the file is 0600 and holds no claim", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "inkwell-claims-"))
  const file = path.join(dir, "claims.json")
  try {
    create({ file }).hold(CLAIM, "the-key")
    const text = fs.readFileSync(file, "utf8")
    assert.ok(!text.includes(CLAIM), "only the claim's hash is stored")
    if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600)
    const again = create({ file })
    assert.equal(again.take(CLAIM), "the-key")
    assert.equal(create({ file }).take(CLAIM), "", "taking it rewrote the file")
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test("a damaged file starts empty rather than failing", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "inkwell-claims-"))
  const file = path.join(dir, "claims.json")
  try {
    fs.writeFileSync(file, "{not json")
    assert.equal(create({ file }).size(), 0)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
