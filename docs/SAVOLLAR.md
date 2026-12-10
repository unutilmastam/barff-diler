# Ochiq savollar (BARFF tasdiqlashi kerak)

| # | Savol | Holat |
|---|---|---|
| 1 | Mahsulot assortimenti: hajmlar (350 ml, 1 L ...), yashikda nechta dona, narxlar | ochiq — hozir MOCK |
| 2 | Narx turlari: dilerlar uchun nechta narx darajasi bor? | ochiq |
| 3 | Minimal buyurtma summasi va kunlik buyurtma qabul qilish tugash vaqti | ochiq |
| 4 | Yetkazish vaqt oraliqlari va ish kunlari | ochiq |
| 5 | To'lov usullari: naqd, o'tkazma, qarzga — qaysilari? Qarz limiti kim belgilaydi? | ochiq |
| 6 | Kuryerlar — zavod xodimimi yoki tashqi? Mashina turlari? | ochiq |
| 7 | Yetkazishda imzo majburiymi yoki rasm yetarlimi? | ochiq |
| 8 | Vektor (SVG) logo | so'ralgan, yo'q |
| 9 | `qulupnay-ananas` rasmi — yorliqda "Гранатовый сок" yozuvi, qaysi mahsulot? | ochiq |
| 10 | Yandex Maps API kaliti va tijorat litsenziyasi | ochiq |
| 11 | Domen: `diler.barff.uz` mi yoki `partner.barff.uz`? | ochiq |
| 12 | Hisob-faktura rekvizitlari (INN, bank, manzil) | ochiq |
| 13 | Direktorning asosiy maqsadi nima — faqat buyurtma tizimimi yoki keyin ishlab chiqarish/ombor nazorati ham? (oldingi loyihadan saboq) | ochiq |
| 14 | hostmaster.uz cPanel'dagi Node.js versiyasi qaysi? Node 20 2026-aprelda EOL bo'lgan; API bundle hozir `node20` ga mo'ljallangan, CI esa Node 22 da. Iloji bo'lsa cPanel'da Node 22 tanlansin | ochiq — default: node20 target; DEPLOY.md 22.x ni tavsiya qiladi, deploy Node < 20 bo'lsa to'xtaydi |
| 15 | cPanel Passenger `Application URL = /api` bo'lganda so'rov yo'li API'ga `/api/v1/...` ko'rinishida yetib keladimi yoki prefiks kesiladimi? | ikkalasi qo'llab-quvvatlanadi (B05): API `/v1/...` kelsa `/api/v1/...` ga qaytaradi (`normalizeApiUrl`); birinchi deployda haqiqiy xatti-harakat tasdiqlanadi |
| 16 | `MapView` / `AddressPicker` Yandex Maps JS API kalitini talab qiladi (#10). Kalit kelguncha B02 da qilinmadi — B09 da qo'shiladi | hal qilindi (B09) — MapView/AddressPicker tayyor; kalit kelguncha kalitsiz rejim (#56) |
| 17 | hostmaster.uz cPanel'dagi MySQL versiyasi (8.0 yoki MariaDB 10.x?) va foydalanuvchi autentifikatsiya plagini. mysql2 TLS'siz `caching_sha2_password` bilan ulanmaydi (`PUBLIC_KEY_RETRIEVAL`) | ochiq — default: MySQL 8 + `mysql_native_password` (docker-compose shunday); B05 deployda tekshiriladi |
| 18 | Seed ma'lumotlari (xodimlar, dilerlar, telefonlar `+99890000000x`, narxlar, qoldiq) — hammasi `MOCK`. Haqiqiy dilerlar ro'yxati va narxlar BARFF dan kerak | ochiq — default: MOCK, productionda seed taqiqlangan |
| 19 | Login brute-force hisoblagichi Node jarayoni xotirasida. cPanel Passenger bir nechta jarayon ochsa, chegara jarayonlar soniga ko'payadi | ochiq — default: xotirada (5 xato → 15 daq); kerak bo'lsa B20 da MySQL jadvaliga o'tkaziladi |
| 20 | Refresh cookie 4 ilova uchun umumiy (`Path=/api`, bitta domen) — bitta brauzerda bir vaqtda faqat bitta hisob. Admin bitta kompyuterda kuryer ilovasini boshqa hisob bilan sinamoqchi bo'lsa — boshqa brauzer profili kerak | qaror — default: bitta sessiya (xavfsizroq, docs/01 §5) |
| 21 | docs/06 da Admin `/admin/settings` (tizim sozlamalari) va umumiy `/settings` (shaxsiy) bir xil yo'lda edi | qaror — shaxsiy: `/settings`, tizim: `/admin/system-settings` |
| 22 | Diler arizasida (v2: ariza olib tashlandi) viloyat + tuman bitta `region` ustunida (`"Surxondaryo, Denov"`, docs/03 da `district` yo'q) | qaror — default: bitta ustun; B18 da kerak bo'lsa ajratiladi |
| 23 | Rus va o'zbek (kirill) tarjimalari dasturchi tomonidan qilingan — BARFF tomonidan tekshirilishi kerak | ochiq — B19 |
| 24 | Staging (`dev` → `test-diler.barff.uz`, alohida baza) — docs/07 da "tavsiya etiladi". B05 da faqat production (`main`) qilindi | ochiq — kerak bo'lsa: subdomen + baza + Node app yaratiladi, `deploy.yml` ga `dev` uchun `environment: staging` qo'shiladi |
| 25 | cPanel startup fayli: docs/07 da `server.js` edi. Passenger ilovani `require()` bilan yuklaydi, ESM bundle esa ba'zi Node 20.x versiyalarida `require` bilan yuklanmaydi | qaror — startup fayli `app.cjs` (CommonJS o'ram → `import('./server.js')`); `server.js` CLI sifatida qoladi |
| 26 | Server sozlamalari cPanel "Environment variables" da emas, `~/barff-diler-api/.env` faylida: SSH orqali `migrate` ham ularni ko'rishi kerak (cPanel UI qiymatlari faqat Passenger jarayoniga beriladi) | qaror — `.env` (chmod 600), server.js o'zi o'qiydi; mavjud muhit o'zgaruvchilari ustun |
| 27 | Productionda birinchi ADMIN qanday yaratiladi? (seed productionda taqiqlangan) | qaror — `node server.js create-admin <telefon> "<ism>"`: faqat faol ADMIN yo'q bo'lsa, vaqtinchalik parol + birinchi kirishda almashtirish majburiy, audit yoziladi |
| 28 | GitHub Actions → cPanel SSH: hosting tashqi (GitHub) IP'lardan SSH'ni bloklamaydimi? Ba'zi shared hostinglar SSH portini faqat ruxsat berilgan IP'larga ochadi | qaror (B05b) — **bloklaydi** (tasdiqlandi). Deploy pull usuliga o'tkazildi: `release.yml` → `deploy` branchi → cPanel Cron (`server-pull.sh`, har 5 daqiqa). SSH deploy ixtiyoriy (`DEPLOY_MODE=ssh`) |
| 29 | Oylik obuna summasi, to'lov sanasi, imtiyozli kunlar soni — shartnomada | ochiq |
| 30 | Kassalar ro'yxati (naqd, bank hisob) va xarajat kategoriyalari | ochiq |
| 31 | Mahsulot tannarxi (foyda hisobi uchun) — BARFF beradimi? | ochiq |
| 32 | Buxgalter (ACCOUNTANT) alohida xodim bormi? | ochiq |
| 33 | Nechta kuryer/mashina? Mashinalarda allaqachon GPS treker bormi (qaysi model)? | ochiq |
| 34 | GPS qurilma uchun SIM karta (operator, oylik tarif) — kim to'laydi? | ochiq |
| 35 | Joylashuv tarixi necha kun saqlansin (standart 90)? Tezlik chegarasi? | ochiq |
| 36 | Yandex Maps / Geocoder tijorat litsenziyasi: tizim ichki biznes vositasi — bepul shartlar to'g'ri keladimi yoki pullik kalit kerakmi? Kalit kim nomiga? | qaror — hozircha **bepul kalit** (limitli). Kesh va so'rovlarni tejash majburiy (docs/13 §7.1); keyin pullikka o'tish mumkin |
| 37 | Dilerlar barcha magazinlarni ko'radimi yoki faqat o'zi qo'shganlarini / o'z hududini? | qaror — **barcha dilerlar barcha magazinlarni ko'radi** (`agent_can_see_all_shops=true`) |
| 38 | Bluetooth termo-printer modeli (58 yoki 80 mm)? Dilerlarda iPhone bo'lsa Bluetooth chop etish ishlamaydi — rasm/havola orqali | ochiq — printer hali tanlanmagan: universal ESC/POS (58 va 80 mm sozlamadan), asosiy usul — rasm/havola orqali ulashish |
| 39 | Admin tasdig'i majburiy bo'lsinmi (`require_admin_confirmation`)? | qaror — default: yo'q, ombor o'zi qabul qiladi (mijoz talabi) |
| 40 | Fiskal (soliq) chek kerakmi? Hozirgi chek — "Fiskal chek emas" | ochiq — B21+ |
| 41 | Magazin rasmi: docs/00 da `photo_file_id` (Telegram fayli kabi). Rasm o'z serverimizda saqlanadi | qaror — `shops.photo_key` (fayl kaliti, `/files/...`), B09 da yuklash |
| 42 | Eski dilerlarning koordinatasi bo'lmasligi mumkin (manzilsiz diler) | qaror — `shops.lat/lng` NULL bo'lishi mumkin; xaritada ko'rsatilmaydi, diler keyin aniqlaydi |
| 43 | Eski `DEALER` foydalanuvchilar (magazin egalari) nima bo'ladi? | qaror — migratsiyada `AGENT` ga aylantirildi (productionda hali foydalanuvchi yo'q). Haqiqiy magazin egalari login qilmaydi |
| 44 | Cheklar standart holatda yoqilganmi? | qaror — default: o'chiq (`receipt_enabled_agent/courier=false`), admin yoqadi (docs/14) |
| 45 | VENDOR (SMY) hisobi nechta bo'ladi? | qaror — bitta faol VENDOR; `vendor:create` ikkinchisini rad etadi |
| 46 | Diler (AGENT) katalogda qaysi narxni ko'radi, magazin tanlanmagan bo'lsa? | qaror — standart narx turi; magazin tanlansa uning narx turi (`?shopId=`, B08) |
| 47 | Imzoga faqat `paid_until` kiradimi (docs/09)? | qaror — `grace_days`, `manual_lock` va tarif ham imzolanadi: aks holda bazada imtiyozli kunni 365 qilib tizimni cheksiz ishlatish mumkin edi |
| 48 | Yangi o'rnatishda obuna yozuvi qanday paydo bo'ladi (seed productionda taqiqlangan)? | qaror — birinchi ishga tushishda (yozuv ham, hodisa ham yo'q bo'lsa) 30 kunlik sinov avtomatik yaratiladi. Yozuv o'chirilib, hodisalar qolgan bo'lsa — buzilish (SUSPENDED) |
| 49 | Kvitansiyadagi ITcoDe.Uz rekvizitlari (INN, hisob raqam, manzil) | ochiq — hozir `MOCK`, ITcoDe beradi |
| 50 | Sinov muddati (30 kun) va oylik summa (seed: 1 500 000 so'm, MOCK) | ochiq — shartnomada (#29 bilan birga) |
| 51 | Mahsulot sahifasidagi tavsif (tarkib, saqlash sharoiti) — bazada `description` ustuni yo'q | ochiq — hozir ko'rsatilmaydi; BARFF matn bersa ustun qo'shiladi |
| 52 | Mahsulot rasmlari (3D maket) — haqiqiy fotosuratlar qachon? | ochiq — hozir `MOCK`; admin formasi orqali almashtiriladi (WebP 200/400/800 avtomatik) |
| 53 | Boshlang'ich JS 180 KB chegarasi: sahifa (masalan, Katalog) alohida chunk bo'lib, ilova ochilishi bilan parallel yuklanadi — o'lchov faqat asosiy (entry) chunk bo'yicha | qaror — size-limit entry chunk'ni o'lchaydi (docs/15 §C.1 "marshrut bo'yicha kod bo'lish") |
| 54 | Xarita yorliqlari uchun `uz_UZ` (Yandex JS API v3) qo'llab-quvvatlanadimi? | tekshirildi (B09) — **yo'q**: v3 rasmiy ro'yxatida faqat `ru_RU, ru_UA, uk_UA, tr_TR, en_RU, en_US, he_IL, en_IL` (yandex.com/dev/jsapi30/doc/en/dg/concepts/localization). Qaror: xarita `ru_RU`; manzil matni baribir o'zbekcha (server `address-format.ts`). Yandex `uz_UZ` qo'shsa — `loadYmaps({lang})` da bitta o'zgarish |
| 55 | `@yandex/ymaps3-reactify` npm'da yo'q (faqat Yandex CDN'dan ish vaqtida yuklanadi) | qaror — imperativ `ymaps3` API (`@yandex/ymaps3-types` bilan tiplangan) + React portal markerlar + o'z grid-klasterlash (`packages/ui/src/map`). Qo'shimcha skript yuklanmaydi, bundle kichik |
| 56 | Xarita (JS API) kaliti va geokoder kaliti bitta bo'ladimi? | qaror — ikkita sozlama: `VITE_YANDEX_MAPS_KEY` (brauzer, GitHub secret `YANDEX_MAPS_KEY`, Yandex kabinetida domen bilan cheklanadi) va `YANDEX_GEOCODER_KEY` (faqat server `.env`). Bir xil kalit ham ishlaydi. Kalit yo'q bo'lsa — xarita o'rnida tushunarli holat, manzil qo'lda |
| 57 | `YANDEX_DAILY_LIMIT` — bepul kalitning aniq kunlik limiti | ochiq — default 1000; Yandex kabinetidagi raqam yoziladi |
| 58 | `/shops` sahifalash: docs/13 §11 da `cursor`, amalda `page` | qaror — `page` + `limit ≤ 200` (ro'yxat yaqinlik/nom bo'yicha tartiblanadi, kursor murakkab). Offline uchun `/shops/sync?since=` |
| 59 | Magazin rasmlari ochiq URL'da (`/files/shops/<ULID>.webp`) — `<img>` Bearer yubora olmaydi | qaror — taxmin qilib bo'lmaydigan ULID nom; maxfiy ma'lumot emas (do'kon peshtoqi) |
| 60 | Xarita bo'lmagan holda (kalit yo'q/offline) tanlangan manzilning aniqligi | qaror — `geo_precision = manual` (pin aniq qo'yilmagan); manzil matni qo'lda tahrirlansa ham `manual` |
| 61 | Offline navbat uchun Background Sync ishlatilsinmi? | qaror — **yo'q**: iOS Safari qo'llamaydi, token xotirada (service worker ko'rmaydi). Navbat ilova ochiqligida yuboriladi: ochilishda, `online` hodisasida, ekranga qaytganda va har 30 s |
| 62 | Offline olingan buyurtmaning "olingan vaqti" qancha eski bo'lishi mumkin? | qaror — 72 soatgacha `offline_created_at` saqlanadi; eskisi e'tiborsiz (soxta vaqtdan himoya), buyurtma baribir qabul qilinadi |
| 63 | Offline paytda narx o'zgargan bo'lsa qaysi narx? (`offline_price_policy`) | qaror — default `current` (server narxi), farq bo'lgan qatorlar dilerga ko'rsatiladi (`priceChanges`); admin `cached` ga o'zgartirishi mumkin |
| 64 | Chek tili | qaror — hozircha faqat o'zbek (lotin); magazin egasi uchun eng tushunarli. Rus tili — talab bo'lsa |
| 65 | Chekdagi kompaniya nomi va logo | qaror — matn "BARFF" (doimiy); logo vektor fayl kelgach (rasm ko'rinishida chop etish ESC/POS da og'ir) |
| 66 | Offline yaratilgan (hali yuborilmagan) magazin uchun mini-xarita | qaror — ko'rsatilmaydi (manzil matni bor), magazin serverga yetgach odatdagidek |
| 67 | Pull deploy: server o'z domeniga (`https://diler.barff.uz/api/v1/health`) ichkaridan chiqa oladimi? | ochiq — default: ha (odatda shunday). Chiqolmasa har deploy orqaga qaytadi → `~/.barff-deploy/config` da `HEALTH_URL` (docs/DEPLOY.md 6-qadam); birinchi deployda tekshiriladi |
| 68 | Pull deploy kechikishi — Cron eng kami 5 daqiqa (ba'zi hostinglar 15 daqiqadan tez cron'ni cheklaydi) | qaror — `*/5`; hosting cheklasa `*/15`, qolgani o'zgarmaydi |
| 69 | `deploy` branchi tarixi saqlanadimi? | qaror — yo'q: har deploy bitta commit (force push), repo va serverdagi klon kichik qoladi. Orqaga qaytarish — Release workflow'ni eski `ref` bilan ishga tushirish + serverdagi avtomatik zaxira |
| 70 | Omborda qoldiq yetmasa buyurtmani tasdiqlash mumkinmi? | qaror — ombor va diler uchun **yo'q** (`409 STOCK_NOT_ENOUGH`); ADMIN/MANAGER ogohlantirishdan so'ng "Baribir tasdiqlash" qila oladi (tarixda "kamomad bilan"). Sabab: ombor kirimi (`/stock`) B12 da keladi, ungacha qoldiq 0 bo'lishi mumkin. B12 dan keyin qayta ko'rib chiqiladi |
| 71 | Admin tahririda cutoff, minimal summa va kredit limiti tekshirilsinmi? | qaror — **yo'q** (admin — to'liq nazorat, docs/00 §4-5); faqat o'tgan sana taqiqlangan. Qarzga limitdan oshsa tafsilot sahifasida qizil ogohlantirish ko'rinadi |
| 72 | `FAILED` (yetkazilmadi) holatida qoldiq bo'shatilsinmi? | qaror — **yo'q**, band qoladi (yuk omborga qaytib qayta yetkaziladi → `READY`); bekor/rad etilsa bo'shatiladi |
| 73 | Majburiy holat tuzatish kimga ruxsat? | qaror — faqat ADMIN (MANAGER emas); sabab majburiy (≥ 3 belgi), `audit_logs` ga yoziladi, qoldiq effekti odatdagidek qo'llanadi |
| 74 | Nakladnoy PDF uchun `pdfmake` (ROADMAP) o'rniga nima? | qaror — `pdf-lib` (loyihada bor, sof JS, cPanel'da ishlaydi; pdfmake shrift fayllari bilan og'ir). **Hal qilindi (2026-12-09):** kirill (rus, o'zbek kirill) uchun DejaVu Sans TTF `@pdf-lib/fontkit` bilan subset qilib joylanadi (`apps/api/src/lib/pdf-fonts.ts`); shrift topilmasa Helvetica zaxira |
| 75 | Ombor qoldiq yetmasa yig'ishni boshlay oladimi? | qaror — ha, ogohlantirishdan so'ng "Baribir boshlash" (`allowShortage`, faqat `PICKING` ga o'tishda, tarixda "kamomad bilan"). Haqiqatda yetmasa — `PICK_ISSUE` orqali |
| 76 | Kamomaddan keyin magazin rozi bo'lsa (`PICK_ISSUE → PICKING`) nima bo'ladi? | qaror — qatorlar yig'ilgan miqdorga kamayadi (0 bo'lsa o'chadi), farq qoldiqdan bo'shatiladi, summa (chegirma bilan) qayta hisoblanadi, tarixga "oldin/keyin" summa yoziladi. Hech narsa qolmasa — 409 (admin bekor qiladi) |
| 77 | Nakladnoy rekvizitlari (nom, INN, bank, MFO) | ochiq — hozir **MOCK**; admin Tizim sozlamalarida o'zgartiradi. BARFF haqiqiy rekvizitlarini berishi kerak |
| 78 | Tayyor yuk rasmi kimga ko'rinadi? | qaror — ixtiyoriy; WebP ≤ 2 MB, taxmin qilib bo'lmaydigan ULID nom bilan ochiq manzil (`/files/packed/...`), magazin rasmlari kabi. Hozir ombor yig'ish sahifasida ko'rinadi; admin tafsilotida ko'rsatish — dispetcher bosqichida |
| 79 | `require_admin_confirmation` yoqilganda ombor NEW ni ko'radimi? | qaror — yo'q: navbatda faqat `CONFIRMED`, NEW ga urinish 409 `FORBIDDEN_TRANSITION`. Navbatda ko'k eslatma chiqadi |
| 80 | Admin tahriri (B11) yig'ish belgilarini saqlaydimi? | qaror — yo'q: tahrirda qatorlar qayta yoziladi, `picked_qty` tozalanadi; omborchi planshetdagi belgilar faqat mavjud qatorlarga qo'llanadi. Odatda admin `PICKING` dan oldin tahrirlaydi |
| 81 | Reys qaysi kunga tegishli? | qaror — buyurtmaning yetkazish sanasiga. Bir kuryerda bir kunda bitta rejalashtirilgan (`PLANNED`) reys; kuryer yo'lga chiqqan (`ACTIVE`) bo'lsa yangi buyurtma keyingi reysga tushadi (B14 da `ACTIVE`/`DONE` qo'yiladi) |
| 82 | Bir nechta buyurtmani biriktirishda biri xato bersa? | qaror — har biri alohida tranzaksiya: o'tganlari biriktiriladi, xato berganlar `failed` da sababi bilan qaytadi (dispetcherda "N tasi berildi, M tasi o'tmadi"). Hammasi-yoki-hech-narsa kerak bo'lsa — aytilsin |
| 83 | Dispetcher sahifasini kim ko'radi? | qaror — ADMIN, MANAGER (biriktiradi), OWNER (faqat ko'rish). Omborchi o'z ilovasida beradi (`POST /orders/:id/assign` va `/admin/dispatch/assign` unga ham ruxsat), lekin admin doskasini ko'rmaydi |
| 84 | "Ishda emas" (OFF) kuryerga biriktirish mumkinmi? | qaror — ha (admin qaror qiladi), kartada "Ishda emas" belgisi ko'rinadi. Taqiqlash kerak bo'lsa — aytilsin |
| 85 | "Diler" ilovasi "Agent" deb nomlandi — manzil ham o'zgaradimi? | qaror — yo'q: ekrandagi nom, ikonka ostidagi nom va matnlar "Agent"; manzil `/diler/` va kod papkasi `apps/diler` saqlandi, aks holda telefonlarga o'rnatilgan ilovalar ishlamay qoladi. Manzilni ham `/agent/` qilish kerak bo'lsa — aytilsin |
| 86 | Admin bergan parolni xodim birinchi kirishda o'zgartirishi shartmi? | qaror — yo'q (mijoz talabi: "admin bergan parol bilan kirsin"). Formada ixtiyoriy belgi bor: "Birinchi kirishda parolni o'zgartirsin" |
| 87 | Xodimlarni kim qo'shadi? | qaror — faqat ADMIN. Rollar: Agent, Omborchi, Kuryer, Menejer. Admin va SMY hisoblari faqat server buyrug'i bilan (`create-admin`, `vendor:create`) |
| 88 | Telefonsiz xodim qanday kiradi? | qaror (mijoz: "raqam ixtiyoriy") — admin login beradi (masalan `kuryer1`: 3–32 belgi, lotin harfi bilan boshlanadi, katta-kichik farqsiz). Kirish ekranida "Telefon / Login" tanlovi. Telefon ham, login ham ixtiyoriy, lekin kamida bittasi bo'lishi shart. SMS kod hech qachon yuborilmaydi |
| 89 | Bosh ekran ikonkalari PNG — qoida 8 ga zidmi? | qaror — yo'q: qoida interfeys ikonkalari haqida. iPhone bosh ekran ikonkasini faqat PNG da qabul qiladi (docs/08 §2), brauzer yorlig'i — SVG. Har ilovaning o'z rangi va belgisi bor; BARFF vektor logosi kelsa (SAVOLLAR) — ikonkaga qo'shiladi |
| 90 | Magazin kamroq olsa (masalan, 8 yashikdan 6 tasi)? | qaror — kuryer "Topshirish" da sonini kamaytiradi: qolgani omborga qaytadi (band bo'shaydi, qoldiq kamaymaydi), buyurtma summasi qayta hisoblanadi, tarixda `meta.returned`. Hammasi qaytsa — "Yetkazilmadi" |
| 91 | Olingan naqd kutilgandan farq qilsa? | qaror — qabul qilinadi, lekin izoh majburiy (masalan "mayda yo'q edi"). Kam olingani magazin qarziga yoziladi (`shops.balance`). Naqd faqat CASH buyurtmada; qarzga/o'tkazmada pul kiritilmaydi |
| 92 | Qarz jurnali qachon yoziladi? | qaror — buyurtma topshirilganda: `ORDER_DEBIT` (−summa) va olingan naqd `PAYMENT_CASH` (+). Bekor/yetkazilmagan buyurtma qarz yaratmaydi. Moliya hisobotlari (docs/10) shu jurnalga tayanadi |
| 93 | "Yetkazilmadi" dan keyin yuk nima bo'ladi? | qaror — kuryer qo'lida, band holatda qoladi; ombor/admin uni `READY` ga qaytarib qayta biriktiradi (dispetcherda ko'rinadi). Kuryer sababni tanlaydi, "Boshqa" uchun izoh yozadi |
| 94 | Kuryer joylashuvi qachon yuboriladi? | qaror — faqat yo'lda (`ON_THE_WAY`) bo'lganda, 30 s da bir; serverda faqat oxirgi nuqta (`courier_live`). Holat o'tishlariga ham joylashuv qo'shiladi (ruxsat berilmasa ham ishlayveradi). Mashina GPS qurilmasi (B15) yozgan bo'lsa — telefon nuqtasi uni bosmaydi |
| 95 | Kuryer naqdni qanday topshiradi? | qaror — Kassa ekranida "Adminga topshirilmagan" summa ko'rinadi; admin `POST /admin/trips/:id/handover` bilan reys naqdini qabul qiladi. Admin ekranidagi tugma — Moliya bo'limi bilan (docs/10). Imzo standarti — "ixtiyoriy", rasm — ixtiyoriy (admin sozlamasida o'zgartiriladi) |
| 96 | Mashina GPS qurilmasi kerakmi? | qaror (mijoz: "hozircha kerak emas") — joylashuv faqat kuryer telefonidan (ilova ochiq va «Ishdaman»). Qurilma, `/gps/*` ingest, qurilmalar sahifasi qilinmadi; kerak bo'lsa keyin qo'shiladi (`source` maydoni saqlangan). Cheklov: iPhone/Android PWA yopilsa yoki ekran o'chsa joylashuv yuborilmaydi — yo'lda ekran o'chmasligi uchun Wake Lock ishlatiladi |
| 97 | «Ishdaman» majburiymi? | qaror (mijoz) — ha: buyurtmani qabul qilish (`ASSIGNED → ACCEPTED/ON_THE_WAY`) uchun «Ishdaman» yoqilgan bo'lishi shart (server 409 `COURIER_OFF_DUTY`). «Dam» da ham buyurtma biriktiriladi, bildirishnoma va ovoz keladi, ko'rish mumkin. Birinchi «Ishdaman» da bir martalik rozilik oynasi. Yangi qo'shilgan kuryer «Dam» holatida boshlanadi |
| 98 | Xodimni o'chirish nima qiladi? | qaror (mijoz: "admin hodimlarni o'chirib tashlay olsin") — yumshoq o'chirish: xodim ro'yxatdan yo'qoladi, kira olmaydi (sessiyalar yopiladi), telefon va login bo'shaydi (boshqaga berish mumkin), buyurtmalar tarixida ismi qoladi. Qo'lida faol buyurtma bor kuryerni o'chirib bo'lmaydi (409). O'zini o'chirib bo'lmaydi. Qaytarib bo'lmaydi — vaqtincha to'xtatish uchun "Bloklash" bor |
| 99 | Yangi dizayn (v2 "Quiet Premium") — brend yashili o'zgardimi? | qaror (mijoz: "yashil juda o'tkir") — logotip o'zgarmadi; interfeysdagi yashil vazminroq zumrad (`#2F7656`, oq matn bilan 5.5:1 — eskisi 2.6:1 edi), kulranglar neytral (Apple uslubi), soyalar yumshoq, ikonkalar ingichka (1.75). BARFF brend kitobidagi rasmiy rang boshqacha bo'lsa — aytilsin, faqat `design/tokens.css` o'zgaradi |
| 100 | Telegram uchun grammY kutubxonasi kerakmi? | qaror — yo'q: Bot API'ga to'g'ridan-to'g'ri `fetch` bilan ingichka mijoz (`apps/api/src/lib/telegram-api.ts`) — bog'liqlik yo'q, webhook rejimi, testda soxta mijoz. Web-push ham sof Node `crypto` bilan (RFC 8291 + VAPID). |
| 101 | Kunlik hisobot soatlari (admin 20:00, ombor 08:00) o'zgartiriladimi? | ochiq — hozir doimiy (`packages/shared/src/notifications.ts`). Kerak bo'lsa admin sozlamasiga chiqariladi. |
| 102 | Obuna to'xtaganda (SUSPENDED) Telegram webhook ishlaydimi? | qaror — webhook va `/cron/tick` obuna middleware'idan ozod (docs/09 §3), lekin bot foydalanuvchiga "Tizim vaqtincha ishlamayapti" deb javob beradi, buyurtma amallari bajarilmaydi. |
| 103 | iPhone'da push uchun alohida `/install` sahifasi bormi? | qaror — hozircha yo'q: Sozlamalarda iPhone (o'rnatilmagan) bo'lsa push o'chirgichi o'rniga "«Ulashish» → «Bosh ekranga»" ko'rsatmasi chiqadi. To'liq o'rnatish sahifasi — keyinroq (docs/08). |
| 104 | "Qarz limiti oshdi" xabari | ochiq — moliya (qarz limiti) bosqichida qo'shiladi; hozir bot rad etish sabablaridan biri sifatida bor. |
