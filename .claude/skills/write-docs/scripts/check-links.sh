#!/usr/bin/env bash
# Check that every internal link in the given .mdx files resolves: /docs/... to a
# page under apps/docs/content/docs, /images/... to a file under apps/docs/public,
# and #anchors to a heading on the target page. No build needed.
# Usage: check-links.sh apps/docs/content/docs/cc/turtles/*.mdx
set -euo pipefail
repo="$(git rev-parse --show-toplevel)"
content="$repo/apps/docs/content/docs"
public="$repo/apps/docs/public"

slugs() {
  # Heading anchors, slugged roughly as Fumadocs (github-slugger) does.
  grep -E '^#{2,6} ' "$1" | sed -E 's/^#+ +//' | tr 'A-Z' 'a-z' |
    sed -E 's/[^a-z0-9 _-]//g; s/ /-/g'
}

page_file() {
  local p="${1#/docs}"
  p="${p%/}"
  [ -z "$p" ] && p="/cc/getting-started"
  for f in "$content$p.mdx" "$content$p/index.mdx" "$content$p.md" "$content$p/index.md"; do
    [ -f "$f" ] && { echo "$f"; return 0; }
  done
  return 1
}

missing=0
for f in "$@"; do
  while read -r link; do
    target="${link%%#*}"
    anchor=""
    [[ "$link" == *"#"* ]] && anchor="${link#*#}"
    if [ -z "$target" ]; then
      file="$f"
    elif [[ "$target" == /images/* || "$target" == /programs/* ]]; then
      if [[ "$target" == /images/* ]] && [ ! -f "$public$target" ]; then
        echo "$f: missing $link"
        missing=1
      fi
      continue
    elif [[ "$target" == /docs* ]]; then
      if ! file="$(page_file "$target")"; then
        echo "$f: missing $link"
        missing=1
        continue
      fi
    else
      continue
    fi
    if [ -n "$anchor" ] && ! slugs "$file" | grep -qx -- "$anchor"; then
      echo "$f: no heading #$anchor in ${file#$repo/}"
      missing=1
    fi
  done < <(grep -oE '\]\((/|#)[^) ]*|href="(/|#)[^"]*' "$f" | sed -E 's/^(\]\(|href=")//' | sort -u)
done
[ "$missing" = 0 ] && echo "all links resolve"
exit "$missing"
