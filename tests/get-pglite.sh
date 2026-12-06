#!/usr/bin/env bash
# Downloads PGlite (Postgres in WebAssembly, ~17 MB) into tests/pglite/ for the
# database tests (schema.html, cloud.html). Test-only: not part of the site, not committed.
set -euo pipefail
cd "$(dirname "$0")"
V=0.6.1
mkdir -p pglite/dist
for f in index.js pglite.js pglite.wasm pglite.data initdb.js initdb.wasm templating.js \
  $(curl -sf "https://data.jsdelivr.com/v1/package/npm/@electric-sql/pglite@$V/flat" | grep -oE '"name": "/dist/chunk-[^"]+\.js"' | cut -d'"' -f4 | sed 's#/dist/##'); do
  curl -sfL "https://cdn.jsdelivr.net/npm/@electric-sql/pglite@$V/dist/$f" -o "pglite/dist/$f"
done
echo "PGlite $V downloaded to tests/pglite/"
