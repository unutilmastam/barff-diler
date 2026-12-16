# 07 — Xavfsizlik va deploy

## 1. Xavfsizlik

| Soha | Choralar |
|---|---|
| Parol | `bcryptjs` cost 11; minimal 8 belgi; admin tiklaganda birinchi kirishda almashtirish majburiy |
| Token | Access JWT 15 daq (xotirada, localStorage'da emas); refresh — `httpOnly; Secure; SameSite=Strict` cookie, 30 kun, har ishlatilganda almashadi (rotation), o'g'irlik aniqlansa — shu qurilmadagi sessiya zanjiri bekor (B62: boshqa qurilmalar qoladi; javob yetib bormagan eski token — davom etadi) |
| Brute-force | login: 5 urinish / daq / IP+telefon, keyin 15 daq blok; B66: hisob bo'yicha 10 xato / 15 daq → 15 daq blok (IP'dan qat'i nazar). IP — faqat eng yaqin proksidan (X-Forwarded-For oxirgi qiymati), mijoz yozgan qiymatga ishonilmaydi |
| RBAC | har bir route'da `requireRole(...)`; ma'lumot darajasida: diler faqat `dealer_id = o'ziniki`, kuryer faqat `courier_id = o'zi` |
| Validatsiya | barcha kirish Zod bilan; SQL faqat Drizzle (parametrlangan) |
| Fayllar | MIME + magic bytes tekshiruvi, ≤ 3 MB, tasodifiy nom, `public_html` dan tashqarida saqlanadi, API orqali ruxsat bilan beriladi |
| Sarlavhalar | `@fastify/helmet`: CSP (Yandex domenlari ruxsat ro'yxatida), HSTS, `X-Frame-Options: DENY` |
| Audit | narx, limit, rol, majburiy holat o'zgarishlari `audit_logs` ga |
| Telegram token | Admin ilovasidan kiritiladi, bazada AES-256-GCM shifrlangan, qayta ko'rsatilmaydi (docs/12 §4) |
| Maxfiy kalitlar | serverda `.env` (cPanel Node.js App → Environment variables), repoda faqat `.env.example` |
| Zaxira nusxa | cPanel cron: har kecha `mysqldump` → gzip → 14 kun saqlash; haftada bir — Telegram'ga yopiq kanalga |
| Qonun | shaxsiy ma'lumotlar O'zbekistondagi serverda (hostmaster.uz); maxfiylik siyosati sahifasi |

## 2. Muhit o'zgaruvchilari (`apps/api/.env.example`)

Serverda — `~/barff-diler-api/.env` faylida (chmod 600; deploy unga tegmaydi). `server.js` uni o'zi o'qiydi, shuning uchun deploy skripti (`server-pull.sh`) yoki Terminaldagi `migrate` ham shu sozlamalar bilan ishlaydi. Qadam-baqadam: `docs/DEPLOY.md`.

```
NODE_ENV=production
APP_URL=https://diler.barff.uz
DATABASE_URL=mysql://user:pass@localhost:3306/barff_diler
JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=
CRON_KEY=
LICENSE_SECRET=
VENDOR_TELEGRAM_CHAT_ID=
UPLOAD_DIR=/home/<cpanel_user>/barff-diler-uploads
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:admin@barff.uz
# Zavod Telegram boti .env da EMAS — Admin ilovasidan ulanadi (docs/12)
SETTINGS_ENCRYPTION_KEY=      # 32 bayt, base64 — bazadagi token va maxfiy sozlamalarni shifrlash
VENDOR_BOT_TOKEN=             # ITcoDe boti — faqat obuna xabarlari
ESKIZ_EMAIL=
ESKIZ_PASSWORD=
```
Frontend (`packages/core/.env.example`, 5 ilova uchun umumiy): `VITE_YANDEX_MAPS_KEY=` (domen bilan cheklangan), `VITE_VAPID_PUBLIC_KEY=`
Server qo'shimcha: `YANDEX_GEOCODER_KEY=` (faqat server, `/geo/*` proksi), `YANDEX_DAILY_LIMIT=` (bepul kalit limiti — docs/13 §7.1)

## 3. Hosting tuzilishi (hostmaster.uz cPanel)

```
/home/<user>/
├── public_html/diler/            ← diler.barff.uz hujjat ildizi
│   ├── index.html                ← portal (4 ilovaga havola)
│   ├── .htaccess                 ← har bir ilova uchun SPA fallback + kesh
│   ├── mijoz/   index.html, assets/, sw.js, manifest.webmanifest, icons/
│   ├── admin/   ...
│   ├── ombor/   ...
│   └── kuryer/  ...
├── barff-diler-api/              ← cPanel "Setup Node.js App" ildizi
│   ├── app.cjs                   ← startup fayli (Passenger require() qiladi → server.js)
│   ├── server.js                 ← esbuild bundle (bitta fayl)
│   ├── .env                      ← maxfiy sozlamalar (faqat serverda, chmod 600)
│   ├── migrations/
│   ├── package.json              ← faqat "type" va "engines"
│   └── tmp/restart.txt           ← touch → Passenger qayta ishga tushadi
└── barff-diler-uploads/          ← fayllar (veb ildizdan tashqarida)
```

`.htaccess` (SPA) — asosiy qoidalar; to'liq fayl: `apps/portal/public/.htaccess` (HTTPS, `/apply/`, 404 assetlar, xavfsizlik sarlavhalari, gzip):
```apache
RewriteEngine On
RewriteCond %{REQUEST_URI} ^/api/ [OR]
RewriteCond %{REQUEST_FILENAME} -f
RewriteRule ^ - [L]
RewriteRule ^(mijoz|admin|ombor|kuryer)/ /$1/index.html [L]
RewriteRule ^ /index.html [L]
<FilesMatch "\.(js|css|woff2|webp|svg)$">
  Header set Cache-Control "public, max-age=31536000, immutable"
</FilesMatch>
<FilesMatch "(index\.html|sw\.js|manifest\.webmanifest)$">
  Header set Cache-Control "no-cache"
</FilesMatch>
```

cPanel Node.js App: Node 22 (kamida 20), Application root `barff-diler-api`, Application URL `diler.barff.uz/api`, startup file `app.cjs`.

## 4. CI/CD (GitHub Actions) — telefondan ishlash uchun

Hosting SSH'ni tashqi IP'lardan bloklaydi (B05b) — shuning uchun **server o'zi tortadi** (pull):

```mermaid
flowchart LR
  P["git push main\n(Claude Code)"] --> CI["ci.yml\nlint · typecheck · test · build"]
  CI -->|yashil| REL["release.yml\nbuild → deploy branchi\n(web/ + api/ + server-pull.sh)"]
  CRON["cPanel Cron\nhar 5 daqiqa"] --> SP["server-pull.sh\ngit fetch deploy"]
  REL -.-> SP
  SP --> M["migratsiya\n(yangi kod)"]
  M --> S["api → ~/barff-diler-api\nweb → public_html/diler"]
  S --> H["tmp/restart.txt →\n/api/v1/health ✓"]
  H -->|xato| RB["zaxiradan eski versiya"]
```

- `deploy` branchi — faqat build fayllari, har deployda bitta commit bilan almashtiriladi (force push). GitHub Secrets kerak emas (ixtiyoriy: `YANDEX_MAPS_KEY`).
- `scripts/server-pull.sh` — lock, yangi commit bo'lmasa jim chiqadi; migratsiya xato bo'lsa ishlab turgan versiyaga tegilmaydi; health xato bo'lsa zaxiradan qaytaradi; xato commit qayta urinilmaydi (yangi commit yoki `--force`); log `~/barff-diler-deploy.log`. `.env`, `tmp/`, `uploads/`, loglar, `public_html/diler/api/` saqlanadi.
- Ixtiyoriy eski usul — `deploy.yml` (SSH + rsync, `scripts/deploy-remote.sh`): faqat qo'lda yoki repo variable `DEPLOY_MODE=ssh`. Qadam-baqadam: `docs/DEPLOY.md`.

- `main` → production (`diler.barff.uz`)
- `dev` → staging (`test-diler.barff.uz`, alohida baza) — tavsiya etiladi
- Migratsiyalar: Drizzle Kit SQL fayllari, `server.js migrate` buyrug'i bilan; faqat oldinga (rollback — yangi migratsiya bilan).

## 5. Monitoring
- `GET /api/v1/health` → `{db: ok, version, uptime}`
- Xatolar: Fastify logger (pino) → fayl + kritik xatolar Telegram'ga (5 daqiqada bittadan ko'p emas)
- UptimeRobot (bepul) — health endpoint har 5 daqiqada
