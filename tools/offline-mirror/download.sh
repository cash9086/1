#!/usr/bin/env bash
# Usage: download.sh <urls.json> <staging_dir>
# Downloads every URL in urls.json, keeping the site's folder structure.
set -euo pipefail
list=$1; dest=$2
UA="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
export UA dest
python3 -I -c "
import json, sys
from urllib.parse import urlparse, unquote
for u in json.load(open(sys.argv[1])): print(u + '\t' + unquote(urlparse(u).path).lstrip('/'))
" "$list" | xargs -P 4 -d '\n' -n 1 sh -c '
  u=$(printf "%s" "$1" | cut -f1); p="$dest/$(printf "%s" "$1" | cut -f2)"
  mkdir -p "$(dirname "$p")"
  code=$(curl -sS --compressed -A "$UA" --retry 3 --retry-delay 2 -o "$p" -w "%{http_code}" "$u")
  [ "$code" = 200 ] || echo "FAIL $code $u"' _
echo "files: $(find "$dest" -type f | wc -l)"
