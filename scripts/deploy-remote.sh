#!/usr/bin/env bash
# cPanel serverida bajariladi (deploy.yml: ssh ... 'bash -s' < scripts/deploy-remote.sh).
# 1) yangi API (STAGE_DIR) bilan migratsiya — eski server hali ishlab turadi;
# 2) migratsiya muvaffaqiyatli bo'lsa — fayllar APP_DIR ga ko'chiriladi;
# 3) tmp/restart.txt → Passenger yangi versiyani ishga tushiradi.
# Istalgan xato — skript to'xtaydi, workflow qizil bo'ladi, ishlab turgan versiya o'zgarmaydi.
#
# Muhit o'zgaruvchilari (yo'llar $HOME ga nisbatan yoki absolyut):
#   APP_DIR   — cPanel Node.js App ildizi (default: barff-diler-api)
#   STAGE_DIR — rsync yuklagan yangi build (default: .barff-deploy/api)
#   NODE_BIN  — ixtiyoriy: node yo'li (default: cPanel nodevenv'dan topiladi)
set -euo pipefail

abs() { [[ "$1" = /* ]] && echo "$1" || echo "$HOME/$1"; }
APP_DIR="$(abs "${APP_DIR:-barff-diler-api}")"
STAGE_DIR="$(abs "${STAGE_DIR:-.barff-deploy/api}")"
APP_NAME="$(basename "$APP_DIR")"

fail() {
  echo "::error::$*" >&2
  exit 1
}

echo "→ Ilova papkasi: $APP_DIR"
[[ -d "$APP_DIR" ]] || fail "$APP_DIR yo'q. cPanel → Setup Node.js App da ilova yarating (docs/DEPLOY.md, 4-qadam)."
[[ -f "$APP_DIR/.env" ]] || fail "$APP_DIR/.env yo'q. Maxfiy sozlamalarni yarating (docs/DEPLOY.md, 5-qadam)."
[[ -f "$STAGE_DIR/server.js" ]] || fail "$STAGE_DIR/server.js yo'q — rsync bajarilmagan."

# ── Node: cPanel nodevenv (~/nodevenv/<ilova>/<versiya>/bin) yoki PATH ────────
if [[ -z "${NODE_BIN:-}" ]]; then
  venv=""
  if [[ -d "$HOME/nodevenv/$APP_NAME" ]]; then
    venv="$(find "$HOME/nodevenv/$APP_NAME" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -n 1)"
  fi
  if [[ -n "$venv" && -x "$venv/bin/node" ]]; then
    NODE_BIN="$venv/bin/node"
  elif command -v node >/dev/null 2>&1; then
    NODE_BIN="$(command -v node)"
  else
    fail "node topilmadi. cPanel → Setup Node.js App da ilova yaratilganini tekshiring."
  fi
fi
node_version="$("$NODE_BIN" --version)"
echo "→ Node: $NODE_BIN ($node_version)"
major="${node_version#v}"
major="${major%%.*}"
((major >= 20)) || fail "Node $node_version — kamida 20 kerak (Setup Node.js App → Node.js version)."

# ── 1. Migratsiya (yangi kod, haqiqiy .env) ────────────────────────────────
echo "→ Migratsiya"
(cd "$STAGE_DIR" && BARFF_ENV_FILE="$APP_DIR/.env" "$NODE_BIN" server.js migrate)

# ── 2. Fayllarni almashtirish (.env, tmp/, node_modules, loglar saqlanadi) ──
echo "→ Fayllar ko'chirilmoqda"
rsync -a --delete \
  --exclude '.env' \
  --exclude 'tmp/' \
  --exclude 'node_modules' \
  --exclude '*.log' \
  --exclude 'logs/' \
  --exclude '.htaccess' \
  --exclude 'public/' \
  "$STAGE_DIR/" "$APP_DIR/"
chmod 600 "$APP_DIR/.env"

# ── 3. Passenger restart ───────────────────────────────────────────────────
mkdir -p "$APP_DIR/tmp"
touch "$APP_DIR/tmp/restart.txt"
echo "✓ API yangilandi: $(grep -o '"version": *"[^"]*"' "$APP_DIR/package.json" | cut -d'"' -f4)"
