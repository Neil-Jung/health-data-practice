#!/usr/bin/env bash
# 페이지를 만든 뒤 헤드리스 Chrome으로 열어 자체 점검(SELFTEST) 결과를 출력합니다.
#   tools/test.sh                 # 1280px 라이트 모드
#   tools/test.sh 375             # 휴대폰 폭
# 필요한 것: python3, Node.js 18 이상, Google Chrome (CHROME 환경 변수로 경로 지정 가능)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WIDTH="${1:-1280}"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
OUT="$(mktemp -d)"
python3 "$ROOT/build.py" >/dev/null
cp "$ROOT/docs/index.html" "$OUT/light.html"
"$CHROME" --headless=new --disable-gpu --no-sandbox --user-data-dir="$OUT/profile" \
  --remote-debugging-port=9339 --allow-file-access-from-files about:blank >/dev/null 2>&1 &
CHROME_PID=$!
trap 'kill $CHROME_PID 2>/dev/null; wait $CHROME_PID 2>/dev/null; rm -rf "$OUT"' EXIT
node "$ROOT/tools/check.mjs" "$OUT" light.html "$WIDTH"
