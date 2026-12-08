# 13 — DILER ilovasi (`/diler/`, "BARFF Diler") — ASOSIY ILOVA

Bu tizimning eng muhim ilovasi: diler uni kun bo'yi qo'lida, magazin peshtaxtasi oldida, ko'pincha bir qo'lda va shoshib ishlatadi. Shuning uchun quyidagi 4 ta talab **har qanday boshqa talabdan ustun**:

1. **Tezlik:** buyurtma 30 soniyada olinadi (saqlangan magazin uchun). Tugma bosilganda javob ≤ 100 ms. Hech qachon "qotib" qolmaydi.
2. **Xatosizlik:** noto'g'ri magazin, noto'g'ri miqdor yoki ikki marta yuborishning oldi olingan.
3. **Internetsiz ishlash:** magazinda internet yomon bo'lsa ham buyurtma olinadi va keyin o'zi yuboriladi.
4. **Chiroy:** `design/preview.html` darajasidagi premium ko'rinish (docs/05).

## 1. Navigatsiya

Pastki tab bar (shisha effekt, 5 ta):

| Tab | Ikonka | Ekran |
|---|---|---|
| **Bosh** | `layout` | bugungi ko'rsatkichlar + "Yangi buyurtma" |
| **Katalog** | `juice-bottle` | mahsulotlar, savat |
| **Magazinlar** | `dealer-shop` | ro'yxat ⇄ xarita |
| **Buyurtmalar** | `order-timeline` (badge — faol soni) | holatlar, kuzatuv |
| **Profil** | `user` | sozlamalar, Telegram, statistika |

Savat to'la bo'lsa, tab bar ustida **suzuvchi savat paneli** turadi (preview.html dagi kabi): jami summa, yashik/dona va "Rasmiylashtirish" tugmasi.

Planshetda (≥ 768px) chap tomonda ixcham rail, Katalog ekrani 2 ustunli: chapda mahsulotlar, o'ngda doim ochiq savat.

## 2. Bosh ekran
- Salomlashuv: "Xayrli tong, Jasur" + sana.
- **Bugungi kartalar** (gorizontal skroll): buyurtmalar soni · summa · yangi magazinlar · yetkazilgan.
- **Katta asosiy tugma: "Yangi buyurtma"** (`--grad-brand`, 64px, yashil soya). Bosilganda ikki yo'l (pastdan Sheet):
  - **"Mahsulotdan boshlash"** → Katalog (§3, A oqim)
  - **"Magazindan boshlash"** → Magazin tanlash → Katalog (B oqim; magazinning oldingi buyurtmasi "Takrorlash" sifatida taklif qilinadi)
- **Yaqin atrofdagi magazinlar** (GPS bo'yicha 3 ta, masofa bilan): "Mehrob market · 120 m · oxirgi buyurtma 6 kun oldin" → bosilsa B oqim.
- **Faol buyurtmalarim** (oxirgi 5 ta, holat badge bilan).
- Offline navbatda yuborilmagan buyurtma bo'lsa: sariq banner "2 ta buyurtma yuborilishini kutmoqda".

## 3. Katalog (A oqim)
- Yopishqoq sarlavha: qidiruv (darhol filtr, debounce 150 ms) + ta'm/kategoriya chiplari (rangli nuqta bilan).
- **Mahsulot kartalari** (telefonda 2, planshetda 3–4 ustun):
  - Rasm: ta'm rangidagi yumshoq fon + rangli dog' (preview.html).
  - Nom (Manrope 700), hajm · yashikda N dona.
  - **Narx / yashik** (katta), dona narxi (kichik, kulrang).
  - Qoldiq belgisi: "Kam qoldi" (sariq) / "Tugagan" (karta xiralashadi, qo'shib bo'lmaydi).
  - `+` tugmasi bosilganda `Stepper` ga aylanadi (`−  6  +`), animatsiya `--ease-spring`. Uzoq bosish tez o'zgartiradi. Raqamni bosish katta raqamli klaviaturani ochadi (Sheet, kalkulyator ko'rinishida, 1 bosishda 10/20/50 tugmalari).
  - Har bir o'zgarish: yengil haptic (Android) va savat paneli "sakrab" yangilanadi.
- Kartani bosish → mahsulot Sheet'i: katta rasm, tavsif, yaroqlilik, shtrix-kod, miqdor.
- **"Oldingi buyurtmalar"** chipi (B oqimda, magazin tanlangan bo'lsa): shu magazin ko'p oladigan mahsulotlar tepada.
- Virtualizatsiya: 50+ mahsulotda TanStack Virtual.

## 4. Savat
- Qatorlar: kichik rasm, nom, `Stepper`, qator summasi. Chapga surish → o'chirish (Undo toast 5 s).
- Pastda: jami yashik / dona, **jami summa**, minimal buyurtma summasi progress bar (yetmasa — "yana 230 000 so'm").
- "Savatni tozalash" (tasdiq bilan).
- Savat `localStorage` da saqlanadi (ilova yopilsa ham yo'qolmaydi). Magazin tanlangan bo'lsa, savat o'sha magazinga bog'langan.

## 5. Rasmiylashtirish — bitta ekran, 4 blok
Har bir blok — karta. To'ldirilgani yashil ✓ bilan belgilanadi. Pastda yopishqoq **"Omborga yuborish"** tugmasi.

### 5.1 Magazin
**A) Saqlangan magazinni tanlash** (standart):
- Qidiruv: nom, egasi, telefon (raqam bo'yicha ham). **Barcha dilerlar barcha magazinlarni ko'radi** (qaror, `agent_can_see_all_shops=true`); "Mening magazinlarim" — filtr sifatida.
- Tartib: **yaqinlik bo'yicha** (GPS), keyin oxirgi buyurtma sanasi.
- Har bir qator: nom, egasi, manzil (1 qator), masofa, qarz badge (bo'lsa).
- Tanlangach karta: nom, egasi, telefon (qo'ng'iroq tugmasi), **manzil + mini-xarita**, qarz/limit, oxirgi buyurtma. Ma'lumot **avtomatik** to'ladi.

**B) "Yangi magazin"** (Sheet, to'liq ekran):
1. **Magazin nomi** (majburiy)
2. **Egasining ismi va familiyasi** (majburiy)
3. **Telefon** (+998 maska, majburiy) + qo'shimcha telefon (ixtiyoriy)
4. **Joylashuv** — `AddressPicker` (§7): ochilganda diler turgan joy (GPS) avtomatik tanlanadi, chunki diler magazin ichida turibdi. Pin sudrash mumkin. Manzil avtomatik: **"Denov, Amir Temur ko'chasi, 11-uy"**.
5. **Mo'ljal** (ixtiyoriy): "bozor yonida"
6. **Magazin rasmi** (ixtiyoriy, kamera)
7. "Saqlash" → magazin xaritaga saqlanadi va darhol tanlanadi.

**Takrorlanishdan himoya:** saqlashdan oldin server 50 m radiusda nomi o'xshash yoki telefoni bir xil magazinni qidiradi. Topilsa: "Bu magazin allaqachon bor emasmi? **Mehrob market** — 18 m, egasi Alisher K." → [Ha, shuni tanlash] [Yo'q, yangi].

### 5.2 Yetkazish
Sana chiplari: **Bugun / Ertaga / Indinga / 📅** + vaqt oralig'i chiplari (sozlamadan). Qabul vaqti tugagan bo'lsa "Bugun" o'chiq.

### 5.3 To'lov
Segment: **Naqd (kuryerga)** · **Qarzga** · **O'tkazma**.
"Qarzga" tanlansa: "Qarz: 2 300 000 · Limit: 5 000 000 · Qoldiq: 2 700 000". Limitdan oshsa tugma o'chadi va sababi yoziladi.

### 5.4 Izoh
Ixtiyoriy matn + tez chiplar: "Orqa eshikdan", "Ertalab", "Qo'ng'iroq qiling".

### 5.5 Yakuniy tekshiruv va yuborish
- Xulosa: magazin, N yashik / M dona, **jami summa** (katta), to'lov usuli.
- **"Omborga yuborish"** — `SwipeToConfirm` (tasodifiy bosishning oldi olinadi) yoki sozlamaga ko'ra oddiy tugma + tasdiq.
- Yuborishda: `Idempotency-Key` (savat yaratilganda generatsiya qilinadi) — ikki marta bosilsa ham bitta buyurtma bo'ladi.
- GPS tamg'asi: `created_lat/lng` va magazingacha masofa. 300 m dan uzoq bo'lsa, adminga belgi chiqadi: "Magazindan 1,2 km uzoqda rasmiylashtirilgan" (dilerga ko'rsatilmaydi).

### 5.6 Muvaffaqiyat ekrani
- Nafis ✓ animatsiya, buyurtma raqami **BRF-261208-0042**, magazin, summa.
- Tugmalar: **[Chek berish]** (ixtiyoriy, docs/14) · **[Yangi buyurtma]** · **[Buyurtmani kuzatish]**.
- Savat tozalanadi.

## 6. Magazinlar
- **Ro'yxat ⇄ Xarita** almashtirgich (segment).
- Ro'yxat: qidiruv, filtrlar (mening / hammasi, qarzi bor, uzoq vaqt buyurtma bermagan), tartib (yaqinlik, nom, oxirgi buyurtma).
- Xarita: barcha magazinlar markerlari (`dealer-shop` ikonkasi), diler joylashuvi, klasterlash. Marker bosilsa pastdan magazin kartasi chiqadi.
- **Magazin sahifasi:** sarlavha kartasi (rasm, nom, egasi, telefon), xarita, statistika (oylik xarid, buyurtmalar soni), qarz/limit, buyurtmalar tarixi, tugmalar: **Buyurtma olish** · **Qo'ng'iroq** · **Yo'l (Yandex)** · **Tahrirlash** (diler o'zi qo'shganini tahrirlay oladi; boshqasini — so'rov sifatida admin tasdiqlaydi).
- **"Bugungi marshrut"** (ixtiyoriy): tashrif rejasi uchun magazinlarni belgilash va xaritada tartib bilan ko'rsatish.

## 7. Xarita va manzil (AddressPicker) — "toza va xatosiz"

**Texnologiya:** Yandex Maps **JavaScript API v3** (`ymaps3`, eng yangi avlod) + `@yandex/ymaps3-reactify` (React) + `@yandex/ymaps3-types` (TypeScript) + Yandex Geocoder HTTP API. Skript faqat xarita kerak bo'lgan ekranda dinamik yuklanadi (`packages/ui/map/loadYmaps.ts`, bitta promise, qayta yuklanmaydi).

**Xarita ko'rinishi (chiroyli):**
- O'zimizning stil: yengil, kam detalli fon (`customization`): yo'llar oq, binolar `--surface-3`, suv yumshoq ko'k, park `--brf-100`; qorong'i temada qorong'i variant.
- Faqat kerakli boshqaruvlar: zoom (o'ngda, shisha tugmalar), "Mening joyim" (`--primary`), to'liq ekran.
- Markerlar — o'zimizning HTML/SVG markerlar (`YMapMarker`): soyali, holat rangida, tanlanganda kattalashadi.

**AddressPicker xatti-harakati:**
1. Markazda **qotib turgan pin** (xarita uning ostida suriladi — Uber/Yandex Go uslubi). Xarita harakatlanayotganda pin ko'tariladi va soyasi kattalashadi, to'xtaganda "tushadi".
2. Xarita to'xtagandan **500 ms keyin** — teskari geokodlash (`kind=house`). So'rov bekor qilinadigan (AbortController), natija koordinata bo'yicha keshlanadi (~10 m aniqlikda).
3. Pin ustida yorliq: **"Denov, Amir Temur ko'chasi, 11-uy"** + kichik aniqlik belgisi.
4. Pastdagi karta: to'liq manzil, "Aniq / Taxminiy" belgisi, **"Shu manzilni tanlash"**.
5. Yuqorida **qidiruv**: "Amir Temur 11" yozilsa — takliflar (Geocoder / Geosuggest), tanlansa xarita o'sha yerga uchadi.
6. **"Mening joyim"**: GPS (yuqori aniqlik). Aniqlik > 50 m bo'lsa — "GPS aniqligi past (±120 m), pinni to'g'rilang".
7. Uy raqami topilmasa (`precision` = `street`/`other`): "Uy raqami topilmadi" + **qo'lda kiritish maydoni** (ko'cha avtomatik, raqam qo'lda). `geo_precision = manual` saqlanadi.
8. Manzil matnini doim qo'lda tahrirlash mumkin. Koordinata — haqiqat manbai, matn — ko'rinish uchun.

**O'zbekcha manzil formati** — `packages/shared/src/address-format.ts`, unit testlar bilan:
- Yandex Geocoder rasmiy `lang` ro'yxatida o'zbek tili yo'q (`ru_RU`, `uk_UA`, `be_BY`, `en_RU`, `en_US`, `tr_TR`). Shuning uchun so'rov `lang=ru_RU` bilan yuboriladi (O'zbekiston uchun eng to'liq ma'lumot) va javob **komponentlar** (`locality`, `street`, `house`) bo'yicha o'zbekchaga o'giriladi:
  - kirilldan lotinga (O'zbekiston lotin alifbosi qoidalari: ш→sh, ч→ch, ў→o', ғ→g', қ→q, ҳ→h, ё→yo, ю→yu, я→ya, ц→s/ts, ъ→', е→ye/e);
  - ko'cha turi: "улица X" → "X ko'chasi", "проспект" → "shoh ko'chasi", "переулок" → "tor ko'chasi", "проезд" → "o'tish yo'li", "массив/микрорайон" → "mavze";
  - rus tilidagi egalik shakllari soddalashtiriladi ("улица Амира Темура" → "Amir Temur ko'chasi");
  - uy: "11" → "11-uy", "11А" → "11A-uy", "корпус 2" → "2-bino";
  - natija: `"{shahar/tuman}, {ko'cha}, {uy}"` → **"Denov, Amir Temur ko'chasi, 11-uy"**.
- Kamida 40 ta haqiqiy namuna testlari (Denov, Termiz, Sherobod, Toshkent ko'chalari).
- Xarita yorliqlari tili: `uz_UZ` qo'llab-quvvatlansa — shu, aks holda `ru_RU`. B09 da tekshiriladi va natija `docs/SAVOLLAR.md` ga yoziladi.

### 7.1 Bepul Yandex kaliti — limitlar ichida ishlash (qaror: hozircha bepul versiya)
- Bepul kalitning kunlik so'rov limiti bor (aniq raqam Yandex kabinetida ko'rinadi — `YANDEX_DAILY_LIMIT` sozlamasiga yoziladi). Tizim shu limitdan **chiqmasligi** kerak:
  1. Teskari geokodlash faqat xarita **to'xtaganda** (500 ms), har bir sudrashda emas; bitta "Yangi magazin" ≈ 1–3 so'rov.
  2. **Server keshi** (`geo_cache`: koordinata ~10 m ga yaxlitlangan → javob, 90 kun) — bir joy ikki marta so'ralmaydi. Brauzer keshi ham bor.
  3. Saqlangan magazinlar uchun geokoder **umuman chaqirilmaydi** — koordinata va manzil bazada.
  4. Qidiruv/suggest: kamida 3 belgi, debounce 400 ms.
  5. **So'rovlar hisoblagichi** (`geo_usage` kunlik): limitning 80% ida adminga ogohlantirish; 100% da geokoder o'chadi, AddressPicker **qo'lda rejimga** o'tadi (pin qo'yiladi, manzil matni qo'lda yoziladi, `geo_precision = manual`) — ish to'xtamaydi.
  6. Xarita plitkalari (ko'rinish) va geokoder alohida hisoblanadi; xarita faqat kerakli ekranda yuklanadi.
- Kalit faqat serverda (`YANDEX_GEOCODER_KEY`) — geokoder so'rovlari `/geo/*` proksi orqali. Xarita JS kaliti (`VITE_YANDEX_MAPS_KEY`) domen bo'yicha cheklanadi (Yandex kabinetida `diler.barff.uz`).
- Keyin pullik tarifga o'tilsa — faqat kalit almashadi, kod o'zgarmaydi.


## 8. Buyurtmalarim
- Tablar: **Bugun · Faol · Hammasi**. Filtr: magazin, holat.
- Karta: raqam, magazin, summa, holat badge, vaqt.
- Buyurtma sahifasi: holat hero kartasi, **Timeline** (har bir bosqich kim/qachon), tarkib, magazin kartasi, kuryer (ism, telefon), `ON_THE_WAY` da **jonli xarita** (docs/11), **[Chek]**, NEW bo'lsa **[Tahrirlash]** va **[Bekor qilish]**.
- `PICK_ISSUE` bo'lsa: qizil karta "Olma sharbati: 5 o'rniga 3 yashik bor" → [Magazin rozi — davom ettirish] [Bekor qilish] [Qo'ng'iroq].

## 9. Internetsiz ishlash (offline-first)
- Katalog, narxlar, qoldiq holati va **magazinlar ro'yxati** keshda (IndexedDB) saqlanadi. Ilova ochilganda va har 5 daqiqada yangilanadi.
- Internet yo'q bo'lsa: yuqorida sokin banner "Internet yo'q — buyurtmalar saqlanadi".
- Buyurtma **outbox** ga yoziladi (IndexedDB, `Idempotency-Key` bilan) va internet qaytishi bilan avtomatik yuboriladi (Background Sync bo'lsa shu bilan, bo'lmasa `online` hodisasi va ilova ochilganda).
- Offline yaratilgan yangi magazin ham outbox orqali yuboriladi. Buyurtma unga vaqtinchalik `client_id` bilan bog'lanadi va server javobidan keyin almashtiriladi.
- Narx offline paytda keshdagi narx bilan hisoblanadi. Server yuborilganda narx o'zgargan bo'lsa, buyurtma **baribir qabul qilinadi**, farq `order_events` ga yoziladi va dilerga ko'rsatiladi (sozlama: "keshdagi narx muzlatilsin" / "joriy narx").
- Outbox ekrani: Profil → "Yuborilmaganlar" (qayta urinish, xato sababi).

## 10. Profil
Ism, telefon, rasm; **mening statistikam** (bugun/hafta/oy: buyurtmalar, summa, yangi magazinlar, grafik); Telegram'ni ulash; til; tema; chek sozlamalari (printer, standart format); yuborilmaganlar; chiqish.

## 11. API (v2, Diler)
| Metod | Yo'l | Izoh |
|---|---|---|
| GET | `/agent/home` | bugungi ko'rsatkichlar, faol buyurtmalar, yaqin magazinlar (`?lat&lng`) |
| GET | `/products` | AGENT narx bilan (magazinning `price_list` i bo'yicha: `?shopId=`) |
| GET | `/shops` | `?q=&near=lat,lng&mine=1&debt=1&cursor=` |
| GET | `/shops/sync?since=` | offline kesh uchun o'zgarganlar |
| POST | `/shops` | yangi magazin (`Idempotency-Key`, `client_id`) → 409 `SHOP_DUPLICATE_SUSPECT` + nomzodlar (`force=true` bilan o'tkaziladi) |
| GET/PATCH | `/shops/:id` | PATCH: o'zi qo'shgan bo'lsa to'g'ridan-to'g'ri, aks holda `shop_change_requests` |
| GET | `/shops/:id/frequent-products` | tez-tez olinadiganlar |
| GET | `/geo/reverse?lat&lng` | server proksi: Yandex Geocoder + o'zbekcha format + kesh (API kalit brauzerga chiqmaydi) |
| GET | `/geo/suggest?q&lat&lng` | manzil qidiruvi |
| POST | `/orders` | `{shopId \| shopClientId, items, deliveryDate, deliverySlot, paymentMethod, comment, createdLat, createdLng, offlineCreatedAt?}` |
| GET | `/agent/orders` | o'z buyurtmalari |
| GET | `/agent/stats?period=` | shaxsiy statistika |

## 12. Sifat mezonlari (B10 da tekshiriladi)
- [ ] Saqlangan magazinga 3 mahsulotli buyurtma ≤ 30 s (Playwright stsenariysi bilan o'lchanadi)
- [ ] Tugma javobi ≤ 100 ms; katalog skrolli 60 fps (o'rta Android, CPU ×4 sekinlashtirish)
- [ ] Samolyot rejimida buyurtma olinadi va internet qaytgach bitta (dublikatsiz) yuboriladi
- [ ] Ikki marta "Omborga yuborish" — bitta buyurtma
- [ ] Yangi magazin xaritaga to'g'ri saqlanadi, manzil "Shahar, X ko'chasi, N-uy" formatida
- [ ] 50 m ichidagi dublikat magazin haqida ogohlantiradi
- [ ] 360px Android, 390px iPhone, iPad portret/albom — hech narsa siqilmaydi yoki yashirinmaydi
- [ ] Qorong'i tema, 3 til
