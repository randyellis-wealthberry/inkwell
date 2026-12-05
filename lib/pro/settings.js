// Where Inkwell Pro's two settings live: the license key and the base URL of
// the desks service (which holds the Composio key).
//
// The key lives in pro.json beside the editions, mode 0600, written by the
// menu bar app's Pro sheet or `inkwell-daily pro activate`. It is kept out of
// config.json because `inkwell-daily config` prints that file, and its output
// ends up in bug reports.
//
// Older setups put the license and the URL in a source's settings inside
// config.json (`sources.gmail.proxyUrl` from the app, `sources.<id>.url` by
// hand). Those still work, behind pro.json. The environment is a test and CI
// convenience, not a supported place for a real license.

"use strict"

const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")

const Client = require("./client")

// The hosted desks service. Empty until it has a public address: with no URL
// the desks stay locked and the paper shows the Pro notice instead.
const DEFAULT_URL = ""

const FILE = "pro.json"

// The same folder lib/platform.js computes.
function dataDir(platform, env, homeDir) {
  platform = platform || process.platform
  env = env || process.env
  homeDir = homeDir || os.homedir()
  if (platform === "darwin") return path.join(homeDir, "Library/Application Support/InkwellDaily")
  if (platform === "win32") return path.join(env.LOCALAPPDATA || path.join(homeDir, "AppData", "Local"), "InkwellDaily")
  return path.join(env.XDG_DATA_HOME || path.join(homeDir, ".local/share"), "inkwell-daily")
}

function file(dir) { return path.join(dir || dataDir(), FILE) }

function str(v) { return typeof v === "string" ? v.trim() : "" }

function trimUrl(u) { return str(u).replace(/\/+$/, "") }

// The Pro desks' own ids. Only their settings may name the Pro service or
// key: a third-party plugin's `url` must never receive the Pro license.
const PRO_IDS = ["gmail", "slack", "notion", "calendar", "basecamp"]

// The first Pro desk in config.json that names a license or a service.
function fromConfig(cfg) {
  const sources = (cfg && cfg.sources && typeof cfg.sources === "object") ? cfg.sources : {}
  const out = { license: "", url: "", proxyUrl: "" }
  for (const key of PRO_IDS) {
    if (!Object.prototype.hasOwnProperty.call(sources, key)) continue
    const s = sources[key] && typeof sources[key] === "object" ? sources[key] : {}
    if (!out.license && str(s.license)) out.license = str(s.license)
    if (!out.url && str(s.url)) out.url = str(s.url)
    if (!out.proxyUrl && str(s.proxyUrl)) out.proxyUrl = str(s.proxyUrl)
  }
  return out
}

// { license, url, licensed }. `licensed` means there is a key and a service
// it may be sent to; whether the key is good is the service's answer.
// A missing or unreadable pro.json is simply an install without Pro.
function read(dir, cfg, env) {
  env = env || process.env
  let saved = {}
  try { saved = JSON.parse(fs.readFileSync(file(dir), "utf8")) || {} } catch (e) { saved = {} }
  const old = fromConfig(cfg)
  const license = str(saved.license) || old.license || str(env.INKWELL_PRO_LICENSE)
  // A URL set by hand in config.json wins, so a reader can point at another
  // service without activating again. The app's proxyUrl comes after
  // pro.json, since `pro activate --url` is the more deliberate choice.
  const url = trimUrl(old.url || str(saved.url) || old.proxyUrl || str(env.INKWELL_PRO_API) || DEFAULT_URL)
  return { license, url, licensed: !!(license && url && Client.secure(url)) }
}

// 0600, in the paper's own folder. Keeps anything else in the file (the app
// merges into it the same way).
function write(settings, dir) {
  const target = file(dir)
  let saved = {}
  try { saved = JSON.parse(fs.readFileSync(target, "utf8")) || {} } catch (e) { saved = {} }
  const next = Object.assign({}, saved, { license: str(settings.license) })
  if (settings.url !== undefined) next.url = trimUrl(settings.url)
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
  fs.writeFileSync(target, JSON.stringify(next, null, 2) + "\n", { mode: 0o600 })
  try { fs.chmodSync(target, 0o600) } catch (e) { /* Windows ignores the mode */ }
  return target
}

module.exports = { dataDir, file, read, write, DEFAULT_URL }
