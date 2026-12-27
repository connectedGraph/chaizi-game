#!/usr/bin/env bash
# Download the open datasets into tools/.cache (idempotent).
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CACHE="$DIR/.cache"
mkdir -p "$CACHE"
fetch() {
  local out="$CACHE/$1" url="$2"
  if [ -s "$out" ]; then echo "ok   $out"; return; fi
  echo "get  $out"
  curl -fsSL --retry 3 -o "$out.part" "$url" || curl -fsSL --retry 3 -o "$out.part" "https://gh-proxy.com/$url"
  mv "$out.part" "$out"
}
fetch dictionary.txt https://raw.githubusercontent.com/skishore/makemeahanzi/master/dictionary.txt
fetch graphics.txt   https://raw.githubusercontent.com/skishore/makemeahanzi/master/graphics.txt
fetch ids.txt        https://raw.githubusercontent.com/cjkvi/cjkvi-ids/master/ids.txt
fetch ids_lv1.txt    https://raw.githubusercontent.com/yi-bai/ids/main/ids_lv1.txt
fetch yibai-LICENSE.txt https://raw.githubusercontent.com/yi-bai/ids/main/LICENSE
