#!/usr/bin/env bash
# Screenshot a docs page from the running dev server (bun run dev in apps/docs).
# Usage: screenshot.sh /docs/cc/turtles/pose out.png [width] [height]
# Use width 500 for a phone: headless Chrome and Edge won't make a window
# narrower than about 500px, so a smaller width lays the page out at ~500 and
# crops it. Finds Chrome or Edge (Windows, macOS or Linux).
# Headless Chrome may never exit against the dev server (the HMR socket stays
# open), so it gets a virtual time budget and is killed after 20s.
set -euo pipefail
path="${1:?path like /docs/cc/turtles/pose}"
out="${2:?output png}"
width="${3:-1280}"
height="${4:-1600}"
port="${DOCS_PORT:-3000}"
if [ "$width" -lt 500 ]; then
  echo "width $width is below headless's minimum; using 500" >&2
  width=500
fi

browser=""
for b in \
  "/c/Program Files/Google/Chrome/Application/chrome.exe" \
  "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
  "/c/Program Files/Microsoft/Edge/Application/msedge.exe" \
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  "$(command -v google-chrome 2>/dev/null || true)" \
  "$(command -v chromium 2>/dev/null || true)"; do
  [ -n "$b" ] && [ -x "$b" ] && { browser="$b"; break; }
done
[ -n "$browser" ] || { echo "no Chrome or Edge found" >&2; exit 1; }

curl -sf -o /dev/null "http://localhost:${port}${path}" || {
  echo "dev server not answering on :${port}; run 'bun run dev' in apps/docs" >&2
  exit 1
}

# Windows browsers need a Windows path for the output file.
target="$out"
command -v cygpath >/dev/null 2>&1 && target="$(cygpath -w "$out")"

"$browser" --headless=new --disable-gpu --hide-scrollbars --virtual-time-budget=6000 \
  --window-size="${width},${height}" --screenshot="$target" "http://localhost:${port}${path}" >/dev/null 2>&1 &
pid=$!
for _ in $(seq 1 20); do
  sleep 1
  kill -0 "$pid" 2>/dev/null || break
done
kill "$pid" 2>/dev/null || true
ls -la "$out"
