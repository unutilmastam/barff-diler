#!/usr/bin/env bash
# Yangi yil bezagi (packages/core/src/festive/newYear.ts) dan boshqa saytlar uchun
# mustaqil IIFE yig'adi: `window.SMYNewYear.startNewYear(...)`.
# Ishlatish: scripts/build-newyear.sh <chiqish-fayli.js>
set -euo pipefail
cd "$(dirname "$0")/.."
out="${1:?chiqish fayli kerak}"
./apps/api/node_modules/.bin/esbuild packages/core/src/festive/newYear.ts \
  --bundle --format=iife --global-name=SMYNewYear --target=es2017 --minify --legal-comments=none \
  --outfile="$out"
