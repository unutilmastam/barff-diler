# ROADMAP — bosqichlar va Claude Code uchun tayyor buyruqlar

**Qanday ishlatiladi:** har bir bosqichning `Buyruq` blokini nusxalab Claude Code'ga yuboring. Bitta bosqich tugab, GitHub Actions yashil bo'lgach — keyingisi.
Har bir bosqich oxirida Claude Code `docs/PROGRESS.md` ni yangilaydi.

| # | Bosqich | Natija |
|---|---|---|
| B01 | Monorepo skeleti + CI | bo'sh, lekin build bo'ladigan loyiha |
| B02 | Dizayn tizimi va UI komponentlar | `/dev/ui` sahifasida barcha komponentlar |
| B03 | Backend asos + baza | jadvallar, migratsiya, seed, health |
| B04 | Auth, rollar, layoutlar | login → har bir rol o'z bo'limiga |
| B05 | Avtomatik deploy | push → diler.barff.uz da yangilanadi |
| B06 | Oylik obuna (litsenziya) | muddat tugasa tizim to'xtaydi, VENDOR paneli |
| B07 | Katalog va narxlar | diler katalogi, admin mahsulot/narx |
| B08 | Savat, manzil, buyurtma berish | birinchi haqiqiy buyurtma |
| B09 | Diler: buyurtmalarim va kuzatish | timeline, polling |
| B10 | Admin: tekshirish va tasdiqlash | Kanban, tafsilot, bandlash |
| B11 | Ombor: yig'ish va tayyor | yig'ish varag'i, kamomad, nakladnoy |
| B12 | Dispetcher: kuryerga berish | xarita + drag & drop |
| B13 | Kuryer ilovasi | qabul → Yandex → topshirish |
| B14 | Jonli GPS kuzatuv | admin jonli xarita, diler kuryerni ko'radi, mashina GPS qurilmasi |
| B15 | Bildirishnomalar + Telegram bot | push, admin ilovasidan ulanadigan Telegram bot, cron |
| B16 | To'liq Moliya bo'limi | to'lovlar, qarzdorlar, kassa, xarajatlar, foyda, akt-sverka |
| B17 | Dashboard, Mijozlar xaritasi, boshqaruv | KPI, xarita, Excel, dilerlar, xodimlar, audit |
| B18 | PWA sayqal | offline, 3 til, tema, animatsiya, Lighthouse |
| B19 | Sinov va ishga tushirish | E2E, xavfsizlik, zaxira, real ma'lumot |
| B20+ | Kengaytmalar | Click/Payme, Play Market/App Store, shtrix-kod |

---

## B01 — Monorepo skeleti + CI
```
CLAUDE.md va docs/01-ARXITEKTURA.md ni o'qi. B01 bosqichini bajar:
- pnpm workspaces + Turborepo: apps/mijoz, apps/admin, apps/ombor, apps/kuryer (har biri React 19 + Vite + TS, base va PWA scope o'z papkasi: /mijoz/, /admin/, /ombor/, /kuryer/), apps/portal (kichik statik sahifa), apps/api (Fastify + TS), packages/shared, packages/ui, packages/core.
- TypeScript strict, ESLint (flat config), Prettier, Vitest; tsconfig.base.json.
- Root skriptlar: dev, build, lint, typecheck, test.
- packages/shared: Role va OrderStatus enumlari (docs/02 §1-2), bo'sh index.
- apps/api: GET /api/v1/health → {status:"ok"}; esbuild bilan bitta dist/server.js ga bundle.
- Har bir ilova: o'z nomi bilan bitta sahifa (BARFF Diler / Admin / Ombor / Kuryer).
- .github/workflows/ci.yml: install → lint → typecheck → test → build (pnpm cache).
- .gitignore, .env.example fayllar, docs/PROGRESS.md, docs/SAVOLLAR.md.
Faqat B01. Oxirida hamma skript yashil bo'lsin, commit: "B01: monorepo skeleti".
```

## B02 — Dizayn tizimi va UI komponentlar
```
CLAUDE.md, docs/05-DIZAYN-TIZIMI.md, design/tokens.css va design/preview.html ni o'qi. B02:
- Hammasi packages/ui da: design/tokens.css ni ula, Tailwind v4 @theme orqali tokenlarni utility'ga aylantir (bg-surface, text-2, shadow-md, rounded-lg, text-st-way ...).
- Shriftlar: @fontsource/inter va @fontsource/manrope (lotin + kirill).
- design/icons/*.svg → SVGR orqali packages/ui/icons (JuiceCrate, DeliveryTruck ...) + lucide-react.
- docs/05 §4 dagi barcha UI komponentlar (Radix asosida), Motion bilan mikro-animatsiyalar, yorug'/qorong'i tema (data-theme, tizimni kuzatish, saqlash).
- StatusBadge va PaymentBadge holat xaritasini packages/shared dan olsin.
- 4 ilova ham packages/ui ni ishlatsin. Admin ilovasida /dev/ui sahifa: barcha komponentlar va holatlar (preview.html ga vizual mos bo'lishi shart), faqat dev rejimda.
- Komponentlar uchun Vitest + Testing Library testlari (asosiylari).
Faqat B02. Commit: "B02: dizayn tizimi".
```

## B03 — Backend asos + baza
```
docs/03-MALUMOTLAR-BAZASI.md va docs/04-API.md ni o'qi. B03:
- Drizzle ORM + mysql2: docs/03 dagi BARCHA jadvallar, indekslar, enumlar.
- drizzle-kit migratsiyalar; `node server.js migrate` buyrug'i.
- Seed (MOCK belgili): 1 admin, 1 menejer, 1 omborchi, 2 kuryer, 3 diler (Surxondaryo tumanlari), kategoriyalar, assets/products dagi 6 mahsulot (qulupnay-ananas emas), 2 narx turi, qoldiqlar.
- Fastify: plugin tuzilmasi (docs/01 §4), yagona xato formati, pino logger, @fastify/helmet, rate-limit, Zod type provider, Swagger (/api/docs).
- packages/shared/order-machine.ts (docs/02 §3) + to'liq unit testlar (har bir ruxsat etilgan va taqiqlangan o'tish).
- Lokal test uchun docker-compose.yml (MySQL 8) — faqat CI testlarida ishlatiladi.
Faqat B03. Commit: "B03: backend asos va baza".
```

## B04 — Auth, rollar, layoutlar
```
docs/07 §1 va docs/06 "Umumiy" ni o'qi. B04:
- API: /auth/login, refresh (rotation), logout, me, change-password; bcryptjs; rate limit; requireRole va ma'lumot darajasidagi filtrlar.
- packages/core: api client, auth (avtomatik refresh, 401 da login), TanStack Router yordamchilari. Har bir ilova o'z /login sahifasi va faqat o'z rollarini kiritadi (boshqa rol kirsa — to'g'ri ilovaga havola).
- /login ekrani (premium: mesh gradient, mahsulotlar kollaji, logo, ilova nomi), portal sahifasida /apply ariza formasi.
- Layoutlar (packages/ui): telefon — BottomTabBar (shisha effekt, safe-area), planshet — rail, kompyuter — Sidebar (preview.html dagi qorong'i yashil sidebar). Har bir rol uchun menyu docs/06 dan.
- /settings: til, tema, parol, chiqish.
- i18next: uz asosiy; ru va uz-Cyrl uchun kalitlar tayyor (tarjima B18 da).
Faqat B04. Commit: "B04: auth va layoutlar".
```

## B05 — Avtomatik deploy
```
docs/07 §3-4 ni o'qi. B05:
- .github/workflows/deploy.yml: `push: main` VA `workflow_run` ("Auto-merge → main" muvaffaqiyatli tugaganda) bilan ishga tushsin — GITHUB_TOKEN bilan qilingan push boshqa workflow'ni ishga tushirmaydi. CI yashil bo'lgach main'dan → 4 ilova + portal dist va api/dist ni rsync (SSH) bilan cPanel'ga, migrate, touch tmp/restart.txt, health tekshiruvi; xato bo'lsa workflow qizil.
- public/.htaccess (SPA fallback + kesh).
- apps/api uchun cPanel Passenger'ga mos ishga tushirish (PORT env).
- docs/DEPLOY.md: cPanel'da Node.js App, MySQL baza, subdomen, SSH kalit, GitHub Secrets ni qadam-baqadam (telefondan bajariladigan qilib) yoz.
Faqat B05. Commit: "B05: avtomatik deploy".
```
> B05 dan keyin siz: cPanel'da subdomen + baza + Node.js App yaratasiz, GitHub Secrets qo'shasiz (docs/DEPLOY.md bo'yicha).

## B06 — Oylik obuna (litsenziya)
```
docs/09-OBUNA-LITSENZIYA.md ni to'liq o'qi. B06:
- packages/shared: Role ga VENDOR va ACCOUNTANT qo'sh; subscription.ts — getSubscriptionState(now, sub) (ACTIVE / EXPIRING / GRACE / SUSPENDED) + to'liq unit testlar (chegaraviy sanalar, Asia/Tashkent, manual_lock).
- Baza: subscription, subscription_payments, subscription_events (migratsiya); seed: 30 kunlik ACTIVE (MOCK).
- HMAC imzo (LICENSE_SECRET), imzo buzilsa → SUSPENDED + TAMPER_DETECTED + VENDOR'ga Telegram.
- `node server.js vendor:create --phone ...` CLI buyrug'i; VENDOR xodimlar ro'yxatida ko'rinmaydi, o'zgartirib bo'lmaydi.
- Global middleware: SUSPENDED da 402 SUBSCRIPTION_EXPIRED (istisnolar §3), 60 s kesh.
- API: /license/status, /license/payments, /vendor/* (docs/09 §6), kvitansiya PDF.
- packages/core: 402 ni ushlash, /license/status ni ochilishda va 5 daqiqada tekshirish; packages/ui: SubscriptionBanner (EXPIRING sariq, GRACE qizil — faqat ADMIN/OWNER), SuspendedScreen (rolga qarab matn) — 4 ilovaga ulansin.
- Admin ilovasi: Litsenziya bo'limi (faqat VENDOR) va Sozlamalar → Obuna (ADMIN/OWNER, faqat ko'rish).
- Cron: 7/3/1 kun, GRACE, SUSPENDED eslatmalari (push + Telegram; B15 tayyor bo'lmaguncha — navbatga yoziladi).
- .env.example ga LICENSE_SECRET, VENDOR_TELEGRAM_CHAT_ID.
- Testlar: har bir holatda API javobi, istisno endpointlar ishlashi, imzo buzilishi, uzaytirish muddati to'g'ri hisoblanishi (muddati o'tgan bo'lsa bugundan, o'tmagan bo'lsa paid_until dan).
Faqat B06. Commit: "B06: oylik obuna".
```

## B07 — Katalog va narxlar
```
B07: docs/06 Diler Katalog, /mijoz/product/:id va Admin /admin/products, /admin/price-lists.
- API: products, categories (diler o'z narx turidagi narxni ko'radi, qoldiq faqat IN_STOCK/LOW/OUT), admin CRUD, narx jadvali ommaviy tahrir, rasm yuklash (/files, brauzerda siqish).
- Web diler: qidiruv, ta'm chiplari, 2/3/4 ustunli karta to'ri, Stepper (yashik → dona hisob), skeleton, bo'sh holat. Karta dizayni preview.html "Diler · Katalog" ga mos.
- Savat holati Zustand'da (persist), suzuvchi savat paneli.
- Web admin: mahsulot jadvali (DataTable), forma, narx turlari tahrirlanadigan jadval.
Faqat B07. Commit: "B07: katalog va narxlar".
```

## B08 — Savat, manzil, buyurtma berish
```
B08: docs/02 §4.1, §6 va docs/06 /mijoz/cart, /mijoz/checkout, /mijoz/success, /mijoz/addresses.
- Yandex Maps JS API v3: MapView, AddressPicker (pin sudrash, geokoder qidiruv, "Mening joyim").
- API: /me/addresses CRUD; POST /orders (Idempotency-Key, narx muzlatish, address_snapshot, minimal summa, qarz limiti tekshiruvi, raqam BRF-YYMMDD-NNNN, qabul vaqti tugagach sana ertangi kunga).
- order_events ga birinchi yozuv; yaratish faqat order-machine orqali.
- Web: savat, rasmiylashtirish 4 qadami, muvaffaqiyat animatsiyasi.
- Testlar: limit, minimal summa, idempotentlik.
Faqat B08. Commit: "B08: buyurtma berish".
```

## B09 — Diler: buyurtmalarim va kuzatish
```
B09: docs/06 /mijoz/orders, /mijoz/orders/:id; docs/01 §6.
- API: GET /orders (diler filtri), GET /orders/:id (events bilan), /orders/:id/repeat, GET /sync?since= (kursor).
- packages/core/realtime.ts: aqlli polling (faol 10 s, fonda to'xtaydi), TanStack Query keshini yangilash.
- Buyurtma sahifasi: holat hero kartasi, Timeline (joriy bosqich pulsatsiya), kuryer kartasi, tarkib, NEW bo'lsa bekor qilish. preview.html "Buyurtmani kuzatish" ga mos.
Faqat B09. Commit: "B09: diler kuzatish".
```

## B10 — Admin: tekshirish va tasdiqlash
```
B10: docs/02 §4.2 va docs/06 /admin/orders, /admin/orders/:id.
- API: POST /orders/:id/transition (yagona yo'l, If-Match version, tranzaksiya: status + order_events + stock bandlash FOR UPDATE), PATCH /orders/:id (NEW/PICK_ISSUE da tahrir).
- Web: Kanban ⇄ Jadval, filtrlar, qidiruv, yangi buyurtma ovozi; tafsilot: diler qarz/limit, xaritada manzil, qator bo'yicha qoldiq, Tasdiqlash / Tahrirlash / Rad etish (sabab), klaviatura yorliqlari. Telefonda Kanban → tablar.
- Testlar: bir vaqtda ikki tasdiqlash (409), yetarli bo'lmagan qoldiq.
Faqat B10. Commit: "B10: admin tasdiqlash".
```

## B11 — Ombor: yig'ish va tayyor
```
B11: docs/02 §4.3 va docs/06 Ombor.
- API: /warehouse/queue, /warehouse/pick-list, PICKING / PICK_ISSUE / READY o'tishlari (picked_qty), /stock, /stock/movements.
- Web planshet: navbat, kunlik jami, yig'ish ekrani (preview.html "Ombor planshet"), kamomad oqimi, "Tayyor" faqat hammasi belgilanganda, tayyor yuk rasmi (ixtiyoriy).
- Nakladnoy PDF (pdfmake, BARFF logo, rekvizitlar settings'dan).
Faqat B11. Commit: "B11: ombor".
```

## B12 — Dispetcher: kuryerga berish
```
B12: docs/02 §4.4 va docs/06 /admin/dispatch.
- API: /admin/couriers (holat, yuklama), POST /orders/:id/assign, delivery_trips (bir nechta buyurtma bitta reysga), kuryer almashtirish.
- Web: 3 panelli dispetcher (Tayyor ro'yxat · Yandex xarita nuqtalari · kuryerlar), drag & drop (dnd-kit) va belgilab biriktirish; planshetda ham ishlasin.
Faqat B12. Commit: "B12: dispetcher".
```

## B13 — Kuryer ilovasi
```
B13: docs/02 §4.5, docs/01 §7 va docs/06 Kuryer.
- API: /courier/orders, ACCEPTED / ON_THE_WAY / DELIVERED / FAILED o'tishlari (geolokatsiya bilan), naqd summa, dalil fayllari, /courier/cash, /courier/status, /courier/location.
- Web: topshiriq kartasi (preview.html "Kuryer" ga mos: xarita, masofa, yuk, vaqt, KATTA to'lov bloki), SwipeToConfirm.
- "Qabul qilish" → NavigateButton: yandexnavi:// → 1.5 s da ochilmasa yandex.uz/maps rtext; sozlamada Navigator/Yandex Maps/Google tanlovi.
- Topshirish: naqd kiritish, PhotoCapture, SignaturePad; Yetkazilmadi sabablari; Kassa ekrani.
- Haptic (navigator.vibrate) va ovoz.
Faqat B13. Commit: "B13: kuryer ilovasi".
```

## B14 — Jonli GPS kuzatuv
```
docs/11-JONLI-KUZATUV-GPS.md ni to'liq o'qi. B14:
- packages/shared/tracking.ts: pickPosition() (qurilma ≤60 s → telefon ≤60 s → oxirgi ma'lum), haversine, geofence, sakrash filtri + unit testlar.
- Baza: gps_devices, positions, courier_live, tracking_alerts, order_tracking (migratsiya); positions uchun 90 kunlik tozalash (cron).
- API: /gps/ingest (ESP32, X-Device-Key, paket), /gps/osmand, /gps/traccar, /courier/location, /admin/tracking/live, /admin/tracking/:id/trail, /admin/tracking/report, /admin/gps-devices CRUD, /orders/:id/tracking (faqat ON_THE_WAY va faqat buyurtma egasiga).
- Geofence: ≤1 km "yaqinlashdi", ≤150 m "yetib keldi" (bir martalik push, order_tracking).
- Ogohlantirishlar: signal yo'qoldi, uzoq to'xtash, tezlik oshishi, quvvat uzildi.
- Kuryer ilovasi: "Ishdaman" → roziligi oynasi → watchPosition (10 s / 30 m), wakeLock, "Dam" da to'xtaydi; GPS holati indikatori.
- Admin ilovasi /admin/kuzatuv: jonli xarita (5 s, silliq interpolatsiya, yo'nalishli markerlar, ranglar), kuryerlar paneli, "kuzatib borish", marshrut, bugungi iz, tarix pleyeri (×10/×30), hisobot (km, vaqt); /admin/kuzatuv/qurilmalar.
- Mijoz ilovasi /mijoz/orders/:id: ON_THE_WAY da jonli xarita kartasi, masofa + ETA (Yandex multiRouter, 30 s), "Yaqinlashmoqda"/"Yetib keldi", to'liq ekran rejimi, "Sizdan oldin N ta yetkazish".
- firmware/gps-tracker/: ESP32 + GPS + A7670E (4G) PlatformIO loyihasi (docs/11 §2.1): HTTPS POST, offline bufer, dinamik interval, ACC kirishi, quvvat uzilishi; README — ulanish sxemasi va qism ro'yxati. CI da `pio run` bilan build.
- Testlar: ingest autentifikatsiyasi, manba tanlash, geofence bir martaligi, diler boshqa buyurtmani kuzata olmasligi, "Dam" da telefon nuqtasi qabul qilinmasligi.
Faqat B14. Commit: "B14: jonli GPS kuzatuv".
```

## B15 — Bildirishnomalar + Telegram bot
```
B15: docs/01 §8 matritsa va docs/12-TELEGRAM-BOT.md ni to'liq o'qi.
- notifications navbati (jadval), web-push (VAPID), ilova ichidagi qo'ng'iroqcha + /notifications.
- Telegram bot (grammY, webhook): token **Admin ilovasi → Sozlamalar → Telegram bot** dan kiritiladi (getMe, setWebhook + secret_token, setMyCommands); token AES-256-GCM shifrlangan (SETTINGS_ENCRYPTION_KEY); qadam-baqadam ulash ekrani, holat paneli, sinov xabari, uzish.
- Guruhlarni ulash (Adminlar, Ombor, Kuryerlar, Moliya) bir martalik kod bilan (/ulash KOD); hodisa → guruh sozlamasi.
- Har bir ilovada Profil → "Telegram'ni ulash" (deep link, 10 daqiqalik kod), uzish.
- Bot buyruqlari va xabarlari rolga qarab (docs/12 §3); admin yangi buyurtmani botdan Tasdiqlash/Rad etish (RBAC + order-machine, bir martalik nonce, xabar tahrirlanadi); kuryer botdan "Qabul qilish"; kunlik hisobotlar (20:00 admin, 08:00 ombor).
- telegram_outbox: cheklovlarga rioya (1/s chat, 20/daq guruh, 429 retry_after), 403 da chat uziladi.
- VENDOR obuna xabarlari alohida VENDOR_BOT_TOKEN orqali (zavod botiga bog'liq emas).
- Service worker: push → bildirishnoma, bosilganda tegishli buyurtma ochiladi.
- iPhone uchun: push faqat o'rnatilgan PWA'da — /install sahifasiga yo'naltirish.
- Cron: /api/v1/cron/tick (X-Cron-Key) — navbat yuborish, eslatmalar (30 daq NEW, 15 daq ASSIGNED), qoldiq ogohlantirishi; docs/DEPLOY.md ga cPanel cron qatori.
- Testlar: webhook secret, token shifrlash (bazada ochiq ko'rinmasligi), inline tasdiqlash ruxsati (diler yoki begona Telegram hisobi tasdiqlay olmasligi), nonce ikki marta ishlamasligi, outbox qayta urinish.
Faqat B15. Commit: "B15: bildirishnomalar va Telegram bot".
```

## B16 — To'liq Moliya bo'limi
```
docs/10-MOLIYA-VA-XARITA.md §A, docs/03 ledger_entries va docs/02 §6 ni o'qi. B16:
- Baza: cash_accounts, cash_movements, expense_categories, expenses, payment_allocations, cash_closings, products.cost_price, ledger_entries.cash_account_id va reversal_of_id (migratsiya); ACCOUNTANT rolining ruxsatlari (docs/10 ruxsatlar jadvali).
- DELIVERED da ORDER_DEBIT + PAYMENT_CASH (kuryer kassasi orqali); dealers.balance keshi tranzaksiyada; qarz limiti; N kundan eski qarz → "Qarzga" yopiladi (sozlama).
- Admin /admin/moliya tablari: Umumiy (KPI, grafik, qarz eskirishi), To'lovlar (FIFO/qo'lda taqsimlash, storno, kvitansiya), Qarzdorlar (eslatma yuborish), Kassa (kuryerdan qabul, o'tkazma, Z-hisobot), Xarajatlar (chek rasmi), Foyda (tannarx bo'lmasa — taxmin qilinmaydi), Akt-sverka (PDF/Excel), Hisobotlar.
- Mijoz ilovasi /mijoz/balance: balans, limit progress, harakatlar, akt-sverka PDF.
- Har bir ekran telefonda ham ishlasin (jadval → kartalar).
- Testlar: balans = SUM(ledger), kassa qoldig'i = SUM(movements), FIFO taqsimlash, storno, limit chegarasi, rol ruxsatlari.
Faqat B16. Commit: "B16: to'liq moliya".
```

## B17 — Dashboard, hisobotlar, boshqaruv
```
B17: docs/06 Admin qolgan ekranlari va docs/10 §B (kuryerlar qatlami — courier_live dan, B14).
- /admin dashboard: KPI, savdo grafigi (Recharts, ta'm ranglari), top dilerlar/mahsulotlar, "Diqqat talab", mini-xarita.
- **Mijozlar xaritasi /admin/xarita** (docs/10 §B): barcha dilerlar Yandex xaritada, holat ranglari, aylanma bo'yicha o'lcham, klasterlash, qatlamlar (dilerlar, bugungi buyurtmalar, kuryerlar, zavod, issiqlik xaritasi), filtrlar, diler kartasi va tugmalari, joylashuvi yo'q dilerlar ro'yxati, Excel eksport; GET /admin/dealers/map (yengil GeoJSON).
- Hisobotlar: savdo, mahsulot, diler, kuryer samaradorligi, qarzlar + Excel eksport (exceljs).
- Dilerlar profili, arizalarni tasdiqlash (login yaratish, Telegram/SMS orqali parol), kuryerlar, xodimlar, sozlamalar, audit jurnali, OWNER faqat-ko'rish rejimi.
Faqat B17. Commit: "B17: dashboard, xarita va boshqaruv".
```

## B18 — PWA sayqal
```
B18:
- docs/08-PWA-IPHONE.md dagi BARCHA talablarni 4 ilovada bajar va §6 tekshiruv ro'yxatini o'tkaz.
- vite-plugin-pwa har bir ilovada: o'z manifesti (nom, ikonka, scope), offline shell, katalog keshi, internet yo'q banneri, kuryer harakatlari offline navbati (internet qaytganda yuboriladi).
- Har bir ilovada /install sahifa (Android tugma, iPhone 3 qadam rasm bilan).
- To'liq tarjima: ru va uz-Cyrl.
- Animatsiyalar sayqali (sahifa o'tishlari, ro'yxat paydo bo'lishi), prefers-reduced-motion.
- Kirish imkoniyati: kontrast, focus, aria; Lighthouse: Performance, Accessibility, Best Practices, PWA ≥ 90 (telefon rejimida).
- 360 / 390 / 768 / 1024 / 1280 kengliklarda Playwright skrinshot testlari.
Faqat B18. Commit: "B18: PWA sayqal".
```

## B19 — Sinov va ishga tushirish
```
B19:
- Playwright E2E to'liq oqim: diler buyurtma → admin tasdiq → ombor tayyor → admin kuryerga → kuryer qabul/topshirdi → diler "Yetkazildi" ko'radi, balans to'g'ri.
- Xavfsizlik tekshiruvi: har bir endpoint uchun rol testlari (boshqa dilerning buyurtmasini ko'ra olmaslik va h.k.).
- Telegram E2E (Bot API mock): token ulash → yangi buyurtma guruhga keladi → botdan tasdiqlash → ilovada CONFIRMED.
- GPS E2E: soxta qurilma nuqtalari → admin xaritasida kuryer harakatlanadi → diler buyurtmasida masofa kamayadi → "Yetib keldi" push.
- Obuna E2E: muddat tugashi → banner → GRACE → SUSPENDED (4 ilovada SuspendedScreen) → VENDOR uzaytiradi → hammasi ishlaydi, ma'lumotlar joyida.
- Zaxira nusxa skripti + cron, tiklash yo'riqnomasi.
- MOCK ma'lumotlarni tozalash skripti, haqiqiy mahsulot/diler importi (Excel shablon).
- docs/QOLLANMA.md: har bir rol uchun qisqa foydalanish qo'llanmasi.
Faqat B19. Commit: "B19: ishga tushirishga tayyor".
```

## B20+ — Kengaytmalar (keyin)
- Click / Payme onlayn to'lov (diler oldindan to'laydi → `payment_status=PAID`)
- Capacitor: Play Market va App Store ilovasi (native push, fon geolokatsiya)
- Ombor shtrix-kod skaneri (kamera)
- Bitta reysda marshrut optimallashtirish
- Bo'sh tara (yashik) qaytarish hisobi
- 1C / Didox eksport
