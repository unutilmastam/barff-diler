# DEPLOY — SSH'siz avtomatik deploy (faqat cPanel, telefondan)

Hosting SSH'ni tashqi IP'lardan bloklaydi, shuning uchun GitHub serverga **ulanmaydi**. Aksincha, **server o'zi** har 5 daqiqada GitHub'dan yangi versiyani tortib oladi:

```
main'ga push → CI (lint · typecheck · test · build) yashil
  → Release: build → "deploy" branchi (faqat tayyor fayllar)
  → serverdagi Cron (har 5 daqiqa) → server-pull.sh:
       yangi commit bormi? → zaxira → migratsiya → fayllar almashtiriladi
       → Passenger restart → /api/v1/health ✓   (xato bo'lsa — eski versiya qaytariladi)
```

Hamma ish cPanel'ning o'zida: **Terminal**, **Git™ Version Control**, **Cron Jobs**, **File Manager**. SSH ilovasi, SSH kalit va GitHub Secrets **kerak emas**.

> **Telefonda qulaylik:** cPanel'ni brauzerda oching (Safari/Chrome). Terminalga matn qo'yish: maydonni bosib turing → **Paste** (yoki Terminal ichida o'ng tugma). Uzun buyruqni bitta qilib nusxalang.
> Quyida `diler.barff.uz` va home papka `~` (masalan `/home/barffuz`) deb yozilgan. Domen boshqa bo'lsa, 6-qadamdagi `DEPLOY_URL` ni qo'shing.

Har qadam oxirida ☐ — bajarganingizni belgilang.

---

## 0. Allaqachon tayyor (tekshirish)

Quyidagilar oldin qilingan bo'lishi kerak:

| Nima | Qayerda | Qiymat |
|---|---|---|
| Subdomen | cPanel → **Domains** | `diler.barff.uz`, Document Root `public_html/diler`, SSL (AutoSSL) yoqilgan |
| MySQL baza | cPanel → **MySQL® Databases** | baza + foydalanuvchi, ALL PRIVILEGES |
| Node.js ilova | cPanel → **Setup Node.js App** | root `barff-diler-api`, Node **22**, URL `diler.barff.uz/api`, startup `app.cjs`, Production |
| `.env` | `~/barff-diler-api/.env` | `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `LICENSE_SECRET`, `UPLOAD_DIR` ... |

`.env` dagi kalitlar nomini (qiymatlarisiz) ko'rish — cPanel → **Terminal**:

```bash
grep -o '^[A-Z_]*=' ~/barff-diler-api/.env
```

Kamida `NODE_ENV= APP_URL= DATABASE_URL= JWT_ACCESS_SECRET= JWT_REFRESH_SECRET= LICENSE_SECRET=` chiqishi kerak. `LICENSE_SECRET` yoki `UPLOAD_DIR` yo'q bo'lsa — bir marta qo'shing:

```bash
grep -q '^LICENSE_SECRET=' ~/barff-diler-api/.env || echo "LICENSE_SECRET=$(openssl rand -hex 32)" >> ~/barff-diler-api/.env
grep -q '^UPLOAD_DIR=' ~/barff-diler-api/.env || { mkdir -p ~/barff-diler-uploads && echo "UPLOAD_DIR=$HOME/barff-diler-uploads" >> ~/barff-diler-api/.env; }
chmod 600 ~/barff-diler-api/.env && echo "✓ .env tayyor"
```

> ⚠️ `LICENSE_SECRET` ni **hech qachon almashtirmang** — obuna yozuvi "buzilgan" deb topiladi va tizim to'xtaydi (docs/09). `.env` ni skrinshot qilmang, hech kimga yubormang.

☐ `.env` dagi kalitlar joyida.

---

## 1. GitHub'da "deploy" branchi paydo bo'lishi

`deploy` branchini GitHub Actions o'zi yaratadi — `main` ga har push'dan keyin (CI yashil bo'lgach).

1. GitHub ilovasi yoki brauzer → **unutilmastam/barff-diler** → **Actions**.
2. **CI** yashil ✓ bo'lgach **Release (deploy branch)** o'zi boshlanadi (~3 daqiqa).
3. Hali bir marta ham ishlamagan bo'lsa — qo'lda: **Actions → Release (deploy branch) → Run workflow** → **Run workflow** (ref bo'sh qoladi = `main`).
4. Tekshirish: repo sahifasida branchlar ro'yxatida **`deploy`** bor. Ichida: `web/`, `api/`, `server-pull.sh`, `RELEASE`.

☐ `deploy` branchi bor.

---

## 2. Serverga klon qilish (bir marta)

Repo ochiq (public), shuning uchun kalit yoki parol kerak emas.

### A usul — Terminal (tavsiya, bitta buyruq)

cPanel → **Terminal**:

```bash
git clone --branch deploy --single-branch --depth 1 https://github.com/unutilmastam/barff-diler.git ~/barff-diler-deploy && ls ~/barff-diler-deploy
```

Natijada `api  README.md  RELEASE  server-pull.sh  web` ko'rinadi.

### B usul — Git™ Version Control (Terminalsiz)

1. cPanel → **Git™ Version Control** → **Create**.
2. **Clone a Repository** ✓ yoqilgan.
3. **Clone URL:** `https://github.com/unutilmastam/barff-diler.git`
4. **Repository Path:** `barff-diler-deploy`
5. **Repository Name:** `barff-diler-deploy` → **Create**.
6. Ro'yxatda → **Manage** → **Checked-Out Branch:** `deploy` → **Update**.

> cPanel'dagi **"Deploy HEAD Commit"** tugmasi va `.cpanel.yml` **kerak emas** — deployni Cron'dagi skript qiladi. Bu sahifada **Update from Remote** ni bosish ham shart emas: skript o'zi yangilaydi.

☐ `~/barff-diler-deploy/server-pull.sh` bor (File Manager'da ko'rinadi).

---

## 3. Birinchi deploy (qo'lda, natijani ko'rish uchun)

cPanel → **Terminal**:

```bash
bash ~/barff-diler-deploy/server-pull.sh --force
```

Ekranda qadamlar chiqadi (1–2 daqiqa):

```
── Deploy boshlandi: 3f2a1bc (oldingi: yo‘q)
Manba commit: 9c41d0e...
Zaxira yo'q (birinchi deploy)
Migratsiya (/home/barffuz/nodevenv/barff-diler-api/22/bin/node v22.x)
API → /home/barffuz/barff-diler-api
Veb → /home/barffuz/public_html/diler
Health: https://diler.barff.uz/api/v1/health (versiya +9c41d0e)
✓ {"status":"ok","db":"ok","version":"0.0.0+9c41d0e",...}
✓ Deploy tugadi
```

`✗` bilan tugasa — pastdagi **Muammolar** jadvaliga qarang, tuzatib yana shu buyruqni bering.

☐ `✓ Deploy tugadi`.

---

## 4. Cron — har 5 daqiqada avtomatik

1. cPanel → **Cron Jobs**.
2. **Cron Email** — o'zgartirmang (buyruq hech narsa chiqarmaydi, email kelmaydi).
3. **Add New Cron Job** → **Common Settings:** `Once Per Five Minutes (*/5 * * * *)`.
4. **Command:**

   ```
   /bin/bash $HOME/barff-diler-deploy/server-pull.sh >/dev/null 2>&1
   ```

5. **Add New Cron Job**.

Yangi commit bo'lmasa skript bir soniyada jim chiqadi (log ham yozilmaydi). Bir vaqtda ikkita nusxa ishlamaydi (lock).

☐ Cron Jobs ro'yxatida `*/5 * * * *` qatori bor.

---

## 5. Birinchi administrator (bir marta)

Productionda MOCK seed taqiqlangan. cPanel → **Terminal** (Setup Node.js App sahifasidagi "Enter to the virtual environment" buyrug'i bilan bir xil):

```bash
source ~/nodevenv/barff-diler-api/22/bin/activate && cd ~/barff-diler-api
node server.js create-admin +998901234567 "Ism Familiya"
```

1. **Vaqtinchalik parol** bir marta chiqadi — yozib oling.
2. `https://diler.barff.uz/admin/` → telefon + vaqtinchalik parol → **yangi parol**.
3. Buyruq faqat faol ADMIN **yo'q** bo'lganda ishlaydi.

**SMY (VENDOR) hisobi** (SMY Control, `/smy/`, docs/09) — xuddi shunday:

```bash
node server.js vendor:create --phone +998901234567 --name "SMY TECHNOLOGY"
```

**Xodimlar** (agent, omborchi, kuryer, menejer) — endi **Admin ilovasi → Xodimlar** bo'limida qo'shiladi: admin ism, telefon va parolni o'zi kiritadi, xodim shu parol bilan o'z ilovasiga kiradi (bloklash, yangi parol ham shu yerda). Zaxira yo'l — Terminal buyrug'i (xuddi yuqoridagi papkada):

```bash
node server.js create-user --role AGENT --phone +998901234567 --name "Ism Familiya"
node server.js create-user --role WAREHOUSE --phone +998901234568 --name "Ism Familiya"
node server.js create-user --role COURIER --phone +998901234569 --name "Ism Familiya" --vehicle "Damas 01A123BC"
node server.js create-user --role MANAGER --phone +998901234570 --name "Ism Familiya"
```

- `--role`: `AGENT` (agent → `/diler/`), `WAREHOUSE` (omborchi → `/ombor/`), `COURIER` (kuryer → `/kuryer/`), `MANAGER` (menejer → `/admin/`). Katta-kichik harf farqi yo'q.
- Telefon `+998…` yoki `90 123 45 67` ko'rinishida. `--vehicle` — faqat kuryer uchun (ixtiyoriy); kuryer "Bo'sh" holatida yaratiladi.
- **Vaqtinchalik parol** bir marta chiqadi — yozib oling va xodimga bering. Birinchi kirishda xodim **yangi parol** o'rnatadi.
- Bu telefon bilan foydalanuvchi bor bo'lsa — rad etiladi, hech narsa o'zgarmaydi. Har yaratish audit jurnaliga yoziladi.
- ADMIN — faqat `create-admin`, SMY — faqat `vendor:create`.

**Oylik obuna:** birinchi ishga tushganda 30 kunlik sinov avtomatik yaratiladi; summa/muddat — SMY Control orqali. Qo'lda eslatma: `node server.js license:remind`.

☐ Admin ilovasiga kirildi.

---

## 6. Sozlamalar (ixtiyoriy)

Standart qiymatlar mos bo'lsa — hech narsa qilmang. Aks holda File Manager → home papkada `.barff-deploy/config` fayli (⚙ Settings → **Show Hidden Files** ✓):

```bash
DEPLOY_URL=https://diler.barff.uz
WEB_DIR=public_html/diler
APP_DIR=barff-diler-api
REPO_DIR=barff-diler-deploy
# Server o'z domenini ocholmasa (kamdan-kam):
# HEALTH_URL=https://diler.barff.uz/api/v1/health
```

GitHub tomonida (Settings → Secrets and variables → Actions):

| Nomi | Turi | Nima uchun |
|---|---|---|
| `YANDEX_MAPS_KEY` | Secret, ixtiyoriy | Xarita (JS API) kaliti; bo'lmasa ilova xaritasiz ishlaydi |
| `DEPLOY_URL` | Variable, ixtiyoriy | Release oxirida "serverda paydo bo'ldimi" kuzatuvi uchun |

---

## 6b. Hodim maxfiy kodi (B25) — deploy'dan keyin darhol

Production'da Agent, Omborchi va Kuryer ilovasiga yangi kirish **faqat admin bergan 5 xonali maxfiy kod bilan** (docs/16 §6). Ochiq sessiyalar ishlayveradi, lekin chiqib ketgan yoki yangi telefonga o'tgan xodim kodsiz kira olmaydi.

1. Admin → **Xodimlar**: har bir Agent / Omborchi / Kuryer kartasida "Maxfiy kod" → "Kod berish". "Kod yo'q" belgisi qolmasin.
2. Kodni xodimga ayting (faqat shu oynada ko'rinadi).

Vaqtincha o'chirish (tavsiya etilmaydi): API `.env` da `ACCESS_CODE_REQUIRED=false`.

## 6a. Bildirishnomalar va Telegram bot (B16, bir marta)

**1) Kalitlar (ixtiyoriy, #131)** — qo'yilmasa server o'zi yaratadi/hosil qiladi; qo'lda berish uchun API papkasidagi `.env` (cPanel → Setup Node.js App → Environment variables ham bo'ladi). Qiymatlarni repoga qo'ymang:

```bash
# Telegram token shifrlash kaliti (32 bayt, base64). Yaratish: openssl rand -base64 32
SETTINGS_ENCRYPTION_KEY=...
# Cron kaliti (kamida 16 belgi). Yaratish: openssl rand -hex 24
CRON_KEY=...
# Web-push (VAPID). Yaratish: Terminal → API papkasida `node server.js vapid:generate`
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:admin@barff.uz
```

So'ng Node.js ilovasini **Restart** qiling.

**2) Cron — har daqiqada** (navbatdagi xabarlar, 30/15 daqiqalik eslatmalar, qoldiq kamligi, kunlik hisobotlar). cPanel → **Cron Jobs** → **Add New Cron Job** → `Once Per Minute (* * * * *)`, Command:

```
curl -fsS -X POST -H "X-Cron-Key: CRON_KALITI" https://diler.barff.uz/api/v1/cron/tick >/dev/null 2>&1
```

(`CRON_KALITI` — `.env` dagi `CRON_KEY` qiymati.) Server o'zi ham har daqiqada ishlaydi; cron Node uxlab qolgan paytlar uchun.

> **Tezlik (B23, docs/16 R6):** shu cron API'ni har daqiqada uyg'otib turadi — Passenger Node jarayonini bo'sh turganda o'chirib qo'ymaydi, ilova ochilganda "sovuq start" (2–5 s) bo'lmaydi. Cron qo'yilmasa ilova baribir darhol ochiladi (oxirgi ma'lumot qurilma keshidan), lekin yangi ma'lumot kechroq keladi. Tekshirish: Passenger'da ilovani Restart qilib, 10 daqiqadan keyin `curl -w '%{time_total}\n' -o /dev/null -s https://diler.barff.uz/api/v1/health` — 0,5 s dan kam bo'lishi kerak.

**3) Bot** — Admin ilovasi → **Tizim sozlamalari → Telegram bot**: @BotFather'da bot yarating, tokenni qo'ying, "Ulash". Webhook va buyruqlar avtomatik o'rnatiladi. Guruhlar: "Ulash" → botni guruhga qo'shing → guruhga `/ulash BRF-XXXX` yozing.

☐ Telegram bot sahifasida holat "Ishlayapti".
☐ Cron Jobs ro'yxatida `* * * * *` qatori bor.

---

**4) Zaxira nusxa** — har kecha baza zaxirasi (cron) va tiklash: [ZAXIRA.md](ZAXIRA.md).

☐ Cron Jobs ro'yxatida `node server.js backup` qatori bor.

---

## 7. Tekshiruv va monitoring

| Manzil | Kutilgan natija |
|---|---|
| `https://diler.barff.uz/` | Portal: ilovalarga havola |
| `https://diler.barff.uz/diler/` | BARFF Diler — kirish |
| `/admin/` · `/ombor/` · `/kuryer/` | Har biri o'z kirish sahifasi |
| `/smy/` | SMY Control (portalda ko'rinmaydi) |
| `/mijoz/` · `/apply/` | 301 → `/diler/` · `/` |
| `/api/v1/health` | `{"status":"ok","db":"ok","version":"0.0.0+abc1234",...}` — `abc1234` = GitHub'dagi oxirgi `main` commit |

**Deploy holati** — Terminal:

```bash
bash ~/barff-diler-deploy/server-pull.sh --status
```

Yoki File Manager → `barff-diler-deploy.log` (home papkada) → **View**.

GitHub'da: **Actions → Release** oxirgi qadami *"Serverda paydo bo'lishini kutish"* 12 daqiqa ichida yangi versiyani ko'rsa ✓ yozadi (ko'rmasa faqat ogohlantirish — deploy baribir serverda).

**UptimeRobot** (bepul): HTTP(s) monitor → `https://diler.barff.uz/api/v1/health`, 5 daqiqa, email/Telegram.

☐ Health yashil, UptimeRobot qo'shilgan.

---

## Kundalik ish

- Claude `main` ga push qiladi → CI → Release → **≤ 5 daqiqada** serverda. Siz hech narsa qilmaysiz.
- **Avtomatik himoya:** migratsiya xato bo'lsa — ishlab turgan versiyaga tegilmaydi. Health xato bo'lsa — zaxiradan oldingi versiya tiklanadi. Xato bergan commit qayta-qayta urinilmaydi: keyingi tuzatilgan commit o'zi olinadi.
- **Qo'lda orqaga qaytarish:** GitHub → **Actions → Release (deploy branch) → Run workflow** → `ref` ga eski commit (masalan `5a9ed91`) → Run. 5 daqiqada server o'sha versiyaga o'tadi. Bazadagi migratsiyalar orqaga qaytmaydi — kerak bo'lsa yangi migratsiya bilan tuzatiladi (docs/07 §4).
- **Darhol yangilash** (5 daqiqa kutmasdan): Terminal → `bash ~/barff-diler-deploy/server-pull.sh`.
- **Serverda qo'lda o'zgartirmang:** `public_html/diler/` va `~/barff-diler-api/` ni deploy har safar almashtiradi. Saqlanadi: `.env`, `tmp/`, `uploads/`, `node_modules/`, `logs/`, `*.log`, `.htaccess` (API), `public_html/diler/api/`, `.well-known/`, `cgi-bin/`, `.user.ini`. Veb `.htaccess` dagi cPanel Passenger bloki ham saqlanadi.
- Zaxira (oxirgi ishlagan versiya): `~/.barff-deploy/backup/`.

---

## Muammolar

Log: `~/barff-diler-deploy.log` (File Manager) yoki `--status`.

| Logda | Sabab va yechim |
|---|---|
| (log bo'sh, deploy bo'lmayapti) | Cron qo'shilmagan yoki buyruqda xato (4-qadam). Terminalda `bash ~/barff-diler-deploy/server-pull.sh` ni qo'lda bering |
| `git klon emas` | 2-qadam bajarilmagan yoki boshqa papkaga klon qilingan (`REPO_DIR`, 6-qadam) |
| `git fetch xato` | Server GitHub'ga chiqolmadi (vaqtincha) — keyingi cron'da o'zi qayta urinadi. Doimiy bo'lsa hostingga: *"github.com ga chiquvchi HTTPS (443) ruxsat bering"* |
| `build to'liq emas` | Release workflow xato bergan — GitHub Actions'ga qarang |
| `barff-diler-api yo'q` / `.env yo'q` | 0-qadam |
| `node topilmadi` / `kamida 20 kerak` | Setup Node.js App → Node.js version **22** |
| `migratsiya xato` + `Access denied for user` | `.env` dagi `DATABASE_URL` (foydalanuvchi/parol/baza) yoki bazaga ALL PRIVILEGES berilmagan |
| `PUBLIC_KEY_RETRIEVAL` / `caching_sha2_password` | Hostingga: *"MySQL foydalanuvchisi uchun `mysql_native_password` ni yoqing"* (SAVOLLAR #17) |
| `Muhit o'zgaruvchilari noto'g'ri` | `.env` formati — 0-qadam |
| `health javob bermadi` → `↺ Eski versiya tiklandi` | `~/barff-diler-api/stderr.log` ni File Manager'da oching. Setup Node.js App → **Restart**. Tuzatilgach: `server-pull.sh --force` |
| `health ...` lekin brauzerda `/api/v1/health` ishlaydi | Server o'z domenini ocholmayapti → 6-qadam, `HEALTH_URL` |
| `⚠ veb sahifalar: /diler/=404` | Subdomen Document Root `public_html/diler` emas (0-qadam) yoki `WEB_DIR` |
| `Deploy to'xtadi ... --force` | Shu commit xato berdi; keyingi commit avtomatik olinadi yoki tuzatib `--force` |
| `eskirgan lock olib tashlandi` | Oldingi ishga tushish uzilgan (server qayta yuklangan) — normal, o'zi tuzaladi |
| Brauzerda eski versiya | PWA o'zi yangilanadi; darhol kerak bo'lsa — ilovani yopib qayta oching |

---

## Ilova: SSH deploy (ixtiyoriy, eski usul)

Agar keyinchalik hosting GitHub IP'lariga SSH'ni ochsa, eski "push" usuli ham ishlaydi (`.github/workflows/deploy.yml` + `scripts/deploy-remote.sh`: rsync + SSH). Standart holatda **o'chiq**.

1. Serverda parolsiz kalit (Terminal):
   ```bash
   mkdir -p ~/.ssh && chmod 700 ~/.ssh
   ssh-keygen -t ed25519 -N "" -C github-deploy -f ~/.ssh/github_deploy
   cat ~/.ssh/github_deploy.pub >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys
   cat ~/.ssh/github_deploy   # → SSH_PRIVATE_KEY, keyin: rm ~/.ssh/github_deploy
   ```
2. GitHub → Settings → Secrets and variables → Actions → **Secrets:** `SSH_HOST`, `SSH_PORT` (bo'sh = 22), `SSH_USER`, `SSH_PRIVATE_KEY`, `CPANEL_HOME` (masalan `/home/barffuz`), ixtiyoriy `SSH_KNOWN_HOSTS` (`ssh-keyscan -p PORT HOST`). Serverda `rsync` bo'lishi shart.
3. Qo'lda: **Actions → Deploy (SSH, ixtiyoriy) → Run workflow** (`main`).
4. Avtomatik qilish: **Variables** → `DEPLOY_MODE` = `ssh`. Bunda Cron'dagi pull deployni o'chiring (Cron Jobs → Delete) — ikkalasi birga ishlamasin.
