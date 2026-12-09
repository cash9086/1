#!/usr/bin/env bash
# Usage: fetch-page.sh <raw_dir>
# Step 1: the page HTML, its merged CSS/JS bundles and the favicon manifest.
set -euo pipefail
raw=$1; mkdir -p "$raw"; cd "$raw"
SITE=https://www.hotel-avidea.com
UA="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
curl -sS --compressed -A "$UA" -o index.html "$SITE/it/"
for p in $(grep -oE '/typo3temp/assets/compressed/[^"?]+' index.html | sort -u); do
  curl -sS --compressed -A "$UA" -o "$(basename "$p")" "$SITE$p"
done
for f in site.webmanifest browserconfig.xml; do curl -sS -A "$UA" -o "$f" "$SITE/fileadmin/template/images/favicon/$f"; done
ls -la
