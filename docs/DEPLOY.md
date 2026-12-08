# DEPLOY — cPanel'ga birinchi o'rnatish (telefondan)

Bu yo'riqnoma **bir marta** bajariladi. Keyin har bir `main` ga kelgan o'zgarish **o'zi** serverga chiqadi:

```
main'ga push → CI (lint · typecheck · test · build) yashil → Deploy:
  API → staging papka → migratsiya → API almashtiriladi → Passenger restart → /api/v1/health ✓
  → portal + 4 ilova → public_html/diler → sahifalar tekshiruvi ✓
```

Istalgan qadam xato bo'lsa — GitHub'da **qizil ✗** va emailga xabar keladi. Migratsiya xato bo'lsa, ishlab turgan versiyaga tegilmaydi.

> **Telefonda qulaylik:** cPanel va GitHub sozlamalarini brauzerda oching (Safari/Chrome). GitHub ilovasida *Settings* yo'q — brauzerda ⋯ → **"Kompyuter versiyasi" / "Request Desktop Website"** ni yoqing.
> Quyida `diler.barff.uz` deb yozilgan — domen hali tasdiqlanmagan (SAVOLLAR #11). Boshqa domen bo'lsa, hamma joyda o'shani yozing va 7-qadamdagi `DEPLOY_URL` ni qo'shing.

Har bir qadam oxirida ☐ belgisi bor — bajarganingizni shu yerda kuzating.

---

## 1. Subdomen va SSL

1. cPanel → **Domains** (Domenlar) → **Create A New Domain**.
2. Domain: `diler.barff.uz`
3. **"Share document root"** belgisini **olib tashlang**.
4. Document Root: `public_html/diler` → **Submit**.
5. cPanel → **SSL/TLS Status** → `diler.barff.uz` ni belgilang → **Run AutoSSL**. 5–15 daqiqada yashil qulf paydo bo'ladi.

☐ `https://diler.barff.uz` ochiladi (hozircha bo'sh sahifa yoki 403 — normal).

---

## 2. MySQL baza

1. cPanel → **MySQL® Database Wizard**.
2. **Database name:** `diler` → Next. cPanel oldiga prefiks qo'shadi: masalan `barffuz_diler` — **to'liq nomni yozib oling**.
3. **Username:** `diler`. Bu ham prefiks bilan saqlanadi, masalan `barffuz_diler`.
4. **Password:** **Password Generator** → faqat harf va raqamdan iborat parol oling (`@ : / # %` belgilari bo'lmasin — aks holda `DATABASE_URL` buziladi) → yozib oling → Create User.
5. **ALL PRIVILEGES** → Next.

☐ Sizda 3 ta qiymat bor: baza nomi, foydalanuvchi, parol.

> Agar keyin deploy logida `PUBLIC_KEY_RETRIEVAL` yoki `caching_sha2_password` xatosi chiqsa — hosting (hostmaster.uz) qo'llab-quvvatlashiga yozing: *"MySQL foydalanuvchisi `barffuz_diler` uchun `mysql_native_password` plaginini yoqib bering"* (SAVOLLAR #17).

---

## 3. SSH va Terminal

1. cPanel → **Terminal**. Ochilsa — keyingi qadamlarga o'ting. Yo'q bo'lsa, hostingdan **"SSH (shell) access"** ni yoqishni so'rang.
2. Hostingdan yoki cPanel o'ng panelidan quyidagilarni yozib oling:
   - **Server nomi (SSH_HOST):** masalan `s12.hostmaster.uz`. *General Information → Server Name* yoki hosting xati.
   - **SSH porti (SSH_PORT):** odatda `22`, ba'zi hostinglarda boshqa.
   - **Foydalanuvchi (SSH_USER):** cPanel login nomi, masalan `barffuz`.
   - **Home papka (CPANEL_HOME):** *General Information → Home Directory*, masalan `/home/barffuz`.

☐ Terminal ochiladi, 4 ta qiymat yozilgan.

---

## 4. Node.js ilova (API)

1. cPanel → **Setup Node.js App** → **+ Create Application**.
2. To'ldiring:

   | Maydon | Qiymat |
   |---|---|
   | Node.js version | **22.x** (bo'lmasa — eng yuqori 20.x) |
   | Application mode | **Production** |
   | Application root | `barff-diler-api` |
   | Application URL | `diler.barff.uz` / `api` |
   | Application startup file | `app.cjs` |
   | Passenger log file | `/home/barffuz/barff-diler-api/stderr.log` (o'z home papkangiz) |

3. **Create**. "Run NPM Install" ni **bosmang** — kerak emas (API bitta fayl, kutubxonalar ichida).
4. Sahifa tepasidagi **"Enter to the virtual environment"** buyrug'ini nusxalab oling. U taxminan shunday: `source /home/barffuz/nodevenv/barff-diler-api/22/bin/activate && cd /home/barffuz/barff-diler-api`.
5. *Environment variables* bo'limiga hech narsa qo'shmang — sozlamalar keyingi qadamdagi `.env` faylida turadi.

☐ Ilova ro'yxatda ko'rinadi (hozircha xato ko'rsatishi normal — kod hali yuklanmagan).

---

## 5. Maxfiy sozlamalar (`.env`)

cPanel → **Terminal**. Quyidagi blokni **to'liq** nusxalab qo'ying va **Enter** bosing. JWT kalitlari avtomatik yaratiladi:

```bash
cd ~/barff-diler-api && umask 077 && mkdir -p ~/barff-diler-uploads && cat > .env <<EOF
NODE_ENV=production
APP_URL=https://diler.barff.uz
DATABASE_URL=mysql://FOYDALANUVCHI:PAROL@localhost:3306/BAZA
JWT_ACCESS_SECRET=$(openssl rand -hex 32)
JWT_REFRESH_SECRET=$(openssl rand -hex 32)
LICENSE_SECRET=$(openssl rand -hex 32)
LOG_LEVEL=info
TRUST_PROXY=true
DOCS_ENABLED=false
UPLOAD_DIR=$HOME/barff-diler-uploads
EOF
chmod 600 .env && echo "✓ .env yaratildi"
```

`UPLOAD_DIR` — yuklangan mahsulot rasmlari. Papka ilova va veb papkasidan **tashqarida** bo'lishi kerak, aks holda deploy rasmlarni o'chiradi. Agar `.env` allaqachon yaratilgan bo'lsa, bu qatorni qo'shing:

```bash
mkdir -p ~/barff-diler-uploads && echo "UPLOAD_DIR=$HOME/barff-diler-uploads" >> ~/barff-diler-api/.env
```

Qator bo'lmasa ham API ishlaydi: shu standart papka ishlatiladi va logda ogohlantirish chiqadi.

`LICENSE_SECRET` — oylik obuna yozuvining imzo kaliti (docs/09). Agar `.env` B07 dan oldin yaratilgan bo'lsa, bu qatorni qo'shing (bir marta!):

```bash
grep -q '^LICENSE_SECRET=' ~/barff-diler-api/.env || echo "LICENSE_SECRET=$(openssl rand -hex 32)" >> ~/barff-diler-api/.env
```

> ⚠️ `LICENSE_SECRET` ni **hech qachon almashtirmang**: almashtirilsa, obuna yozuvi "buzilgan" deb topiladi va tizim to'xtaydi (faqat SMY qayta uzaytirib tiklaydi). Qatorsiz API productionda ishga tushmaydi.

Ixtiyoriy — SMY (ITcoDe) Telegram xabarlari (muddat tugadi, to'xtadi, buzilish): `VENDOR_BOT_TOKEN=...` va `VENDOR_TELEGRAM_CHAT_ID=...` qatorlari. Bo'lmasa xabarlar faqat logga yoziladi.

Keyin `DATABASE_URL` qatoriga 2-qadamdagi qiymatlarni yozing:

1. cPanel → **File Manager** → ⚙ **Settings** → **Show Hidden Files (dotfiles)** ✓.
2. `barff-diler-api/.env` → **Edit**.
3. `FOYDALANUVCHI`, `PAROL`, `BAZA` o'rniga o'z qiymatlaringizni yozing. Masalan: `mysql://barffuz_diler:Xk29fLq8@localhost:3306/barffuz_diler`.
4. **Save Changes**.

> ⚠️ `.env` ni hech kimga yubormang, skrinshot qilmang, GitHub'ga qo'ymang. JWT kalitlarini almashtirsangiz, hamma foydalanuvchi qayta kirishi kerak bo'ladi — boshqa zarari yo'q.

☐ `.env` bor, `DATABASE_URL` to'ldirilgan.

---

## 6. GitHub uchun SSH kalit

Terminalga quyidagini qo'ying:

```bash
mkdir -p ~/.ssh && chmod 700 ~/.ssh
ssh-keygen -t ed25519 -N "" -C github-deploy -f ~/.ssh/github_deploy
cat ~/.ssh/github_deploy.pub >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys
echo "----- YOPIQ KALIT (GitHub'ga) -----"; cat ~/.ssh/github_deploy
```

1. Ekranda chiqqan `-----BEGIN OPENSSH PRIVATE KEY-----` dan `-----END OPENSSH PRIVATE KEY-----` gacha **barcha qatorlarni** (shu ikki qator ham) nusxalang — bu **SSH_PRIVATE_KEY**.
2. GitHub'ga qo'shib bo'lgach (7-qadam), yopiq kalitni serverdan o'chiring:
   ```bash
   rm ~/.ssh/github_deploy
   ```
3. Ixtiyoriy, lekin tavsiya etiladi (**SSH_KNOWN_HOSTS**). Server "barmoq izini" oling (`HOST` va `PORT` ni 3-qadamdagi qiymatlar bilan almashtiring):
   ```bash
   ssh-keyscan -p PORT HOST 2>/dev/null
   ```
   Chiqqan qatorlarning hammasini nusxalang.

> cPanel → **SSH Access → Manage SSH Keys** orqali ham bo'ladi. Lekin u kalitga parol qo'yishni talab qilishi mumkin, deploy esa **parolsiz** kalit bilan ishlaydi. Shuning uchun Terminal usuli ishonchliroq. UI orqali qilsangiz, kalitni **Authorize** qilishni unutmang.

☐ Yopiq kalit nusxalangan.

---

## 7. GitHub Secrets

Brauzerda (kompyuter versiyasi): **github.com/unutilmastam/barff-diler** → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.

| Name | Secret (qiymat) | Majburiy |
|---|---|---|
| `SSH_HOST` | server nomi (3-qadam) | ✓ |
| `SSH_PORT` | port, masalan `22` | bo'sh bo'lsa 22 |
| `SSH_USER` | cPanel login | ✓ |
| `SSH_PRIVATE_KEY` | 6-qadamdagi yopiq kalit (to'liq) | ✓ |
| `CPANEL_HOME` | home papka, masalan `/home/barffuz` | ✓ |
| `SSH_KNOWN_HOSTS` | 6-qadam, 3-band natijasi | tavsiya |

Faqat standart yo'llar o'zgargan bo'lsa — **Variables** yorlig'i → **New repository variable**:

| Name | Standart qiymat |
|---|---|
| `DEPLOY_URL` | `https://diler.barff.uz` |
| `WEB_DIR` | `public_html/diler` |
| `API_DIR` | `barff-diler-api` |

☐ Kamida 4 ta majburiy secret qo'shilgan.

---

## 8. Birinchi deploy

Avtomatik deploy faqat `main` tarmog'ida ishlaydi (`deploy.yml` ham `main` da bo'lishi shart).

> GitHub Secrets (7-qadam) hali **umuman qo'shilmagan** bo'lsa, Deploy xatosiz o'tkazib yuboriladi: **Server sozlanganmi?** yashil, **cPanel'ga deploy** kulrang (skipped). Bu normal — kod GitHub'da yig'ilaveradi. Secrets qo'shilgach, keyingi push'da (yoki **Run workflow** bilan) deploy o'zi ishlaydi.

1. GitHub → **Pull requests** → Claude tarmog'idan (`claude/...`) `main` ga PR → **Merge**.
   Yoki Claude'ga yozing: *"main ga PR och"*.
2. **Actions** yorlig'i → avval **CI**, u yashil bo'lgach **Deploy** o'zi boshlanadi (jami ~5 daqiqa).
3. Qo'lda ishga tushirish: **Actions → Deploy → Run workflow** → Branch: `main` → **Run workflow**.

Deploy ichida tartib bilan quyidagilar yashil bo'ladi:

- **Secrets tekshiruvi**
- **SSH sozlash**
- **API — migratsiya, almashtirish, restart**
- **API health tekshiruvi**
- **Veb → public_html**
- **Veb tekshiruvi**

☐ Deploy yashil ✓.

---

## 9. Birinchi administrator

Productionda MOCK seed taqiqlangan. Birinchi ADMIN qo'lda yaratiladi. Terminalda:

```bash
# 4-qadamdagi "Enter to the virtual environment" buyrug'i:
source ~/nodevenv/barff-diler-api/22/bin/activate && cd ~/barff-diler-api
node server.js create-admin +998901234567 "Ism Familiya"
```

1. Ekranda **vaqtinchalik parol** chiqadi — yozib oling, u qayta ko'rsatilmaydi.
2. `https://diler.barff.uz/admin/` → telefon + vaqtinchalik parol → tizim **yangi parol** so'raydi.
3. Qolgan xodimlarni Admin ilovasidan qo'shasiz (keyingi bosqichlarda).

Buyruq faqat tizimda faol ADMIN **yo'q** bo'lganda ishlaydi.

☐ Admin ilovasiga kirildi.

### SMY (VENDOR) hisobi — v2, docs/09

SMY Control ilovasi (`/smy/`, portalda ko'rinmaydi) uchun yagona VENDOR hisobi ham faqat terminalda yaratiladi:

```bash
node server.js vendor:create --phone +998901234567 [--name "SMY TECHNOLOGY"]
```

Vaqtinchalik parol bir marta chiqadi; birinchi kirishda yangi parol so'raladi. Faol VENDOR bo'lsa yoki telefon band bo'lsa buyruq rad etadi.

### Oylik obuna (B07, docs/09)

- Birinchi ishga tushganda obuna yozuvi avtomatik yaratiladi: **30 kun** sinov muddati (summa 0). Summa, tarif va muddatni SMY Control → Boshqaruv / Uzaytirish orqali qo'ying.
- Eslatmalar (7/3/1 kun qolganda, muddat tugaganda, to'xtaganda) — API o'zi soatiga bir marta tekshiradi. Qo'lda: `node server.js license:remind`.

---

## 10. Tekshiruv va monitoring

| Manzil | Kutilgan natija |
|---|---|
| `https://diler.barff.uz/` | Portal: 4 ilovaga havola |
| `https://diler.barff.uz/diler/` | BARFF Diler — kirish sahifasi |
| `https://diler.barff.uz/admin/` · `/ombor/` · `/kuryer/` | Har biri o'z kirish sahifasi |
| `https://diler.barff.uz/smy/` | SMY Control (portalda ko'rinmaydi, faqat VENDOR) |
| `https://diler.barff.uz/mijoz/` · `/apply/` | 301 → `/diler/` · `/` (v2 da bekor qilingan) |
| `https://diler.barff.uz/api/v1/health` | `{"status":"ok","db":"ok","version":"0.0.0+abc1234",...}` |

**UptimeRobot** (bepul, ilovasi bor):

1. **+ New monitor** → HTTP(s).
2. URL: `https://diler.barff.uz/api/v1/health`.
3. Interval: 5 daqiqa.
4. Alert: email yoki Telegram.

☐ UptimeRobot yashil.

---

## Muammolar

| Deploy logida / ekranda | Sabab va yechim |
|---|---|
| `GitHub Secrets yetishmaydi: ...` | 7-qadam — nomlarni katta harf bilan, aynan shunday yozing |
| `ga ulanib bo'lmadi (SSH_HOST/SSH_PORT?)` | Host/port noto'g'ri yoki hosting GitHub IP'larini bloklaydi → hostingga yozing |
| `Permission denied (publickey)` | Kalit to'liq nusxalanmagan (BEGIN/END qatorlari bilan) yoki `authorized_keys` ga qo'shilmagan — 6-qadam |
| `Host key verification failed` | `SSH_KNOWN_HOSTS` eskirgan — 6-qadam, 3-band, qayta oling |
| `serverda rsync yo'q` | Hostingdan `rsync` ni so'rang |
| `barff-diler-api yo'q` | 4-qadam bajarilmagan yoki Application root boshqacha (`API_DIR` variable) |
| `.env yo'q` | 5-qadam |
| `node topilmadi` / `kamida 20 kerak` | Setup Node.js App → versiyani 22 (yoki 20) qiling |
| `Muhit o'zgaruvchilari noto'g'ri: DATABASE_URL ...` | `.env` dagi `DATABASE_URL` formati (5-qadam) |
| `Access denied for user` | Baza foydalanuvchi/parol noto'g'ri yoki bazaga ruxsat berilmagan (2-qadam, ALL PRIVILEGES) |
| `PUBLIC_KEY_RETRIEVAL` | 2-qadam ostidagi eslatma |
| `API health muvaffaqiyatsiz` | `~/barff-diler-api/stderr.log` ni File Manager'da oching; Setup Node.js App → **Restart** |
| `Veb tekshiruvi muvaffaqiyatsiz` (404/403) | Subdomen Document Root `public_html/diler` emas (1-qadam) yoki `WEB_DIR` variable |
| Brauzerda eski versiya | Ilova o'zi yangilanadi; darhol kerak bo'lsa — sahifani yopib qayta oching |

## Kundalik ish

- Claude `main` ga PR ochadi → siz **Merge** qilasiz → 5 daqiqada serverda.
- **Orqaga qaytarish:** GitHub'da PR → **Revert** → Merge. Bazadagi migratsiyalar orqaga qaytmaydi — kerak bo'lsa yangi migratsiya bilan tuzatiladi (docs/07 §4).
- **Serverda qo'lda o'zgartirmang:** `public_html/diler/` va `barff-diler-api/` ni deploy har safar almashtiradi. Faqat `.env`, `tmp/`, loglar va `public_html/diler/api/` saqlanadi.
- **Staging** (`test-diler.barff.uz`, `dev` tarmog'i) — hozircha yo'q, SAVOLLAR #24.
