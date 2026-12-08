#!/bin/sh
# Capture the marketing screenshots: the paper, the menu bar panel and
# Settings, at 2× into site/assets/screenshots/.
#
#   bash scripts/make-screenshots.sh
#
# Nothing here touches the reader's own editions. The paper is composed from
# invented data (scripts/sample-edition.js), and the app is pointed at that
# profile with INKWELL_DATA_DIR, so the panel and Settings never print real
# prompts, repos or a home path.
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/site/assets/screenshots"
WORK="${TMPDIR:-/tmp}/inkwell-shots"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
CROP="$ROOT/scripts/tools/crop.swift"

rm -rf "$WORK"
mkdir -p "$WORK/profile/editions" "$OUT"

# 1. The sample edition, and the profile the app reads it from.
node "$ROOT/scripts/sample-edition.js" "$WORK/edition.html" >/dev/null
cp "$WORK/edition.html" "$WORK/profile/editions/2026-12-08.html"
cat > "$WORK/profile/config.json" <<'JSON'
{
  "hour": 5,
  "notify": false,
  "theme": "firstlight",
  "font": "inkwell",
  "style": "flat",
  "texture": { "grain": true, "creases": true },
  "onboarded": true,
  "telemetry": "off"
}
JSON
node -e '
const fs = require("fs"), path = require("path")
const dir = process.argv[1]
fs.writeFileSync(path.join(dir, "editions.json"), JSON.stringify({
  version: 1,
  editions: [{
    date: "2026-12-08",
    title: "Rae'"'"'s Inkwell",
    headline: "6 commits landed in saltmarsh, fieldnotes and ledger",
    kicker: "Agent report · Monday",
    deck: "The longest session ran 3 prompts, with 3 commits landed.",
    minutes: 1,
    weekend: false,
    late: false,
    builtAt: 1796746025263,
    path: path.join(dir, "editions/2026-12-08.html")
  }]
}, null, 2))
fs.writeFileSync(path.join(dir, "read"), "2026-12-06")
' "$WORK/profile"

# 2. The app, captured at 2×. Built as a bundle: UserNotifications needs one.
bash "$ROOT/menubar/build.sh" >/dev/null
INKWELL_DATA_DIR="$WORK/profile" \
  "$ROOT/dist/macos/Inkwell.app/Contents/MacOS/InkwellDaily" \
  --screenshots "$WORK/shots" >/dev/null 2>&1 || true

# 3. The paper: a static capture (the page's script would set the greeting to
#    the hour it is captured at), then the top of the sheet as the hero.
python3 - "$WORK/edition.html" "$WORK/static.html" <<'PY'
import re, sys
s = open(sys.argv[1]).read()
s = re.sub(r"<script\b[^>]*>.*?</script>", "", s, flags=re.S | re.I)
open(sys.argv[2], "w").write(s)
PY
"$CHROME" --headless=new --disable-gpu --hide-scrollbars \
  --virtual-time-budget=6000 --window-size=1440,3779 --force-device-scale-factor=2 \
  --screenshot="$WORK/paper-2x.png" "file://$WORK/static.html" >/dev/null 2>&1

# 4. Cut and weigh them for the web.
swift "$CROP" "$WORK/paper-2x.png" "$WORK/paper-2000.png" 0 0 2880 2880 2000
sips -s format jpeg -s formatOptions 84 "$WORK/paper-2000.png" --out "$OUT/paper-front-page.jpg" >/dev/null
cp "$WORK/shots/menu-bar-panel.png" "$OUT/menu-bar-panel.png"
swift "$CROP" "$WORK/shots/settings.png" "$OUT/settings.png" 0 56 1680 812

printf 'wrote %s\n' "$OUT/paper-front-page.jpg" "$OUT/menu-bar-panel.png" "$OUT/settings.png"
