#!/usr/bin/env bash
# Build natijalarini bitta veb papkaga yig'adi (= serverdagi public_html/diler/):
#   portal dist → ildiz (index.html, apply/, .htaccess)
#   apps/<ilova>/dist → <ilova>/
# Foydalanish: scripts/assemble-web.sh [chiqish_papkasi]   (default: deploy/web)
# deploy.yml va lokal tekshiruv ishlatadi. Oldin `pnpm build` bajarilgan bo'lishi kerak.
set -euo pipefail

cd "$(dirname "$0")/.."
OUT="${1:-deploy/web}"
APPS=(diler admin ombor kuryer smy)

fail() {
  echo "XATO: $*" >&2
  exit 1
}

[[ -f apps/portal/dist/index.html ]] || fail "apps/portal/dist yo'q — avval pnpm build"
[[ -f apps/portal/dist/.htaccess ]] || fail ".htaccess portal dist'ida yo'q (apps/portal/public/.htaccess)"
# B58: AI/bot siyosati fayllari (apps/portal/public).
for f in robots.txt ai.txt ai-policy.json assetlinks.json; do
  [[ -f "apps/portal/dist/$f" ]] || fail "$f portal dist'ida yo'q (apps/portal/public/$f)"
done

rm -rf "$OUT"
mkdir -p "$OUT"
cp -a apps/portal/dist/. "$OUT/"

for app in "${APPS[@]}"; do
  dist="apps/$app/dist"
  [[ -f "$dist/index.html" ]] || fail "$dist/index.html yo'q"
  [[ -f "$dist/sw.js" ]] || fail "$dist/sw.js yo'q (PWA)"
  [[ -f "$dist/manifest.webmanifest" ]] || fail "$dist/manifest.webmanifest yo'q (PWA)"
  # Ilova bazasi /<app>/ bo'lishi shart (vite base) — aks holda serverda oq ekran.
  grep -q "/$app/assets/" "$dist/index.html" || fail "$dist/index.html bazasi /$app/ emas"
  mkdir -p "$OUT/$app"
  cp -a "$dist/." "$OUT/$app/"
done

# Source map'lar serverga chiqmaydi.
find "$OUT" -name '*.map' -delete

echo "Veb papka tayyor: $OUT ($(du -sh "$OUT" | cut -f1))"
