#!/usr/bin/env bash
# Runs every test page in headless Edge (or Chrome: set BROWSER=path) against the
# local server (start it first: powershell -File serve.ps1 -NoBrowser).
#   bash tests/run-all.sh            all suites
#   bash tests/run-all.sh run e2e    just those
set -uo pipefail
BASE=${BASE:-http://localhost:5173}
BROWSER=${BROWSER:-"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"}
PROFILE=${PROFILE:-$(mktemp -d)}
trap 'rm -rf "$PROFILE"' EXIT
# page:title-prefix:log-tag
SUITES="run::T e2e:E2E:E functions:F:F schema:S:S cloud:C:C a11y-all:A11Y:A"
[ $# -gt 0 ] && SUITES=$(for s in $SUITES; do for want in "$@"; do [ "${s%%:*}" = "$want" ] && echo "$s"; done; done)
[ -d "$(dirname "$0")/pglite/dist" ] || echo "note: tests/pglite missing, schema/cloud suites will fail (bash tests/get-pglite.sh)"
fail=0
for s in $SUITES; do
  IFS=: read -r page _ tag <<< "$s"
  run_page() {
    "$BROWSER" --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --disable-renderer-backgrounding --disable-background-timer-throttling --disable-backgrounding-occluded-windows --user-data-dir="$PROFILE" \
      --enable-logging=stderr --v=0 --virtual-time-budget=900000 --dump-dom "$BASE/tests/$page.html" 2>"$PROFILE/err.txt"
  }
  out=$(run_page)
  title=$(echo "$out" | grep -oE '<title>[^<]*' | sed 's/<title>//')
  note=''
  # Headless Edge sometimes stops producing animation frames once the simulator starts, and
  # the page comes back before the suite finished (no "n/m" in the title). Try up to twice
  # more and say so, with where each attempt stopped, rather than hide it.
  tries=1
  while ! echo "$title" | grep -qE '[0-9]+/[0-9]+$' && [ $tries -lt 3 ]; do
    grep -oE "\[$tag\] FAIL[^\"]*" "$PROFILE/err.txt" | sort -u | sed "s/^/   (attempt $tries) /"
    echo "   (attempt $tries stopped after: $(grep -oE "\[$tag\] [A-Z]+ [^\"]{0,90}" "$PROFILE/err.txt" | tail -1))"
    out=$(run_page); title=$(echo "$out" | grep -oE '<title>[^<]*' | sed 's/<title>//'); tries=$((tries + 1))
    note="  (attempt $tries: earlier attempts returned no result)"
  done
  printf '%-10s %s%s\n' "$page" "$title" "$note"
  grep -oE "\[$tag\] FAIL[^\"]*" "$PROFILE/err.txt" | sed 's/^/   /' | sort -u
  # pass if the title is "<prefix> n/n" with equal counts
  if ! echo "$title" | grep -qE '([0-9]+)/\1$'; then fail=1; fi
done
exit $fail
