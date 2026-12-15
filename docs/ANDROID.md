# Android ilovalari (B59)

5 ta Android ilova (APK): **BARFF Agent, BARFF Admin, BARFF Ombor, BARFF Kuryer, SMY Control**.

## Qanday ishlaydi

Har bir ilova — **TWA** (Trusted Web Activity, Google'ning rasmiy usuli): ilova ichida
`https://diler.barff.uz/<ilova>/` Chrome dvigatelida, manzil qatorisiz, o'z ikonkasi va nomi
bilan ochiladi.

- **Saytga yangi versiya chiqsa — ilova o'zi yangilanadi.** APK qayta yig'ilmaydi va telefonga
  qayta o'rnatilmaydi (ochilganda "Yangilash" tugmasi chiqadi — B23 dagi kabi).
- APK faqat **qobiq** o'zgarsa qayta yig'iladi: nom, ikonka, paket (`android/apps.json`).
  Unda ham eski ilova ustidan o'rnatiladi (ma'lumot va login saqlanadi).
- Bildirishnomalar (push), GPS (Kuryer, Agent), kamera, chop etish — saytdagidek ishlaydi.
- Kuryer va Agent — faqat tik holatda.

Telefonda **Chrome** bo'lishi kerak (deyarli hamma Android'da bor). Chrome bo'lmasa, ilova
boshqa brauzerda ochiladi (tepada manzil ko'rinishi mumkin).

## Bir martalik sozlash (telefondan ham bo'ladi)

1. **Parol (secret) qo'shish.** GitHub'da repozitoriy → **Settings** → **Secrets and variables**
   → **Actions** → **New repository secret**:
   - Name: `ANDROID_KEYSTORE_PASSWORD`
   - Secret: kamida **16 belgili** uzun parol (harf, raqam). **Uni xavfsiz joyga yozib qo'ying**
     — yo'qotilsa, ilovalarni yangilab bo'lmaydi (faqat o'chirib qayta o'rnatish).
   - Telefonda: brauzerda github.com → menyu → "Desktop site" (Sozlamalar mobil ilovada yo'q).
2. **Kalitni yaratish va yig'ish.** **Actions** → **Android (APK)** → **Run workflow** →
   **"Imzo kalitini yaratish"** ga belgi → **Run workflow**. ~10–15 daqiqa.
   - Imzo kaliti GitHub serverida yaratiladi; repoga faqat parol bilan **shifrlangan** nusxasi
     (`android/keystore.p12.enc`) va ochiq barmoq izi (`assetlinks.json`) yoziladi.
   - Tugagach, Release o'zi ishga tushadi va APK'lar saytga chiqadi (yana ~5 daqiqa).
3. Keyingi safar `android/` yoki ikonkalar o'zgarsa — yig'ish o'zi bo'ladi; qo'lda —
   Run workflow (belgisiz).

## O'rnatish (xodim telefonida)

- Ilovani brauzerda oching → **Sozlamalar → O'rnatish** → **"Android ilovasini yuklab olish
  (APK)"**; yoki to'g'ridan-to'g'ri:
  - `https://diler.barff.uz/apk/barff-diler.apk` — Agent
  - `https://diler.barff.uz/apk/barff-admin.apk` — Admin
  - `https://diler.barff.uz/apk/barff-ombor.apk` — Ombor
  - `https://diler.barff.uz/apk/barff-kuryer.apk` — Kuryer
  - `https://diler.barff.uz/apk/barff-smy.apk` — SMY Control
- Faylni oching → **O'rnatish**. Telefon so'rasa: **"Noma'lum manbalardan o'rnatish"** ga ruxsat
  (Chrome yoki Fayllar uchun). Play Protect "noma'lum ishlab chiquvchi" desa → "Baribir o'rnatish".
- Havolani Telegram orqali ham yuborish mumkin.

## Texnik

- `android/apps.json` — ilovalar (paket, nom, yo'nalish, GPS); `android/build.mjs` — Bubblewrap
  (`@bubblewrap/core`) bilan Gradle loyihasi → `assembleRelease` → `zipalign` → `apksigner`.
- `.github/workflows/android.yml` — yig'ish, "android" release'iga yuklash, Release'ni ishga
  tushirish; `release.yml` APK'larni `web/apk/` ga qo'yadi.
- `/.well-known/assetlinks.json` → `.htaccess` orqali `/assetlinks.json` (serverdagi
  `.well-known` papkasiga tegilmaydi). Bu fayl bo'lmasa, ilovada tepada manzil qatori chiqadi.
- Versiya: `1.0.<yig'ish raqami>` — har yig'ish oldingisi ustidan o'rnatiladi.
- Play Market: xuddi shu loyihadan AAB yig'ib yuklash mumkin (Google Play Console hisobi —
  bir martalik $25, mijoz nomidan). Hozir qilinmagan.
