# 16 — Mijoz qo'shimcha talablari (2026-12-13)

**Manba:** mijoz (BARFF) matni va 3 ta namuna rasm (`docs/design-refs/`).
**Ustunlik:** bu hujjat `docs/00` dan keyingi eng yangi qaror. Zid bo'lsa — shu hujjat ustun; `docs/00` keyingi bosqichda yangilanadi.
**Qoida:** bu hujjat faqat talab va rejani beradi. Kod shu hujjat asosida **bosqich-bosqich** (`ROADMAP.md` dagi bosqich tasdiqlangach) yoziladi. Hozir hech qanday bosqich boshlanmaydi.

Belgilar: **[T]** — mijoz aytgan talab · **[Tahlil]** — mening tahlilim · **[Qaror]** — xavfsiz default (SAVOLLAR da tasdiq kutilmoqda).

---

## 0. Qisqa xulosa

1. Dizayn to'liq qayta: yangi ranglar, yangi SVG ikonkalar, shisha effekt yo'q, "qimmat zamonaviy ilova" darajasi.
2. Tezlik: ilova va menyular birinchi, ikkinchi, qayta kirishda sekin ochiladi — tuzatish.
3. Xarita: yozuvlar tozalansin, sputnik/gibrid rejimda ko'cha va uy nomlari chiqsin, xarita tema ilova temasiga bog'liq bo'lmasin.
4. Bildirishnomalar: tepadan tushadi, ovozli signal bilan keladi, surib yopiladi.
5. Ikki barmoq bilan kattalashtirish faqat xaritada (va chekda) ishlasin.
6. Hodim ilovalariga birinchi kirishda admin bergan 5 xonali maxfiy kod; 3 marta xato — blok, admin ochadi.
7. Hodim va admin profilida rasm; admin o'z profilini (ism, telefon, parol) tahrirlaydi.
8. Yandex Navigator to'g'ridan-to'g'ri ochiladi; o'rnatilmagan bo'lsa o'rnatish so'raladi.
9. Kuryer ilovasi faqat telefon uchun; yuqorida sariq karta, Ish/Dam tugmasi.
10. Telegram: bitta umumiy bot; har bir hodim turi uchun alohida maxfiy kalit; telefon raqami moslashmasa bot rad etadi; admin uchun alohida kalit.

---

### 0a. Mavjud holat (origin/main, `bfdbe6a` — "Mijoz izohlari")

Quyidagilar allaqachon bajarilgan yoki qisman bajarilgan. Qayta qilinmaydi, faqat to'ldiriladi:
- **R12 (Yandex yozuvi):** matn yashirilgan, logotip va "Shartlar" kichraytirilgan (SAVOLLAR 133). R12 qarori shu bilan mos.
- **R14 (sputnik):** Sxema / Gibrid / Sputnik almashtirgich qo'shilgan. Yorliqlar sputnikda chiqishi hali tekshirilmagan.
- **R22 (Ish/Dam):** "Ishdaman yashil / Dam qizil" bor. Sariq karta, avatar va telefon-only tuzilish qolgan.
- **Telegram:** bot alohida menyu bandi sifatida qo'shilgan. Rol kalitlari (R23–R27) hali yo'q.
- **Push:** VAPID kalitlari avtomatik (bazada, shifrlangan).
- **Geokoder:** OSM Nominatim zaxira qilingan. "Pin turgan joy manzilini olish" bor.
- **Admin chap menyu** fixed; iPhone status bar ostida yashil chiziq. **B33: bekor qilindi** (mijoz: tepadagi parda olib tashlansin, SAVOLLAR 170).

## 1. Dizayn (R1–R5)

> **2026-12-14:** mijoz to'liq master dizayn hujjatini berdi — aniq ranglar, tipografiya, komponentlar: **`docs/17-DIZAYN-V5.md`**. Dizayn bo'yicha shu hujjat ustun; quyidagi R1–R5 uning qisqa mazmuni. SAVOLLAR 134 hal qilindi.

**R1. [T]** Ilova "musir" ko'rinmasin. Yashil va o'tkir (ko'zni og'ritadigan) ranglar olib tashlanadi. Ranglar **faqat** `design/tokens.css` da; kodda qattiq rang yo'q (CLAUDE.md, qoida 9).

**R2. [T]** Shisha yaltiroq (glass) effekt va "yaltiroq" tugmalar yo'q. Yuzalar tekis, yumshoq soyali bo'lsin.

**R3. [T]** Barcha ikonkalar yangi, SVG, bir xil uslub va qalinlikda. Multfilm uslubi yo'q. Manba: `lucide-react` + `design/icons/` (CLAUDE.md, qoida 8). PNG ikonka taqiqlangan.

**R4. [T]** "Eng qimmat zamonaviy ilovalar" darajasi: tipografiya, bo'shliq, nozik mikro-animatsiya (Motion). `prefers-reduced-motion` ni hurmat qiladi.

**R5. [T]** Namuna rasmlar (`docs/design-refs/`):
- `01-kuryer-yorug.png` — yorug' mavzu, kuryer bosh ekrani
- `02-kuryer-qorongu.png` — qorong'u mavzu, o'sha ekran
- `03-admin-dashboard-qorongu.png` — admin boshqaruv paneli (desktop)

**[Tahlil]** Namunalarni **nusxa** emas, **yo'nalish** deb olish kerak. Ularda quyidagilar bor, ular ishlab chiqarishga kirmaydi:
- `$` belgisi, "Azizbek Karimov", "Olma sharbati" va hokazo — **MOCK**. Ilovada so'm ishlatiladi (`1 250 000 so'm`, CLAUDE.md qoida 6), ism va ma'lumot haqiqiy/seed.
- Namunadagi 3D bino fotosi va 3D kuryer illyustratsiyasi raster (PNG). Ikonka sifatida ruxsat yo'q; brend aktivi sifatida faqat `assets/brand/` dagi logo ishlatiladi.
- "Ishlab chiqarish", "Xomashyo nazorati", "Filiallar" bo'limlari hujjatlarda yo'q — v2 doirasiga kiradimi, tekshirilsin (SAVOLLAR 142).
- Namunalar ko'k palitrada. Mijoz esa "boshqa ranglar" dedi. **[Qaror]** Ko'k asosli, neytral oq/qorong'i sirt, bitta aksent rang; yakuniy palitra mijoz tasdig'idan keyin (SAVOLLAR 134).

---

## 2. Tezlik va yuklanish (R6–R8)

**R6. [T]** `diler.barff.uz/admin` va boshqa ilovalar birinchi kirishda qotib qoladi; har bir menyuga birinchi marta kirganda yana qotadi; ikkinchi marta tez ochiladi; ilovani yopib qayta kirilsa, yana sekin.

**[Tahlil]** Ehtimoliy sabablar (o'lchash kerak):
- (a) cPanel Passenger Node ilovasi bo'sh turganda uxlaydi → birinchi so'rov "sovuq start" bilan sekin. API tomonida health ping kerak bo'lishi mumkin.
- (b) Har bir menyu alohida JS chunk yuklaydi va ma'lumot har safar API dan qayta olinadi.
- (c) Service worker app shell ni keshlamaydi yoki yangi versiyada keshni tashlaydi → yopib ochilganda hammasi qaytadan tarmoqdan.
- (d) Ilova ochilganda oq ekran + skeleton kechikishi.

**[Qaror]** Yechim: (1) app shell service worker da precache; (2) TanStack Query ma'lumotlarini IndexedDB ga saqlash (persist) — ikkinchi kirish darhol, fonda yangilanadi; (3) menyu chunklarini idle paytda oldindan yuklash (prefetch); (4) API uchun sovuq start o'lchovi va kerak bo'lsa ping; (5) bundle ≤ 180 KB gzip (docs/15 §C). Qabul mezoni: ilova kirishi va menyu o'tishi — keshdan **≤ 300 ms**, sovuq holatda skeleton ko'rinadi.

**R7. [T]** Ekran tepasidagi oq, xiralashib borayotgan parda olib tashlansin. Sahifa nomi (masalan "Xush kelibsiz, admin" yoki "Sozlamalar") tepada aniq ko'rinsin.

**[Tahlil]** Bu sticky header ustidagi `backdrop-blur` + gradient qatlami. R2 (shisha yo'q) bilan birga yo'qoladi. Header oddiy, to'liq rangli, `safe-area-inset-top` ni hisobga oladi.

**R8. [T]** Ikki barmoq bilan kattalashtirish (pinch-zoom) faqat xarita ustida ishlasin. Ilovaning qolgan qismida (matn, tugma, cheklar) o'chsin.

**[Tahlil]** iOS Safari `user-scalable=no` ni e'tiborsiz qoldiradi (iOS 10+). To'g'ri usul:
- ilova qobig'ida `touch-action: manipulation`; xarita konteynerida `touch-action: none` (yoki xarita o'z gesture'ini boshqaradi);
- qobiq darajasida `gesturestart`/`gesturechange` ni `preventDefault` qilish, lekin xarita ichidagi hodisalarni o'tkazish.

**Ogohlantirish:** matnni kattalashtirishni o'chirish WCAG 1.4.4 ga zid (kontrast/kattalashtirish talabi). Mijoz aniq so'radi — amalga oshiriladi, lekin matn o'lchami tizim sozlamasi bilan o'zgarishi saqlanadi (SAVOLLAR 136).

---

## 3. Bildirishnomalar (R9–R10)

**R9. [T]** Bildirishnoma ilova ichida **tepadan** tushib chiqadi. Pastga surilganda yo'qolmaydi. 3 soniyadan keyin o'zi yo'qoladi yoki barmoq bilan yon tomonga (chapga) surib yopiladi.

**[Tahlil]** Pastga surish ekranni scroll qiladi, shuning uchun u yopish imo-ishorasi sifatida ishlatilmaydi. Chapga surish (gorizontal swipe) mijoz so'zlariga mos. "Chapdan" yoki "o'ngga" aniq emas (SAVOLLAR 137).

**R10. [T]** Yangi bildirishnoma ovozli signal bilan kelsin.

**[Tahlil]** iOS da ilova ichidagi ovoz faqat foydalanuvchi bir marta bosgandan keyin ishlaydi (`AudioContext`, docs/08 §ovoz — allaqachon yozilgan). Ilova yopiq bo'lsa, ovozni iOS tizimi push bildirishnoma bilan chaladi (iOS 16.4+, o'rnatilgan PWA). Ovoz fayli mijoz tomonidan tanlanadi (SAVOLLAR 138).

---

## 4. Xarita (R11–R14, R20)

**R11. [T]** Xaritadagi barcha yozuvlar olib tashlansin, xarita toza bo'lsin.

**R12. [T]** Pastdagi "Yandex ilovasi" ga oid yozuvlar ham olib tashlansin.

**[Tahlil — muhim]** R12 Yandex xizmat shartlariga zid. Yandex Maps API xaritada **Yandex logotipi va huquq egasi yozuvini** majburiy ko'rsatishni talab qiladi. Bu yozuvni yashirish ilova Yandex kalitini bloklashi mumkin. **[Qaror]** Logotip va yozuv saqlanadi, lekin eng kichik, xiralashtirilgan ko'rinishda; boshqa hamma yozuv (shahar nomi, POI, transport) yo'qoladi. Mijozga shu cheklov tushuntiriladi (SAVOLLAR 135).

**R13. [T]** Ilova qorong'u rejimda bo'lsa ham xarita **oq (yorug')** rejimda qolsin.

**[Tahlil]** Xarita temasi ilova temasidan mustaqil bo'lsin: `YMap` ning o'z `theme` parametri, ilova `prefers-color-scheme` ga bog'lanmaydi. Qoida: xarita har doim yorug' tema.

**R14. [T]** Sputnik (yo'ldosh) rejimida uy va ko'cha nomlari, raqamlar va sariq yo'llar chiqsin. Hozir faqat binolar va yo'llarning shakli ko'rinadi.

**[Tahlil]** Yandex sputnik qatlami odatda yorliqsiz. Yechim — "gibrid" (sputnik + yorliqlar) qatlamini ulash. **Tekshiruv kerak:** Denov shahrida uy raqamlari Yandex da qanchalik to'liq — agar raqamlar bo'lmasa, mijozga bu haqda aniq aytiladi. Yandex JS API v3 dagi aniq qatlam nomlari amalga oshirishda hujjatdan tekshirilsin (bu hujjatda taxmin qilinmagan).

**R20. [T]** Agent va kuryer "Yo'l" tugmasini bosganda brauzerda xarita ochilmasin; to'g'ridan-to'g'ri Yandex Navigator ochilsin. Navigator o'rnatilmagan bo'lsa, o'rnatish **majburiy so'ralsin**.

**[Tahlil]** docs/08 da hozir "1.5 s dan keyin yandex.uz (Safari) ga o'tish" yozilgan — **R20 shuni almashtiradi** (brauzer xaritasi yo'q).
- Chuqur havola: `yandexnavi://build_route_on_map?lat_to=…&lon_to=…` (docs/01 da bor). Foydalanuvchi bosishi (user gesture) bilan ishlaydi.
- Ilova o'rnatilmagan bo'lsa, iOS da buni **ishonchli aniqlash qiyin** (fallback taymeri taxminiy). **[Qaror]** Bosilganda avval navigator havolasi ochiladi; sahifa fokusini yo'qotmasa (1.5 s), o'rnatish modal oynasi chiqadi (App Store / Google Play havolasi). Modal ochiq qolguncha yo'l tugmasi yana shu modalni ochadi. Blok qilmaslik (boshqa funksiyalar ishlaydi) — SAVOLLAR 139.

**R11–R14 qabul mezoni:** sputnik + gibrid + sxema rejimlari, xarita oq tema, Yandex logotipi ko'rinadi, pinch-zoom faqat xarita ustida.

---

## 5. Profil va rasm (R15–R16)

**R15. [T]** Hodim (agent, kuryer, ombor) rasmi yuklanganda admin ro'yxatida ham, hodimning o'z ilovasida ham shu rasm ko'rinsin.

**[Tahlil]** Rasm serverda `UPLOAD_DIR` da saqlanadi (docs/07). Yuklashdan oldin mijoz tomonida kvadrat kesish va 256 px gacha siqish; hajm ≤ 300 KB; faqat JPEG/PNG/WEBP; serverda MIME ni "magic bytes" bo'yicha tekshirish (kengaytmaga ishonilmaydi). Rasm URL i foydalanuvchi profilida saqlanadi, hamma joyda bir xil `Avatar` komponenti.

**R16. [T]** Admin o'z profilini o'zgartira olsin: ism, telefon, parol, rasm.

**[Tahlil]** Parol o'zgartirishda joriy parol so'raladi. Telefon o'zgarganda Telegram bog'lanishi (R25) qayta tekshiriladi. Admin faqat o'z profilini tahrirlaydi (serverda RBAC).

---

## 6. Hodim ilovasiga birinchi kirish: maxfiy kod (R17–R19)

**R17. [T]** Ombor, kuryer va agent ilovasiga birinchi kirishda login/parol oynasidan **oldin** admin bergan 5 xonali maxfiy kod so'raladi. Kod to'g'ri bo'lsa — login/parol oynasi ochiladi.

**R18. [T]** Kod 3 marta noto'g'ri kiritilsa — blok. Adminga murojaat yozuvi chiqadi. Faqat admin blokni ochadi; blokdan keyin yana kod kiritish oynasi ochiladi.

**R19. [T]** Admin har bir hodim uchun kodni yaratadi/yangilaydi. (Mijoz tushuntirishi: login/parolni begona odam bilsa ham, kodsiz ilovaga kira olmaydi.)

**[Tahlil]**
- **Maqsad:** login/parol sizib ketsa ham, begona qurilma kiraolmaydi. Bu ikki omilli (2FA) emas, qurilma birinchi bog'lash bosqichi.
- Kod serverda faqat **hash** (bcryptjs) sifatida saqlanadi; admin uni ko'ra olmaydi, faqat yangi kod yaratadi. Yangi kod eskisini bekor qiladi. Kod 5 raqam, 100 000 variant → 3 urinish bilan brute-force mumkin emas.
- Blok hisoblagichi **hodim** bo'yicha (kod hodimga tegishli). Blok ochilganda hisoblagich 0 ga qaytadi.
- Login endpoint i uchun rate-limit (docs/07) saqlanadi — kod va parol ikkalasi ham cheklanadi.
- Admin ekranida: "Kod yaratish", "Blokni ochish", "Murojaatlar" (badge bilan) — `Xodimlar` sahifasiga (d0d6cc5) qo'shiladi.

**[Qaror]** Kod **qurilmada bir marta** so'raladi (qurilma tokeni saqlanadi). Qurilma tokeni yo'qolsa (ma'lumotlar tozalansa) yana so'raladi. "Har kirishda kod" — SAVOLLAR 140.

---

## 7. Kuryer ilovasi (R21–R22)

**R21. [T]** Kuryer ilovasi faqat telefon uchun. Kompyuter versiyasi kerak emas.

**[Tahlil]** Bu CLAUDE.md qoida 12 (360/390/768/1024/1280) dan istisno. **[Qaror]** Kuryer ilovasi telefon ko'rinishida (maksimal kenglik ~430 px, markazda) qoladi; planshet va kompyuterda "Kuryer ilovasi telefon uchun" eslatmasi chiqadi (SAVOLLAR 141).

**R22. [T]** Tepa qism:
- chapda — aylana rasm, atrofida ingichka oq chiziq;
- rasm yonida — kuryer ismi, ostida kichik shriftda "Kuryer";
- oyna — yumaloq burchakli, uzun, **sariq fonli** karta;
- o'ngda, yuqorida — kichik, uzunchoq, yumaloq burchakli tugma: matn "Ish" yoki "Dam"; "Ish" — yashil, "Dam" — qizil; bosilganda holat almashadi.

**[Tahlil]**
- **Kontrast:** sariq fonda oq matn WCAG AA ni bajarmaydi. Matn qora/to'q (`--ink`) bo'lishi kerak.
- **Holat faqat rang bilan emas:** yashil/qizil bilan birga "ISH"/"DAM" matni va ikonka bo'ladi (rang ko'rmaydigan foydalanuvchilar uchun).
- **Ish/Dam qoidasi:** SAVOLLAR 97 bo'yicha — "Dam" da ham buyurtma biriktiriladi; "Ish" ga birinchi o'tishda bir martalik rozilik oynasi. Tugma shu qoidani buzmaydi.
- **Sariq rang:** `design/tokens.css` da sariq yo'q. Aniq hex BARFF dan so'raladi (SAVOLLAR 134). Tokenga `--kuryer-accent` sifatida qo'shiladi.

---

## 8. Telegram bot (R23–R27)

**R23. [T]** Hammaga bitta umumiy bot. Hodimlar shu botga kiradi va `/start` beradi. Bot tokeni admin ilovasidan ulanadi (docs/12 saqlanadi).

**R24. [T]** Har bir hodim turi uchun alohida maxfiy kalit: kuryerlar uchun bitta, agentlar uchun bitta, omborchilar uchun bitta. Admin kalitni yaratadi va yangilaydi. Hodim kalitni botga yuboradi.

**R25. [T]** Bot kalitni tekshiradi: hodim turini kalitdan aniqlaydi va hodimning ilovadagi telefon raqamini Telegram hisobi raqami bilan solishtiradi. Mos kelmasa — rad etadi. Mos kelsa — hodim Telegram ga bog'lanadi.

**R26. [T]** Admin uchun alohida maxfiy kalit. Admin botni to'liq boshqaradi: xabarlarni o'chirish, sozlash.

**R27. [T]** Sozlamalarda har bir xabar turi qaysi hodim turiga yuborilishi tanlanadi.

**[Tahlil]**
- **Kalit sizib ketsa:** umumiy kalit begona odamga o'tsa ham, bot faqat **ilovadagi telefon raqami mos** kelganda bog'laydi. Telefon ulashish `request_contact` orqali bo'lgani uchun Telegram hisobining haqiqiy raqami yuboriladi, qo'lda yozilmaydi.
- Admin kalitni yangilaganda mavjud bog'lanishlar **saqlanadi** (yangi kalit faqat yangi ulanishlar uchun). "Bog'lanishni uzish" alohida tugma.
- Telefon formati: `+998` normalizatsiyasi (`docs/03`, `phone` maydoni) — solishtirish oldidan.
- Webhook: `X-Telegram-Bot-Api-Secret-Token` (docs/12 da bor).
- Admin "xabarlarni o'chirish": bot faqat **o'zi yuborgan** xabarlarni o'chira oladi; Telegram vaqt cheklovlari bor (tekshirish kerak). Bu cheklov mijozga aytiladi.
- Mavjud docs/12 va B16 (ROADMAP) bilan ziddiyat: B16 "guruhlarni ulash" tushunchasi — bu talab bilan **almashtiriladi** (guruh o'rniga shaxsiy `/start` + kalit).

---

## 9. Ziddiyatlar jadvali (qaysi hujjat yangilanadi)

| Mavzu | Eski hujjat | Yangi talab | Qaror |
|---|---|---|---|
| Yandex Navigator | docs/08: brauzerda yandex.uz ga fallback | R20 | Brauzer xaritasi yo'q; o'rnatish modali |
| Kuryer qurilma turi | CLAUDE.md 12: planshet/kompyuter | R21 | Kuryer — telefon ko'rinishi |
| Valyuta | Namunalarda `$` | CLAUDE.md 6 | So'm, ilova `$` ko'rsatmaydi |
| Ikonkalar | Namunada raster 3D | CLAUDE.md 8 | Faqat SVG |
| Yandex yozuvi | Yandex shartnomasi | R12 | Logotip saqlanadi, kichik |
| Telegram | docs/12: umumiy token, guruhlar | R23–R27 | Token saqlanadi; guruh → shaxsiy /start + kalit |
| Pinch-zoom | docs/05: aksessibilite | R8 | Amalga oshiriladi, ogohlantirish bilan |
| Kirish | docs/06: login/parol | R17–R18 | PIN qadami qo'shiladi |
| Dizayn | docs/05, design/tokens.css (v4 yashil) | R1–R4 | Palitra va tokenlar yangilanadi |

---

## 10. Bosqichlar (ROADMAP da B22–B28; mijoz tasdiqlagan)

Mijoz bosqich tasdiqlagach, ROADMAP ga qo'shiladi va har biri alohida bajariladi.

| Taklif | Mazmun | Talablar | Bog'liqlik |
|---|---|---|---|
| **B22** — Dizayn v5 | Ranglar, SVG ikonkalar, shisha yo'q, header, Motion | R1–R5, R7 | Palitra tasdig'i (SAVOLLAR 134) |
| **B23** — Tezlik | App shell cache, query persist, prefetch, sovuq start | R6 | — |
| **B24** — Xarita sayqali | Oq tema, yozuvlar, gibrid qatlam, pinch faqat xaritada, Yandex yozuvi | R8, R11–R14 | Yandex hujjati tekshiruvi |
| **B25** — Hodim xavfsizligi | 5 xonali kod, blok, murojaat, admin profil, hodim rasmi | R15–R19 | B04 auth |
| **B26** — Yo'l va Kuryer | Yandex Navigator chuqur havola + modal; kuryer telefon-only karta, Ish/Dam | R20–R22 | Kuryer ilovasi B14 |
| **B27** — Telegram kalitlari | Rol kalitlari, telefon moslik, admin kalit, xabar matritsasi | R23–R27 | B16 o'rniga/ustiga |
| **B28** — Bildirishnoma UX | Tepadan banner, surib yopish, ovoz | R9–R10 | B16 |

**Tavsiya:** B25 (xavfsizlik) va B27 (Telegram) birinchi — ular ishlab chiqarishda hodimlarni himoya qiladi. B22 (dizayn) mijoz palitrasi tasdiqlangandan keyin.

---

## 11. Ochiq savollar

Bu savollar `docs/SAVOLLAR.md` ga 134–142 raqamlari bilan ham yozilgan.

- **134.** Palitra: namuna ko'k; mijoz "boshqa ranglar" dedi. Yakuniy ranglar va kuryer "sariq" fonining aniq hex qiymati qanday?
- **135.** Yandex logotipi va huquq yozuvi — xizmat shartiga ko'ra olib tashlab bo'lmaydi; faqat kichiklashtirish mumkin. Mijoz roziligi bormi?
- **136.** Pinch-zoom: matn kattalashtirish cheklansinmi (WCAG 1.4.4 xavfi), yoki faqat xarita ustida cheklash bilan cheklanamizmi?
- **137.** Bildirishnoma: "chapga" surib yopish aniq shu yo'nalishmi?
- **138.** Bildirishnoma ovozi: qaysi ovoz fayli? Standart tizim ovozi ishlatilsinmi?
- **139.** Yandex Navigator o'rnatilmagan bo'lsa: modal har safar chiqadi, lekin ilovaning boshqa qismi ishlashda davom etsinmi (blok qilmaslik)?
- **140.** Maxfiy kod: har qurilmada bir marta kiritiladimi, yoki har kirishda?
- **141.** Kuryer ilovasi planshetda ham telefon ko'rinishida qolsinmi, yoki kengaytirilsinmi?
- **142.** Namunadagi "Ishlab chiqarish", "Xomashyo nazorati", "Filiallar" bo'limlari v2 doirasiga kiradimi?

---

## 12. Qabul mezonlari (umumiy)

- Har bir R band uchun test (Playwright e2e yoki unit) yoziladi.
- Dizayn: 360/390/768/1024/1280 da skrinshot; kontrast WCAG AA; SVG ikonka; rang faqat tokenlardan.
- Tezlik: Lighthouse CI Performance ≥ 90; bundle ≤ 180 KB gzip; kirish ≤ 300 ms (keshdan).
- Xavfsizlik: kod hash da; 3 xato → blok; Telegram kalit bog'lanishi telefon moslikni tekshiradi; RBAC faqat serverda.
- Har bosqich oxirida `docs/PROGRESS.md` yangilanadi (CLAUDE.md).
