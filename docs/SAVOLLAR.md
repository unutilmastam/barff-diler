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
| 14 | hostmaster.uz cPanel'dagi Node.js versiyasi qaysi? Node 20 2026-aprelda EOL bo'lgan; API bundle hozir `node20` ga mo'ljallangan, CI esa Node 22 da. Iloji bo'lsa cPanel'da Node 22 tanlansin | ochiq — default: node20 target |
| 15 | cPanel Passenger `Application URL = /api` bo'lganda so'rov yo'li API'ga `/api/v1/...` ko'rinishida yetib keladimi yoki prefiks kesiladimi? | ochiq — B05 deployda tekshiriladi; default: to'liq yo'l `/api/v1` |
| 16 | `MapView` / `AddressPicker` Yandex Maps JS API kalitini talab qiladi (#10). Kalit kelguncha B02 da qilinmadi — B07 da qo'shiladi | ochiq — default: kalitsiz `NavigateButton` tayyor |
| 17 | hostmaster.uz cPanel'dagi MySQL versiyasi (8.0 yoki MariaDB 10.x?) va foydalanuvchi autentifikatsiya plagini. mysql2 TLS'siz `caching_sha2_password` bilan ulanmaydi (`PUBLIC_KEY_RETRIEVAL`) | ochiq — default: MySQL 8 + `mysql_native_password` (docker-compose shunday); B05 deployda tekshiriladi |
| 18 | Seed ma'lumotlari (xodimlar, dilerlar, telefonlar `+99890000000x`, narxlar, qoldiq) — hammasi `MOCK`. Haqiqiy dilerlar ro'yxati va narxlar BARFF dan kerak | ochiq — default: MOCK, productionda seed taqiqlangan |
| 19 | Login brute-force hisoblagichi Node jarayoni xotirasida. cPanel Passenger bir nechta jarayon ochsa, chegara jarayonlar soniga ko'payadi | ochiq — default: xotirada (5 xato → 15 daq); kerak bo'lsa B17 da MySQL jadvaliga o'tkaziladi |
| 20 | Refresh cookie 4 ilova uchun umumiy (`Path=/api`, bitta domen) — bitta brauzerda bir vaqtda faqat bitta hisob. Admin bitta kompyuterda kuryer ilovasini boshqa hisob bilan sinamoqchi bo'lsa — boshqa brauzer profili kerak | qaror — default: bitta sessiya (xavfsizroq, docs/01 §5) |
| 21 | docs/06 da Admin `/admin/settings` (tizim sozlamalari) va umumiy `/settings` (shaxsiy) bir xil yo'lda edi | qaror — shaxsiy: `/settings`, tizim: `/admin/system-settings` |
| 22 | Diler arizasida viloyat + tuman bitta `region` ustunida (`"Surxondaryo, Denov"`, docs/03 da `district` yo'q) | qaror — default: bitta ustun; B15 da kerak bo'lsa ajratiladi |
| 23 | Rus va o'zbek (kirill) tarjimalari dasturchi tomonidan qilingan — BARFF tomonidan tekshirilishi kerak | ochiq — B16 |
