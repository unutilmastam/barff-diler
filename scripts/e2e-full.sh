#!/usr/bin/env bash
# B20: to'liq oqim E2E — haqiqiy API (apps/api/dist) + MySQL + deploy/web.
# Avval: pnpm build && scripts/assemble-web.sh deploy/web; MySQL (docker compose up -d --wait mysql).
# Baza har safar toza: migrate + seed --reset. Faqat sinov bazasi — productionga ishlatilmaydi.
set -euo pipefail
cd "$(dirname "$0")/.."

TMP="${RUNNER_TEMP:-$(mktemp -d)}"
API_PORT="${E2E_API_PORT:-4320}"
export DATABASE_URL="${E2E_DATABASE_URL:-mysql://barff:barff@127.0.0.1:3306/barff_diler}"
export LICENSE_SECRET=e2e-license-secret-0123456789abcdef
export LOG_LEVEL=warn

NODE_ENV=development node apps/api/dist/server.js migrate
NODE_ENV=development node apps/api/dist/server.js seed --reset

mkdir -p "$TMP/e2e-uploads"
NODE_ENV=production PORT="$API_PORT" RATE_LIMIT_MAX=100000 UPLOAD_DIR="$TMP/e2e-uploads" \
  JWT_ACCESS_SECRET=e2e-access-secret-0123456789abcdef \
  JWT_REFRESH_SECRET=e2e-refresh-secret-0123456789abcdef \
  node apps/api/dist/server.js > "$TMP/e2e-api.log" 2>&1 &
api=$!
trap 'kill "$api" 2>/dev/null || true' EXIT
for _ in $(seq 1 40); do
  curl -fsS "http://127.0.0.1:$API_PORT/api/v1/health" > /dev/null 2>&1 && break
  sleep 0.5
done
curl -fsS "http://127.0.0.1:$API_PORT/api/v1/health" > /dev/null || { cat "$TMP/e2e-api.log"; exit 1; }

cd e2e
status=0
E2E_API_URL="http://127.0.0.1:$API_PORT" E2E_PORT="${E2E_PORT:-4312}" \
  npx playwright test --project fullstack "$@" || status=$?
[[ $status -eq 0 ]] || tail -50 "$TMP/e2e-api.log"
exit $status
