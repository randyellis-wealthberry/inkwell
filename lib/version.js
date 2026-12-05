// The paper's own version, sent to the desks service as X-Inkwell-Version so
// a lifetime Pro key opens the desks only on the versions it covers. The
// bundler inlines package.json into the standalone build.

"use strict"

const VERSION = String(require("../package.json").version || "1.0.0")

module.exports = { VERSION }
