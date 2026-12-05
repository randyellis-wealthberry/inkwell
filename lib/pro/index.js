// Inkwell Pro, built into the paper: the five desks (mail, city, notebook,
// daybook, project) and the integrations library. The code ships to everyone;
// a license key opens it, and the desks service is what checks the key.
//
// Nothing here touches the network at require time, so `build --offline`
// stays offline.

"use strict"

const Settings = require("./settings")
const { sources, DESKS, zone } = require("./desks")

// The desks to run for this edition: all five when a license and a service
// are set, none otherwise (the paper shows the Pro notice instead).
function desks(cfg, dataDir) {
  return Settings.read(dataDir, cfg).licensed ? sources : []
}

module.exports = { desks, sources, settings: Settings.read, write: Settings.write, file: Settings.file, DESKS, zone, NAME: "inkwell-pro" }
