# Zaxira nusxa va tiklash (B20, B94)

> **B94 dan boshlab hammasi admin ilovasida:** Tizim sozlamalari → **Zaxira nusxalar**. Server har
> kuni o'zi to'liq zaxira oladi (baza + rasmlar) — cron sozlash shart emas. Shu sahifada: yuklab
> olish, kompyuter papkasiga har kuni avtomatik saqlash, kompyuterdagi fayldan qaytarish va tiklash
> (`TIKLASH` so'zi + parol; tiklashdan oldin joriy holat alohida saqlanadi). Quyidagi cPanel usuli —
> zaxira yo'li sifatida qoladi (masalan, ilova umuman ochilmasa).

Baza har kecha avtomatik zaxiralanadi. Hammasi cPanel'ning o'zida: **Cron Jobs** va **Terminal**.
Kompyuter kerak emas — telefondagi brauzerda cPanel ochiladi.

## Nima saqlanadi

| Nima | Qayerda | Qanday |
|---|---|---|
| Baza (buyurtmalar, magazinlar, to'lovlar, xodimlar, sozlamalar — hammasi) | `~/barff-diler-backups/barff-YYYYMMDD-HHMMSS.sql.gz` | `node server.js backup` — har kecha cron |
| Rasmlar (mahsulot, magazin, dalil, imzo) | `~/barff-diler-uploads/` | cPanel → **Backup** (pastda) |
| `.env` (kalitlar) | `~/barff-diler-api/.env` | Qo'lda, bir marta: telefonga/parol menejeriga ko'chirib qo'ying |

- **B104:** avtomatik zaxira kuniga bir marta, faqat tunda (Toshkent 01:00–06:59). Zaxiralar **2 kun** saqlanadi, eskisi (va uzilib qolgan `.part` fayllar) o'zi o'chadi — eng yangisi har doim qoladi. `.env` dagi `BACKUP_KEEP` (standart 2) — qo'shimcha cheklov.
- Fayl siqilgan (gzip), faqat egasi o'qiy oladi (`600`). Papka `public_html` dan tashqarida — internetdan ochilmaydi.
- Zaxira bir lahzadagi holat (tranzaksiya ichida) — yozish davom etsa ham nusxa butun bo'ladi.
- `mysqldump` kerak emas — sof JS (cPanel'da bo'lmasligi mumkin).

> **Muhim:** `LICENSE_SECRET` boshqa bo'lsa, tiklangan bazada obuna "buzilgan" deb to'xtaydi. `.env` ni ham albatta saqlang.

## 1. Cron — har kecha soat 03:00 (Toshkent)

cPanel → **Cron Jobs** → **Add New Cron Job**:

- Minute `0`, Hour `22`, Day `*`, Month `*`, Weekday `*` (server vaqti UTC bo'lsa — Toshkent 03:00; server vaqti boshqa bo'lsa soatni moslang).
- **Command:**

  ```
  cd $HOME/barff-diler-api && $HOME/nodevenv/barff-diler-api/22/bin/node server.js backup >> $HOME/barff-diler-backup.log 2>&1
  ```

☐ Cron Jobs ro'yxatida `0 22 * * *` qatori bor.
☐ Ertasi kuni File Manager → `barff-diler-backups` da `barff-...sql.gz` fayli bor, uy papkasidagi `barff-diler-backup.log` da `Zaxira tayyor`.

Qo'lda (masalan, katta o'zgarishdan oldin): cPanel → **Terminal**:

```
source ~/nodevenv/barff-diler-api/22/bin/activate && cd ~/barff-diler-api
node server.js backup
node server.js backup:list
```

## 2. Zaxirani telefonga yuklab olish (haftada bir)

Server buzilsa zaxira ham yo'qolmasligi uchun nusxa boshqa joyda ham bo'lsin:
cPanel → **File Manager** → `barff-diler-backups` → eng yangi fayl → **Download**. Google Drive / Telegram "Saqlangan xabarlar" ga yuklang.

Rasmlar uchun: cPanel → **Backup** → **Home Directory** → yuklab olish (oyida bir).

## 3. Tiklash (faqat kerak bo'lganda)

1. cPanel → **Setup Node.js App** → ilovani **Stop** qiling (tiklash paytida hech kim yozmasin).
2. cPanel → **Terminal**:

   ```
   source ~/nodevenv/barff-diler-api/22/bin/activate && cd ~/barff-diler-api
   node server.js backup:list
   node server.js restore ~/barff-diler-backups/barff-20261210-220000.sql.gz --yes
   ```

   - Tiklashdan **oldin joriy holat ham avtomatik saqlanadi** (`Joriy holat saqlandi: ...`) — xato fayl tanlansa, shu fayl bilan qaytarish mumkin.
   - Begona yoki chala (buzilgan) fayl tiklanmaydi — xato chiqadi, baza o'zgarmaydi.
   - Boshqa kompyuterdan yuklangan faylni avval File Manager → `barff-diler-backups` ga **Upload** qiling.

3. Ilovani **Start** qiling. Tekshiruv: `https://diler.barff.uz/api/v1/health` → `"db":"ok"`.
4. Agar zaxira eski versiyadan bo'lsa: `node server.js migrate` (yangi jadvallar qo'shiladi).

☐ Tiklashni **bir marta sinab ko'ring** (masalan, ishga tushirishdan oldin): zaxira oling → `restore` → ilova ishlayapti.

## Muammolar

| Xabar | Sabab / yechim |
|---|---|
| `DATABASE_URL o‘rnatilmagan` | Buyruq API papkasida emas yoki `.env` yo'q: `cd ~/barff-diler-api` |
| `Bu BARFF zaxira fayli emas` | Boshqa fayl (masalan phpMyAdmin eksporti). Faqat `barff-*.sql.gz` |
| `Zaxira fayli oxirigacha yozilmagan` | Yuklash uzilgan yoki disk to'lgan payt yozilgan. Oldingi kungi faylni oling |
| `max_allowed_packet` | Hosting chegarasi juda kichik — hostingga yozing (kamida 4 MB) |
| Tiklangandan keyin "Tizim vaqtincha ishlamayapti" | `.env` dagi `LICENSE_SECRET` zaxira olingan serverdagidan boshqa — eski `.env` ni qaytaring |
