# ROADMAP — bosqichlar va Claude Code uchun tayyor buyruqlar

**Qanday ishlatiladi:** har bir bosqichning `Buyruq` blokini nusxalab Claude Code'ga yuboring. Bitta bosqich tugab, GitHub Actions yashil bo'lgach — keyingisi.
Har bir bosqich oxirida Claude Code `docs/PROGRESS.md` ni yangilaydi.

| # | Bosqich | Natija |
|---|---|---|
| B01 | Monorepo skeleti + CI | ✅ |
| B02 | Dizayn tizimi va UI komponentlar | ✅ |
| B03 | Backend asos + baza | ✅ |
| B04 | Auth, rollar, layoutlar | ✅ |
| B05 | Avtomatik deploy | ✅ |
| B06 | **v2 qayta tuzilish** | mijoz → **diler** ilovasi, magazinlar, 5-ilova **SMY**, yangi holat mashinasi, SMY belgisi |
| B07 | Oylik obuna (SMY ilovasi) | muddat tugasa tizim to'xtaydi |
| B08 | Katalog va narxlar | premium mahsulot kartalari, admin mahsulot/narx |
| B09 | Magazinlar va xarita | Yandex v3, "Denov, Amir Temur ko'chasi, 11-uy", magazinlar ro'yxati/xaritasi |
| B10 | **Diler: buyurtma olish** | savat → magazin → omborga yuborish, offline, chek, buyurtmalarim |
| B11 | Admin: nazorat va tasdiqlash | Kanban, tahrir, majburiy tuzatish (ixtiyoriy tasdiq) |
| B12 | Ombor: qabul, yig'ish, kuryerga berish | admin kutilmaydi |
| B13 | Admin dispetcher | xarita + drag & drop |
| B14 | Kuryer ilovasi + yetkazish cheki | qabul → Yandex → topshirish → chek |
| B15 | Jonli GPS kuzatuv | admin va diler kuryerni jonli ko'radi |
| B16 | Bildirishnomalar + Telegram bot | push, bot (token admin ilovasidan) |
| B17 | To'liq Moliya bo'limi | to'lovlar, qarzdorlar, kassa, xarajatlar, foyda |
| B18 | Dashboard, xarita, **Faoliyat hisoboti** | "bugun kim nima qildi", magazinlar xaritasi |
| B19 | PWA sayqal + tezlik | offline, 3 til, Lighthouse, bundle nazorati |
| B20 | Sinov va ishga tushirish | E2E, xavfsizlik, zaxira |
| B21+ | Kengaytmalar | Click/Payme, App Store (magazin ilovasi va GPS qurilma — kerak emas, #126) |

> **v2 (2026-12-08):** mijoz talabi bilan jarayon o'zgardi — avval `docs/00-V2-OZGARISHLAR.md` ni o'qing. B06 dan boshlab raqamlar yangilandi.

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

## B06 — v2 qayta tuzilish
```
docs/00-V2-OZGARISHLAR.md ni to'liq o'qi (u boshqa hujjatlardan ustun), keyin docs/13 §11, docs/15 §B. B06:
- apps/mijoz → apps/diler (base /diler/, PWA scope /diler/, nomi "BARFF Diler", ikonkasi butilka); packages/shared/apps.ts, portal, deploy.yml, testlar — hammasida yangilansin. Eski /mijoz/ manzili /diler/ ga 301 (.htaccess).
- Rollar: DEALER → AGENT; VENDOR va ACCOUNTANT qo'shilsin (shared, baza enum, seed, auth testlari). Har bir ilova faqat o'z rollarini kiritadi (Diler — AGENT; SMY — VENDOR).
- Baza migratsiyasi (docs/00 §6): dealers → shops (yangi ustunlar), orders.shop_id/agent_id/source/created_lat/created_lng/created_distance_m/offline_created_at/receipt_code, ledger_entries.shop_id, dealer_members va dealer_applications olib tashlanadi; settings kalitlari; seed yangilanadi (MOCK magazinlar Denov/Termiz koordinatalari bilan).
- order-machine v2 (docs/00 §5) + require_admin_confirmation sozlamasi + NEW→PICKING da avtomatik CONFIRMED hodisasi; to'liq unit testlar (har bir rol × har bir o'tish, sozlama yoqilgan/o'chirilgan).
- apps/smy — 5-ilova skeleti: /smy/, "SMY Control", faqat VENDOR, o'z manifesti; portalda ko'rinmaydi. `node server.js vendor:create --phone ...` CLI.
- packages/ui/brand/SmyMark.tsx (docs/15 §B) — 4 ilovaning hammasiga (tab bar ichida o'ng pastda / sidebar pastida / login pastida) ulansin; Playwright skrinshot testi: belgi hech narsani to'smaydi (360/390/768/1280).
- /apply (diler arizasi) sahifasi olib tashlanadi.
- docs/06 dagi Mijoz bo'limi docs/13 ga havola bilan almashtirilsin.
Faqat B06. Commit: "B06: v2 qayta tuzilish".
```

## B07 — Oylik obuna (litsenziya)
```
docs/09-OBUNA-LITSENZIYA.md ni to'liq o'qi. B07:
- packages/shared/subscription.ts — getSubscriptionState(now, sub) (ACTIVE / EXPIRING / GRACE / SUSPENDED) + to'liq unit testlar (chegaraviy sanalar, Asia/Tashkent, manual_lock).
- Baza: subscription, subscription_payments, subscription_events (migratsiya); seed: 30 kunlik ACTIVE (MOCK).
- HMAC imzo (LICENSE_SECRET), imzo buzilsa → SUSPENDED + TAMPER_DETECTED + VENDOR'ga Telegram.
- VENDOR xodimlar ro'yxatida ko'rinmaydi, o'zgartirib bo'lmaydi (CLI B06 da).
- Global middleware: SUSPENDED da 402 SUBSCRIPTION_EXPIRED (istisnolar §3), 60 s kesh.
- API: /license/status, /license/payments, /vendor/* (docs/09 §6), kvitansiya PDF.
- packages/core: 402 ni ushlash, /license/status ni ochilishda va 5 daqiqada tekshirish; packages/ui: SubscriptionBanner (EXPIRING sariq, GRACE qizil — faqat ADMIN/OWNER), SuspendedScreen (rolga qarab matn) — 4 ilovaga ulansin.
- **SMY ilovasi (apps/smy)**: obuna holati kartasi, uzaytirish, to'lovlar va kvitansiya, sozlamalar, bloklash, foydalanish statistikasi, tizim salomatligi (versiya, oxirgi deploy, xatolar soni) — docs/09 §7 dizayni SMY ilovasida. Admin ilovasida faqat Sozlamalar → Obuna (ADMIN/OWNER, ko'rish).
- Cron: 7/3/1 kun, GRACE, SUSPENDED eslatmalari (push + Telegram; B15 tayyor bo'lmaguncha — navbatga yoziladi).
- .env.example ga LICENSE_SECRET, VENDOR_TELEGRAM_CHAT_ID.
- Testlar: har bir holatda API javobi, istisno endpointlar ishlashi, imzo buzilishi, uzaytirish muddati to'g'ri hisoblanishi (muddati o'tgan bo'lsa bugundan, o'tmagan bo'lsa paid_until dan).
Faqat B07. Commit: "B07: oylik obuna".
```

## B08 — Katalog va narxlar
```
docs/13 §3-4, docs/05 va design/preview.html ni o'qi. B08:
- API: products, categories (AGENT narxi magazinning price_list'i bo'yicha `?shopId=`, magazin tanlanmagan bo'lsa standart narx turi; qoldiq faqat IN_STOCK/LOW/OUT), admin CRUD, narx turlari ommaviy tahrir, rasm yuklash (/files; build paytida 200/400/800 WebP).
- Diler ilovasi: Katalog (docs/13 §3) — premium kartalar (ta'm rangli fon + dog', soya, "Kam qoldi"/"Tugagan"), qidiruv (150 ms), chiplar, + → Stepper (spring), raqam klaviaturasi Sheet'i, mahsulot Sheet'i, virtualizatsiya; savat (§4) Zustand + persist, suzuvchi savat paneli, Undo; planshetda 2 ustun (katalog + savat).
- Ombor/Admin uchun katalog keshini IndexedDB'ga saqlash (packages/core/offline) — B10 offline uchun asos.
- Admin: mahsulotlar jadvali, forma, narx turlari jadvali.
- Bundle hajmi va INP talablari (docs/15 §C) — size-limit CI'ga qo'shilsin.
Faqat B08. Commit: "B08: katalog va narxlar".
```

## B09 — Magazinlar va xarita
```
docs/13 §5.1, §6, §7, §11 ni to'liq o'qi. B09:
- packages/ui/map: loadYmaps (Yandex JS API v3, ymaps3 + @yandex/ymaps3-reactify + @yandex/ymaps3-types, dinamik bir martalik yuklash), MapView (o'z stil — yorug'/qorong'i customization, shisha boshqaruvlar), SVG markerlar, klasterlash, NavigateButton.
- AddressPicker: markazda qotgan pin (ko'tarilish/tushish animatsiyasi), to'xtagandan 500 ms keyin teskari geokodlash (AbortController, kesh), qidiruv/suggest, "Mening joyim" (aniqlik ogohlantirishi), uy raqami topilmasa qo'lda kiritish, geo_precision.
- packages/shared/address-format.ts: Yandex (lang=ru_RU) komponentlari → "Denov, Amir Temur ko'chasi, 11-uy" (kirill→lotin, ko'cha turlari, uy/bino) + ≥40 haqiqiy namuna testi.
- API: /geo/reverse, /geo/suggest (server proksi, kalit brauzerga chiqmaydi, geo_cache 90 kun, rate limit); **bepul Yandex kaliti** — docs/13 §7.1: geo_usage hisoblagichi, 80% da adminga ogohlantirish, 100% da AddressPicker qo'lda rejimga o'tadi; /shops CRUD, /shops/sync, dublikat tekshiruvi (50 m + nom/telefon o'xshashligi → 409 SHOP_DUPLICATE_SUSPECT), shop_change_requests.
- Diler ilovasi: Magazinlar (barcha dilerlar barcha magazinlarni ko'radi; "Mening" — filtr) (ro'yxat ⇄ xarita, filtrlar, yaqinlik), magazin sahifasi, "Yangi magazin" Sheet'i (docs/13 §5.1 B).
- Xarita yorliqlari uchun uz_UZ qo'llab-quvvatlanishini tekshir, natijani docs/SAVOLLAR.md ga yoz.
Faqat B09. Commit: "B09: magazinlar va xarita".
```

## B10 — Diler: buyurtma olish
```
docs/13 (to'liq), docs/14, docs/00 §5 ni o'qi. B10:
- Bosh ekran (§2), A va B oqimlar, Rasmiylashtirish bitta ekranda 4 blok (§5): magazin (saqlangan/yangi), yetkazish, to'lov (qarz limiti), izoh; SwipeToConfirm "Omborga yuborish"; muvaffaqiyat ekrani.
- API: POST /orders (Idempotency-Key, narx muzlatish, minimal summa, qarz limiti, raqam BRF-YYMMDD-NNNN, GPS tamg'asi + created_distance_m, offline_created_at, order_events + activity_log); /agent/home, /agent/orders, /agent/stats; GET /orders/:id (events); GET /sync?since=.
- Offline-first (§9): IndexedDB kesh (katalog, narx, magazinlar), outbox (buyurtma + yangi magazin, client_id almashtirish), Background Sync / online hodisasi, "Yuborilmaganlar" ekrani, narx farqi qoidasi.
- Buyurtmalarim (§8): tablar, timeline, PICK_ISSUE kartasi (Diler davom ettira oladi), NEW da tahrir/bekor qilish.
- packages/core/realtime.ts: aqlli polling (faol 10 s, fonda to'xtaydi).
- Buyurtma cheki (docs/14): Receipt komponenti (ekran/PNG/ESC-POS), ulashish (Web Share), havola/QR + portal'da /c/:code sahifasi, Bluetooth printer (faqat Android, iOS'da yashirin), PDF; receipts jadvali va API; admin sozlamalari.
- docs/13 §12 sifat mezonlarining hammasi Playwright bilan tekshirilsin.
Faqat B10. Commit: "B10: diler buyurtma olish".
```

## B11 — Admin: nazorat va tasdiqlash
```
B11: docs/00 §4-5, docs/02 §4.2 va docs/06 /admin/orders, /admin/orders/:id. Admin — to'liq nazorat: ko'radi, xohlasa tasdiqlaydi/tahrirlaydi; tasdig'i majburiy emas (require_admin_confirmation sozlamasi).
- API: POST /orders/:id/transition (yagona yo'l, If-Match version, tranzaksiya: status + order_events + stock bandlash FOR UPDATE), PATCH /orders/:id (NEW/PICK_ISSUE da tahrir).
- Web: Kanban ⇄ Jadval, filtrlar, qidiruv, yangi buyurtma ovozi; tafsilot: magazin kartasi (qarz/limit), buyurtmani olgan diler, "magazindan uzoqda" belgisi, xaritada manzil, qator bo'yicha qoldiq, Tasdiqlash / Tahrirlash / Rad etish (sabab), klaviatura yorliqlari. Telefonda Kanban → tablar.
- Majburiy holat tuzatish (sabab, audit), istalgan faol buyurtmani tahrirlash; Kanban'da kim harakat qilganini ko'rsatish ("Ombor qabul qildi — Bobur, 09:31").
- Testlar: bir vaqtda ikki tasdiqlash (409), yetarli bo'lmagan qoldiq.
Faqat B11. Commit: "B11: admin tasdiqlash".
```

## B12 — Ombor: qabul, yig'ish, kuryerga berish
```
B12: docs/00 §4-5, docs/02 §4.3 va docs/06 Ombor. Ombor admin kutmasdan ishlaydi.
- Navbatga NEW buyurtmalar ham keladi: "Qabul qilib yig'ish" (NEW→PICKING, avtomatik CONFIRMED, qoldiq band qilinadi); require_admin_confirmation yoqilgan bo'lsa faqat CONFIRMED lar.
- Ombordan kuryerga berish: READY → ASSIGNED (bo'sh kuryerlar ro'yxati, yuklamasi bilan), kuryerni almashtirish, FAILED → READY.
- API: /warehouse/queue, /warehouse/pick-list, PICKING / PICK_ISSUE / READY o'tishlari (picked_qty), /stock, /stock/movements.
- Web planshet: navbat, kunlik jami, yig'ish ekrani (preview.html "Ombor planshet"), kamomad oqimi, "Tayyor" faqat hammasi belgilanganda, tayyor yuk rasmi (ixtiyoriy).
- Nakladnoy PDF (pdfmake, BARFF logo, rekvizitlar settings'dan).
Faqat B12. Commit: "B12: ombor".
```

## B13 — Admin dispetcher
```
B13: docs/02 §4.4 va docs/06 /admin/dispatch.
- API: /admin/couriers (holat, yuklama), POST /orders/:id/assign, delivery_trips (bir nechta buyurtma bitta reysga), kuryer almashtirish.
- Web: 3 panelli dispetcher (Tayyor ro'yxat · Yandex xarita nuqtalari · kuryerlar), drag & drop (dnd-kit) va belgilab biriktirish; planshetda ham ishlasin.
Faqat B13. Commit: "B13: dispetcher".
```

## B14 — Kuryer ilovasi + yetkazish cheki
```
B14: docs/02 §4.5, docs/01 §7 va docs/06 Kuryer.
- API: /courier/orders, ACCEPTED / ON_THE_WAY / DELIVERED / FAILED o'tishlari (geolokatsiya bilan), naqd summa, dalil fayllari, /courier/cash, /courier/status, /courier/location.
- Web: topshiriq kartasi (preview.html "Kuryer" ga mos: xarita, masofa, yuk, vaqt, KATTA to'lov bloki), SwipeToConfirm.
- "Qabul qilish" → NavigateButton: yandexnavi:// → 1.5 s da ochilmasa yandex.uz/maps rtext; sozlamada Navigator/Yandex Maps/Google tanlovi.
- Topshirish: naqd kiritish, PhotoCapture, SignaturePad; Yetkazilmadi sabablari; Kassa ekrani.
- Haptic (navigator.vibrate) va ovoz.
- Yetkazish cheki (docs/14): "Topshirdim" dan keyin ixtiyoriy chek — haqiqiy topshirilgan miqdorlar, olingan naqd, qarz qoldig'i, imzo; B10 dagi Receipt komponenti va usullari qayta ishlatiladi.
Faqat B14. Commit: "B14: kuryer ilovasi".
```

## B15 — Jonli GPS kuzatuv
```
docs/11-JONLI-KUZATUV-GPS.md ni to'liq o'qi. B15:
- packages/shared/tracking.ts: pickPosition() (qurilma ≤60 s → telefon ≤60 s → oxirgi ma'lum), haversine, geofence, sakrash filtri + unit testlar.
- Baza: gps_devices, positions, courier_live, tracking_alerts, order_tracking (migratsiya); positions uchun 90 kunlik tozalash (cron).
- API: /gps/ingest (ESP32, X-Device-Key, paket), /gps/osmand, /gps/traccar, /courier/location, /admin/tracking/live, /admin/tracking/:id/trail, /admin/tracking/report, /admin/gps-devices CRUD, /orders/:id/tracking (faqat ON_THE_WAY va faqat buyurtma egasiga).
- Geofence: ≤1 km "yaqinlashdi", ≤150 m "yetib keldi" (bir martalik push, order_tracking).
- Ogohlantirishlar: signal yo'qoldi, uzoq to'xtash, tezlik oshishi, quvvat uzildi.
- Kuryer ilovasi: "Ishdaman" → roziligi oynasi → watchPosition (10 s / 30 m), wakeLock, "Dam" da to'xtaydi; GPS holati indikatori.
- Admin ilovasi /admin/kuzatuv: jonli xarita (5 s, silliq interpolatsiya, yo'nalishli markerlar, ranglar), kuryerlar paneli, "kuzatib borish", marshrut, bugungi iz, tarix pleyeri (×10/×30), hisobot (km, vaqt); /admin/kuzatuv/qurilmalar.
- Diler ilovasi /diler/orders/:id (buyurtmani olgan diler) va ommaviy chek sahifasi /c/:code (magazin egasi): ON_THE_WAY da jonli xarita kartasi, masofa + ETA (Yandex multiRouter, 30 s), "Yaqinlashmoqda"/"Yetib keldi", to'liq ekran rejimi, "Sizdan oldin N ta yetkazish".
- firmware/gps-tracker/: ESP32 + GPS + A7670E (4G) PlatformIO loyihasi (docs/11 §2.1): HTTPS POST, offline bufer, dinamik interval, ACC kirishi, quvvat uzilishi; README — ulanish sxemasi va qism ro'yxati. CI da `pio run` bilan build.
- Testlar: ingest autentifikatsiyasi, manba tanlash, geofence bir martaligi, diler faqat o'z buyurtmasini kuzatishi, /c/:code faqat o'sha buyurtmani ko'rsatishi, "Dam" da telefon nuqtasi qabul qilinmasligi.
Faqat B15. Commit: "B15: jonli GPS kuzatuv".
```

## B16 — Bildirishnomalar + Telegram bot
```
B16: docs/01 §8 matritsa va docs/12-TELEGRAM-BOT.md ni to'liq o'qi.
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
- Diler roli uchun bot xabarlari: o'z buyurtmalari holati, PICK_ISSUE, "yetkazildi"; magazin egasiga Telegram/SMS faqat B21+.
Faqat B16. Commit: "B16: bildirishnomalar va Telegram bot".
```

## B17 — To'liq Moliya bo'limi
```
docs/10-MOLIYA-VA-XARITA.md §A, docs/03 ledger_entries (v2: shop_id) va docs/02 §6 ni o'qi. B17:
- Baza: cash_accounts, cash_movements, expense_categories, expenses, payment_allocations, cash_closings, products.cost_price, ledger_entries.cash_account_id va reversal_of_id (migratsiya); ACCOUNTANT rolining ruxsatlari (docs/10 ruxsatlar jadvali).
- DELIVERED da ORDER_DEBIT + PAYMENT_CASH (kuryer kassasi orqali); dealers.balance keshi tranzaksiyada; qarz limiti; N kundan eski qarz → "Qarzga" yopiladi (sozlama).
- Admin /admin/moliya tablari: Umumiy (KPI, grafik, qarz eskirishi), To'lovlar (FIFO/qo'lda taqsimlash, storno, kvitansiya), Qarzdorlar (eslatma yuborish), Kassa (kuryerdan qabul, o'tkazma, Z-hisobot), Xarajatlar (chek rasmi), Foyda (tannarx bo'lmasa — taxmin qilinmaydi), Akt-sverka (PDF/Excel), Hisobotlar.
- Diler ilovasida magazin sahifasida: qarz, limit, harakatlar, akt-sverka PDF (magazin egasiga ulashish).
- Har bir ekran telefonda ham ishlasin (jadval → kartalar).
- Testlar: balans = SUM(ledger), kassa qoldig'i = SUM(movements), FIFO taqsimlash, storno, limit chegarasi, rol ruxsatlari.
Faqat B17. Commit: "B17: to'liq moliya".
```

## B18 — Dashboard, xarita, Faoliyat hisoboti, boshqaruv
```
B18: docs/06 Admin qolgan ekranlari va docs/10 §B (kuryerlar qatlami — courier_live dan, B14).
- /admin dashboard: KPI, savdo grafigi (Recharts, ta'm ranglari), top dilerlar/mahsulotlar, "Diqqat talab", mini-xarita.
- **Faoliyat hisoboti /admin/faoliyat** (docs/15 §A): "bugun kim nima qildi" — jami, xodim kartalari (diler/ombor/kuryer/admin ko'rsatkichlari), xodim kuni sahifasi (timeline + xarita), jonli lenta, reyting, PDF/Excel, Telegram 20:00; activity_log + daily_user_stats.
- **Magazinlar xaritasi /admin/xarita** (docs/10 §B, v2: magazinlar; qaysi diler qo'shgani filtri): barcha magazinlar Yandex xaritada, holat ranglari, aylanma bo'yicha o'lcham, klasterlash, qatlamlar (dilerlar, bugungi buyurtmalar, kuryerlar, zavod, issiqlik xaritasi), filtrlar, diler kartasi va tugmalari, joylashuvi yo'q dilerlar ro'yxati, Excel eksport; GET /admin/dealers/map (yengil GeoJSON).
- Hisobotlar: savdo, mahsulot, diler, kuryer samaradorligi, qarzlar + Excel eksport (exceljs).
- Magazinlar profili va o'zgartirish so'rovlarini tasdiqlash, dilerlar (agentlar), kuryerlar, xodimlar, sozlamalar, audit jurnali, OWNER faqat-ko'rish rejimi.
Faqat B18. Commit: "B18: dashboard, xarita va boshqaruv".
```

## B19 — PWA sayqal + tezlik
```
B19: docs/08 va docs/15 §C.
- docs/08-PWA-IPHONE.md dagi BARCHA talablarni 5 ilovada bajar va §6 tekshiruv ro'yxatini o'tkaz.
- vite-plugin-pwa har bir ilovada: o'z manifesti (nom, ikonka, scope), offline shell, katalog keshi, internet yo'q banneri, kuryer harakatlari offline navbati (internet qaytganda yuboriladi).
- Har bir ilovada /install sahifa (Android tugma, iPhone 3 qadam rasm bilan).
- To'liq tarjima: ru va uz-Cyrl.
- Animatsiyalar sayqali (sahifa o'tishlari, ro'yxat paydo bo'lishi), prefers-reduced-motion.
- Kirish imkoniyati: kontrast, focus, aria; Lighthouse: Performance, Accessibility, Best Practices, PWA ≥ 90 (telefon rejimida).
- Tezlik (docs/15 §C): Lighthouse CI, size-limit, CPU ×4 Playwright stsenariylari — Diler ilovasi birinchi navbatda.
- 360 / 390 / 768 / 1024 / 1280 kengliklarda Playwright skrinshot testlari.
Faqat B19. Commit: "B19: PWA sayqal".
```

## B20 — Sinov va ishga tushirish
```
B20:
- Playwright E2E to'liq oqim: diler magazinda buyurtma oladi (yangi magazin + xarita) → ombor admin kutmasdan qabul qiladi va yig'adi → ombor kuryerga beradi → kuryer qabul/topshirdi + chek → diler "Yetkazildi" ko'radi, magazin balansi to'g'ri, faoliyat hisobotida hamma harakat bor. Ikkinchi oqim: require_admin_confirmation yoqilgan.
- Xavfsizlik tekshiruvi: har bir endpoint uchun rol testlari (VENDOR zavod ma'lumotini ko'ra olmasligi, kuryer boshqa buyurtmani ko'ra olmasligi, /c/:code faqat bitta chek va h.k.).
- Telegram E2E (Bot API mock): token ulash → yangi buyurtma guruhga keladi → botdan tasdiqlash → ilovada CONFIRMED.
- GPS E2E (faqat kuryer telefoni, mashina GPS qurilmasi yo'q — #96, #126): soxta telefon nuqtalari → admin xaritasida kuryer harakatlanadi → diler buyurtmasida va /c/:code da masofa kamayadi → "Yetib keldi" push.
- Obuna E2E: muddat tugashi → banner → GRACE → SUSPENDED (5 ilovada SuspendedScreen) → VENDOR uzaytiradi → hammasi ishlaydi, ma'lumotlar joyida.
- Zaxira nusxa skripti + cron, tiklash yo'riqnomasi.
- MOCK ma'lumotlarni tozalash skripti, haqiqiy mahsulot va magazinlar importi (Excel shablon).
- docs/QOLLANMA.md: har bir rol uchun qisqa foydalanish qo'llanmasi.
Faqat B20. Commit: "B20: ishga tushirishga tayyor".
```

## B21+ — Kengaytmalar (keyin)
- ~~**Magazin ilovasi**~~ (magazin egasi o'zi buyurtma beradi) — **kerak emas** (mijoz qarori, #126). Buyurtmani faqat agent (diler ilovasi) oladi
- Fiskal chek (onlayn-KKM / OFD) integratsiyasi
- Click / Payme onlayn to'lov (magazin oldindan to'laydi → `payment_status=PAID`)
- Capacitor: Play Market va App Store ilovasi (native push, fon geolokatsiya)
- Ombor shtrix-kod skaneri (kamera)
- Bitta reysda marshrut optimallashtirish
- Bo'sh tara (yashik) qaytarish hisobi
- 1C / Didox eksport

## Mijoz qo'shimcha talablari (2026-12-13) — `docs/16-QOSHIMCHA-TALABLAR.md`

**Bajarish tartibi:** B25 → B27 → B22 → B23 → B24 → B26 → B28. Har bir bosqich alohida. Oldingi bosqich tugamaguncha keyingisi boshlanmaydi.
**Qoida:** `docs/16` dagi "0a. Mavjud holat" bo'limidagi ishlar **qayta qilinmaydi**. Faqat to'ldiriladi. Savollar `docs/SAVOLLAR.md` 134–142 da; ko'rsatilgan `[Qaror]` default'lari bilan ishlanadi.

## B25 — Hodim xavfsizligi: maxfiy kod, blok, murojaat, profil
```
B25: docs/16 §5, §6 (R15–R19) va docs/07 ni o'qi.
- Hodim (agent, kuryer, ombor) ilovasiga birinchi kirishda login/parol oldidan 5 xonali maxfiy kod (R17). Kod serverda faqat bcryptjs hash. Admin faqat yaratadi/yangilaydi (R19).
- 3 marta noto'g'ri → hodim bloki, "murojaat" yozuvi; faqat admin ochadi, keyin kod oynasi qayta (R18). Default: qurilmada bir marta (SAVOLLAR 140).
- Login uchun rate-limit saqlanadi. Admin Xodimlar sahifasida: Kod yaratish, Blokni ochish, Murojaatlar (badge).
- Admin o'z profilini tahrirlaydi: ism, telefon, rasm, parol (joriy parol bilan) (R16).
- Hodim rasmi: yuklash → admin ro'yxatida va hodim profilida bir xil Avatar (R15). Mijoz tomonida kesish/siqish ≤300 KB, serverda magic-bytes tekshiruvi.
- Testlar: noto'g'ri kod 3 marta → blok; hash bazada ochiq ko'rinmaydi; blok faqat admin tomonidan ochiladi; boshqa rol kodni yarata olmaydi (RBAC serverda).
Faqat B25. Commit: "B25: hodim maxfiy kodi va profil".
```

## B27 — Telegram rol kalitlari va telefon moslik
```
B27: docs/16 §8 (R23–R27) va docs/12 ni o'qi. B16 dagi guruh ulash tushunchasi shu bilan almashtiriladi.
- Bitta umumiy bot (token admin ilovasidan, docs/12 saqlanadi).
- Har bir hodim turi uchun alohida maxfiy kalit: KURYER, AGENT, OMBOR. Admin yaratadi/yangilaydi (kalit yangilanganda mavjud bog'lanishlar saqlanadi).
- Hodim botga /start va kalit yuboradi. Bot: kalit turini aniqlaydi; request_contact orqali telefonni oladi; ilovadagi hodim telefoni bilan solishtiradi (+998 normalizatsiya). Mos bo'lmasa rad. Mos bo'lsa chat_id saqlanadi.
- Admin uchun alohida kalit: botni to'liq boshqaradi (sozlash, xabarlarni o'chirish — faqat bot yuborgan xabarlar, Telegram cheklovi bilan).
- Sozlamalar: har bir xabar turi qaysi hodim turiga yuborilishi (matritsa) (R27).
- Bog'lanishni uzish tugmasi. Telefon o'zgarganda bog'lanish qayta tasdiqlanadi (SAVOLLAR 140 bilan bog'liq emas — default: ogohlantirish).
- Testlar: noto'g'ri telefon → rad; kalit bazada shifrlangan/hash; Telegram webhook secret tekshiruvi; kalit yangilangach eski kalit ishlamaydi.
Faqat B27. Commit: "B27: Telegram rol kalitlari va telefon moslik".
```

## B22 — Dizayn v5
```
B22: docs/17-DIZAYN-V5.md (mijozning master dizayn hujjati, 2026-12-14) — ASOSIY. Qo'shimcha: docs/16 §1 (R1–R5, R7), §0a. Namunalar: docs/design-refs/.
- design/tokens.css: docs/17 §1 dagi aniq ranglar (yorug' + qorong'u): asosiy ko'k #1877F2, fon #F5F7FC, sirt #FFFFFF, success/warning/danger/purple/cyan, grafik ranglari. Kuryer sariq kartasi --courier-card (warning oilasi).
- Shisha (backdrop-blur), shaffof sirt, yaltiroq gradient tugma, ambient nur — butunlay olib tashlanadi. Tekis oq sirt + juda yengil soya. Sticky header to'liq rangli, safe-area bilan (R7).
- Tipografiya shkalasi (Inter), Icon komponenti (lucide, stroke 1.8–2, o'lchamlar 16–28), Button 42/11/18, Card 17/20, StatCard (ikonka + raqam + % + sparkline), DataTable, StatusBadge (nuqta bilan), Input 44/10, Dialog 18 / telefonda Sheet.
- Layout: admin sidebar 250/76 + topbar 72 (qidiruv, bildirishnoma, til, tema, profil), planshetda yig'iladi, telefonda pastki menyu + drawer. Agent: telefon+planshet. Ombor: kompyuter+telefon. Kuryer: faqat telefon.
- Grafiklar — o'zimizning yengil SVG (Recharts emas, bundle 180 KB). Animatsiya — CSS 150–200 ms (Framer Motion emas). docs/17 §2.
- Ishlab chiqarish / Xomashyo / Partiyalar / Inventarizatsiya bo'limlari qo'shilmaydi (docs/17 §2.2, SAVOLLAR 142). Valyuta so'm.
- Testlar: 360/390/768/1024/1280/1440 skrinshot, yorug' va qorong'u; kontrast WCAG AA; rang faqat tokenlardan (CLAUDE.md 9); size-limit va e2e yashil.
Faqat B22. Commit: "B22: dizayn v5".
```

## B23 — Tezlik: birinchi kirish va menyu o'tishi
```
B23: docs/16 §2 (R6) va docs/15 §C ni o'qi.
- Sabab o'lchanadi: sovuq start (Passenger), chunk yuklanishi, ma'lumot qayta olinishi.
- App shell service worker precache (ilova qobig'i keshda).
- TanStack Query ma'lumotlari IndexedDB ga persist (ikkinchi kirish darhol, fonda yangilanadi).
- Menyu chunklari idle'da prefetch.
- API sovuq start: health ping (cron yoki tashqi, docs/DEPLOY.md ga qo'shiladi).
- Qabul: keshdan kirish ≤ 300 ms; Lighthouse Performance ≥ 90; bundle ≤ 180 KB gzip (size-limit).
Faqat B23. Commit: "B23: tezlik va kesh".
```

## B24 — Xarita sayqali
```
B24: docs/16 §4 (R8, R11–R14) va docs/10 ni o'qi. 0a bo'limidagi Sxema/Gibrid/Sputnik va yozuv yashirish allaqachon bor — ularni qayta qilmang, faqat tekshiring.
- Xarita temasi ilova temasidan mustaqil: har doim yorug' (R13).
- Sputnik/gibrid rejimida uy va ko'cha nomlari chiqadi (R14). Denov'da qamrov tekshiriladi; yetmasa mijozga aytiladi.
- Yandex logotipi va huquq yozuvi saqlanadi, eng kichik ko'rinishda; boshqa yozuvlar yo'q (R11, R12; SAVOLLAR 135).
- Pinch-zoom faqat xarita konteynerida; ilova qobig'ida o'chiriladi (touch-action + gesture hodisalari) (R8; SAVOLLAR 136).
- Yandex JS API v3 qatlam nomlari hujjatdan tekshiriladi, taxmin qilinmaydi.
Faqat B24. Commit: "B24: xarita sayqali".
```

## B26 — Yandex Navigator va kuryer ilovasi
```
B26: docs/16 §4 (R20) va §7 (R21–R22) ni o'qi.
- "Yo'l" tugmasi (agent, kuryer): yandexnavi://build_route_on_map?lat_to&lon_to. Brauzer xaritasi (docs/08 fallback) o'chiriladi.
- Navigator o'rnatilmagan bo'lsa (sahifa fokusi 1.5 s da yo'qolmasa) o'rnatish modali; o'rnatilguncha yo'l tugmasi modalni qayta ochadi; boshqa funksiyalar blok qilinmaydi (SAVOLLAR 139).
- Kuryer ilovasi faqat telefon ko'rinishi (maks ~430 px, markaz); planshet/kompyuterda "telefon uchun" eslatma (SAVOLLAR 141).
- Tepa karta: chapda aylana avatar (ingichka oq halqa), o'ngda ism va kichik "Kuryer"; sariq karta (--kuryer-accent), matn to'q rangda (WCAG AA).
- O'ngda uzunchoq tugma "Ish" (yashil) / "Dam" (qizil), matn bilan birga. Ishdaman qoidasi (SAVOLLAR 97): "Ish" ga birinchi o'tishda bir martalik rozilik.
- Ishdaman rangi allaqachon bor (0a); faqat yangi dizayn va matn qo'shiladi.
Faqat B26. Commit: "B26: Navigator va kuryer kartasi".
```

## B28 — Bildirishnoma UX
```
B28: docs/16 §3 (R9–R10) va docs/08 (ovoz, iOS) ni o'qi.
- Ilova ichidagi bildirishnoma tepadan tushadi (pastga surish bilan yopilmaydi).
- 3 soniyadan keyin o'zi yo'qoladi yoki gorizontal (chapga) surib yopiladi (SAVOLLAR 137 default'i: ikkala yo'nalish).
- Yangi bildirishnoma ovozli signal bilan (AudioContext, bir marta yoqish — docs/08). Ovoz fayli standart; mijoz fayl bersa almashtiriladi (SAVOLLAR 138).
- Testlar: tepadan animatsiya, 3 s avtoyopilish, surib yopish, reduced-motion.
Faqat B28. Commit: "B28: bildirishnoma UX".
```

## B29 — Namunalar bo'yicha bosh sahifalar
```
B29: docs/design-refs/01, 02 (kuryer bosh sahifasi) va 04 (admin boshqaruv paneli) namunalarini o'qi — uslub ilhomi, nusxa emas.
- Kuryer bosh sahifasi: salomlashuv, 2×2 ko'rsatkich (to'q rangli doira ikonka, strelka), katta "Keyingi topshiriq" tugmasi, "Mening marshrutim" (xarita + tasdiqlash), "Kunlik statistika" (7 kun ustunlari + bugungi naqd), keyin ro'yxat.
- API: `GET /courier/orders` ga `week` (7 Toshkent kuni: yetkazilgan soni, yig'ilgan naqd).
- Admin boshqaruv paneli: KPI kartalarida trend chizig'i va kechagiga nisbatan %, "Tezkor amallar" kartasi.
- Faqat haqiqiy ma'lumot: tizimda yo'q ko'rsatkich (daromad, qolgan vaqt) o'ylab topilmaydi.
Faqat B29. Commit: "B29: namunalar bo'yicha bosh sahifalar".
```

## B30 — Sodda mahsulot qo'shish
```
B30: mijoz talabi (2026-12-14): "mahsulot joylash judayam murakkab".
- Bitta oddiy forma: rasm, nomi, hajmi yoki og'irligi (ml / litr / gramm / kilo), bir blokda nechta dona, blok narxi ↔ dona narxi, Saqlash.
- Qolgan maydonlar (kategoriya, ta'm, kirill/rus nomi, tannarx, shtrix-kod, SKU, ombor) — yopiq "Qo'shimcha sozlamalar" ichida; bo'sh bo'lsa server o'zi to'ldiradi.
- Baza: `products.measure_unit` (ml | g). Narx forma ichida — standart narx turiga yoziladi.
- Excel orqali mahsulot yuklash kartasi olib tashlanadi.
Faqat B30. Commit: "B30: sodda mahsulot qo'shish".
```

## B31 — Kuryer ilovasi namuna bo'yicha (1:1)
```
B31: mijoz talabi (2026-12-14): "kuryer ilovasi yoqmadi — xuddi rasmdagiday birga bir qil; Ish/Dam tugmasini qo'ng'iroqcha oldiga qo'y".
Namuna: docs/design-refs/05-kuryer-binafsha-namuna.png (yorug' va qorong'i).
- Binafsha urg'u faqat kuryer ilovasida (`data-accent="violet"`, tokenlar).
- Sarlavha: BARFF logo + "Kuryer ilovasi"; o'ngda «Ish / Dam» → qo'ng'iroqcha → avatar (yashil nuqta).
- 3 ko'rsatkich, "Bugungi maqsad" (progress, kubok), marshrut xaritasi (masofa, navigator), "Yangi buyurtma" (Rad etish / Qabul qilish).
- Pastki panel: Asosiy · Buyurtmalar · Statistika · Sozlamalar.
- "Rad etish": ASSIGNED → READY (kuryer), buyurtma qayta biriktiriladi.
Faqat B31. Commit: "B31: kuryer ilovasi namuna bo'yicha".
```

## B32 — Bildirishnoma ovozi (mijoz fayli)
```
B32: mijoz talabi (2026-12-14): "mana bu bildirishnoma ovozi" — BARFF_Variant_2_Warm_Duo.wav.
- Fayl MP3 ga o'giriladi (`packages/core/src/notifications/notify.mp3`), bundle'dan tashqarida, SW keshlaydi.
- `playSound` (core): bildirishnoma, kuryer yangi topshiriq, admin yangi buyurtma — shu ovoz; zaxira — WebAudio tonlari.
- iOS: birinchi bosishda ovoz ochiladi va fayl yuklanadi. 60 s takrorlanmaslik saqlanadi.
Faqat B32. Commit: "B32: bildirishnoma ovozi".
```

## B33 — Kuryer bezagi, tepadagi pardani olib tashlash
```
B33: mijoz talabi (2026-12-14): kartalar va "Bugungi maqsad" ixcham; sarlavhaga xira fon; pastki menyu chiroyli;
barcha ilovalarda tepadagi oq xira parda olib tashlansin.
- `StatusBarScrim` o'chirildi (barcha ilovalar, kirish sahifasi ham).
- Kuryer: 3 ko'rsatkich ~80px, maqsad kartasi ~120px; sarlavha `bg-header-soft` + oq chip tugmalar.
- `BottomTabBar variant="accent"` (kuryer): yumaloq panel, faol bo'lim to'liq rangli kapsula.
Faqat B33. Commit: "B33: kuryer bezagi, tepadagi parda olib tashlandi".
```

## B34 — iOS 26: tepadagi qatlam va pastki menyu
```
B34: mijoz skrinshoti (2026-12-14): tepada hali oq xira parda; pastki menyu katta, ekran pastidan ajralgan.
- `html` foni va `theme-color` = sarlavha rangi (`--header-bg`); kuryerda barcha sarlavhalar och binafsha.
- iOS 26 pastki bo'shliq: `measureViewportGap` → `--vp-gap-bottom`, `--safe-bottom` ikki marta hisoblanmaydi.
- Menyu ostida oq "etak"; kuryer menyusi ingichkaroq (ikonkalar o'lchami o'zgarmagan).
Faqat B34. Commit: "B34: iOS 26 — tepadagi qatlam va pastki menyu".
```

## B35 — Kategoriya xatosi, SMY belgisi, "Ilova haqida"
```
B35: talab (2026-12-14):
- Mahsulot saqlashda "Kategoriya yo'q", ro'yxat bo'sh → server "Umumiy" ni o'zi yaratadi; formada "Yangi kategoriya".
- SMY belgisini butun ilovadan olib tashlash.
- Barcha ilovalar Sozlamalarida "Ilova haqida": xato/kamchilikni yaratuvchiga yuborish matni + Telegram.
Faqat B35. Commit: "B35: kategoriya xatosi, SMY belgisi olib tashlandi, Ilova haqida".
```

## B36 — Admin: Telegram sozlamalari (telefonda)
```
B36: talab (2026-12-14): "telegram sozlamalari dabdala, yoqib-o'chirish tugmalari yarmi ko'rinmaydi, ishlamaydi".
- Hodisa × guruh va hodisa × hodim jadvallari (min 480px, gorizontal siljish) → `RouteMatrix`:
  tepada qabul qiluvchi (SegmentedControl), ostida hodisalar ro'yxati, o'ngda kalit.
Faqat B36. Commit: "B36: Telegram sozlamalari telefonda".
```


## B37 — Agent: xaritani kattalashtirish va X tugmasi
```
B37: talab (2026-12-14): magazin qo'shishda xaritani kattalashtirish, tepa-chapda mayda dumaloq rangli X bilan qaytish.
- `AddressPicker`: chap-tepada "kattalashtirish" tugmasi → xarita butun ekranga; tepa-chapda kichik dumaloq
  ko'k (grad-primary) X — kichraytiradi; pastda "Shu yerni tanlash". Esc ham yopadi (Sheet yopilmaydi).
Faqat B37. Commit: "B37: xaritani kattalashtirish va X tugmasi".
```

## B38 — Ombor: "Tayyor" dan keyin kuryerga yuborish
```
B38: talab (2026-12-14): ombor yig'ib "Tayyor" bosganda avtomatik "kuryerga yuborish" chiqsin.
- PickPage: READY muvaffaqiyatli → navbatga qaytmaydi; yangilangan buyurtma READY bo'lgach CourierSheet o'zi ochiladi.
- Kuryer biriktirilsa → navbatga qaytadi; oyna yopilsa — sahifada "Kuryerga berish" tugmasi qoladi.
Faqat B38. Commit: "B38: Tayyor dan keyin kuryer tanlash".
```

## B39 — Yetkazish dalili (rasm + imzo) admin va agentda
```
B39: talab (2026-12-14): kuryer topshirganda olgan yuk rasmi va imzo admin va agentning yetkazilgan buyurtmasida ko'rinsin.
- API: `OrderDetail.deliveryProof` (oxirgi DELIVERED hodisasidan: photoUrl, signatureUrl, receivedBy, at).
- `/files/proofs|signatures/:name` — AGENT ham o'qiydi.
- core `DeliveryProofCard` → admin `OrderDetailPage` va diler `OrderPage`.
Faqat B39. Commit: "B39: yetkazish rasmi va imzosi admin va agentda".
```

## B40 — Agent buyurtmasida qisman to'lov
```
B40: talab (2026-12-14): agent buyurtma olganda — naqd / karta / qarz / kuryerga; masalan yarmi hozir, qolgani qarz yoki kuryerga.
- `orderCreateSchema.prepaid {method: CASH|CARD, amount}`; qolgani — `paymentMethod` (CASH=kuryer, CREDIT=qarz, TRANSFER).
- Server: jurnal (PAYMENT_CASH / PAYMENT_TRANSFER), buyurtmaga taqsimot, paidAmount, magazin balansi; qarz limiti faqat qolganiga.
- Diler Rasmiylashtirish: "Hozir olindi: Yo'q / Naqd / Karta" + summa (To'liq / Yarmi) + "Qolgani".
- Admin va agent buyurtma sahifasida "To'langan: X · qolgani: Y".
Faqat B40. Commit: "B40: agent buyurtmasida qisman to'lov".
```

## B41 — Agent ilovasi namuna bo'yicha (docs/design-refs/06, 07)
```
B41: talab (2026-12-14): agent ilovasi telefon va planshet namunasi bo'yicha 1:1; uzun "BARFF bilan biznesingiz..." reklama oynasi — yo'q.
- Binafsha mavzu (`data-accent="violet"`), sarlavha: logo, qidiruv (planshet), qo'ng'iroqcha, avatar.
- "Bugungi reja" slayderi (3 slayd, nuqtalar), 4 ko'rsatkich (+% kechaga nisbatan, planshetda kichik grafik),
  "So'nggi buyurtmalar", planshetda "Savdo dinamikasi" (7 kun, SVG).
- Pastki panel: Bosh sahifa · Statistika · (+) Yangi buyurtma · Mijozlar · Sozlamalar; planshetda ham (suzuvchi).
- API: /agent/home `yesterday`, `days` (7 kun: savdo, buyurtma, yangi mijoz, yetkazilgan).
Faqat B41. Commit: "B41: agent ilovasi namuna bo'yicha".
```

## B42 — Agent pastki menyusi: Mahsulotlar
```
B42: talab (2026-12-14): pastki menyuda Statistika o'rniga Mahsulotlar (katalog); Statistika — Sozlamalar ichida.
Faqat B42. Commit: "B42: agent pastki menyusi — Statistika o'rniga Mahsulotlar, Statistika Sozlamalarda".
```

## B43 — Agent buyurtma cheki
```
B43: talab (2026-12-14): agent buyurtma olganda — nimalar va qaysi kunga yetkaziladi — chek, magazin egasiga.
- Cheklar (agent + kuryer) standart yoqiq: migratsiya 0018; admin o'chira oladi.
- Chekda "Yetkazish kuni: 09.12.2026, chorshanba" va "Vaqti: 09:00–12:00".
Faqat B43.
```

## B44 — Nakladnoy kuryer ilovasida
```
B44: talab (2026-12-14): ombor nakladnoyni qog'ozda kuryerga beradi, nakladnoy kuryer ilovasiga ham boradi.
- GET /orders/:id/invoice.pdf — kuryer (o'ziga biriktirilgan) va agent (o'z buyurtmasi) ham.
- Nakladnoy oynasi (core InvoiceSheet): oldindan ko'rish, printerdan, rasm, PDF; ombor tugmalari shu oynani ochadi.
Faqat B44.
```

## B45 — Hujjatlar arxivi
```
B45: talab (2026-12-14): cheklar va nakladnoylar ilovada saqlanadi, istalgan vaqt PDF, printer, rasm.
- core OrderDocuments ("Hujjatlar"): nakladnoy + berilgan cheklar (GET /orders/:id/receipts) — kuryer, agent, admin buyurtma sahifalarida.
- pdf.js (lazy) — nakladnoy rasm va chop etish uchun; chek rasmi ulashib bo'lmasa yuklab olinadi.
Faqat B45.
```

## B46 — Ilova ikonkalari (mijoz rasmi)
```
B46: talab (2026-12-14): AGENT, ADMIN, KURIER, OMBOR ikonkalari — mijoz bergan rasmdan.
- Manba: assets/brand/app-icons-source.jpg; skript: scripts/app-icons-from-art.py (+ gen-splash.mjs).
- icon-192/512, apple-touch-icon-180, maskable-512, boot.webp, favicon.svg, iOS splash ekranlari.
Faqat B46.
```

## B47 — Yetkazish rasmi/imzo (401 tuzatish)
```
B47: talab (2026-12-14): admin panelda kuryer rasmi va imzosi ko'rinmaydi, bosilsa UNAUTHORIZED.
- core useAuthImage/AuthImage: himoyalangan fayllar sessiya bilan (Bearer) yuklanadi; katta ko'rinish Sheet'da.
Faqat B47.
```

## B48 — Agent bosh sahifasi: safe-area va "Bugungi reja" rasmi
```
B48: talab (2026-12-14): agent bosh sahifasi tepasi iPhone soati ostida qoladi; rasm 1–2 s kech chiqadi.
Faqat B48.
```

## B49 — Kuryer avtomobil raqami O'zbekiston raqami ko'rinishida
```
B49: talab (2026-12-14): raqam terilganda ichi to'lsin, haqiqiy raqamga o'xshasin, bayroq + UZ, qora qalin shrift.
- shared plate.ts (formatlash/tekshirish), ui PlateInput + PlateBadge; admin xodim formasi va ro'yxatlarida.
Faqat B49.
```

## B50 — "Ilova haqida" matni faqat SMY (obuna nazoratchisi) dan
```
B50: talab (2026-12-14): barcha ilovalardagi "Ilova haqida" matnini faqat obunani yoqib beradigan control o'zgartiradi.
- settings `app_about`; GET /about (hamma), PUT /vendor/about (faqat VENDOR, audit).
- SMY → Boshqaruv: sarlavha, matn, Telegram + ko'rinishi; boshqa ilovalarda faqat o'qish.
Faqat B50.
```
## B51 — Ombor: yuborilgan buyurtmalar tarixi, kuryer holati va dalillar
```
B51: talab (2026-12-14): ombor yuborilgan buyurtmalar tarixini, kuryer qayerda, yetkazdimi, kuryer yuborgan rasm, chek, imzoni ko'rsin.
- GET /warehouse/sent (kuryerda / yetkazildi / muammoli); omborchi doirasi ombordan chiqqan holatlarni ham ko'radi (faqat ko'rish).
- Ombor → Yuborilganlar va tafsilot: kuryer (rasm, raqam, qo'ng'iroq), jonli xarita (yo'lda), yetkazish dalili, hujjatlar, holatlar tarixi.
Faqat B51.
```
## B52 — Ombor: kamomad xabari adminga
```
B52: talab (2026-12-14): ombor kamomadni adminga ma'lumot sifatida yubora olsin.
- shortage_reports jadvali (0019); POST/GET /warehouse/shortage-reports, POST .../:id/seen (admin/menejer).
- Qoldiq ekranida "Kamomad" tugmasi: omborchi — mahsulot + blok + izoh bilan yuboradi; admin — ro'yxat, yangi soni, "Ko'rildi".
- Admin/menejerga bildirishnoma (+ Telegram ulangan bo'lsa).
Faqat B52.
```
## B53 — Xodimlar surati barcha ilovalarda
```
B53: talab (2026-12-14): barcha xodimlar surati barcha ilovalarda bir-biriga ko'rinsin.
- GET /staff/directory (VENDOR dan tashqari hamma); Sozlamalar → "Xodimlar": rasm, ism, rol, raqam, qo'ng'iroq, qidiruv.
- Rasm: ombor kuryer tanlashda, agent buyurtmasida kuryer, ombor "Yuborilganlar".
Faqat B53.
```
## B54 — Ichki chat (barchaga / tanlangan xodimga), sarlavhada ikonka va qizil hisoblagich
```
B54: talab (2026-12-14): ilovalarga ichki chat — barchaga, rolga (kuryerlar, omborchilar, agentlar…)
yoki kerakli xodimga yozish.
- chat_messages, chat_reads jadvallari; GET /chat/threads, GET/POST /chat/messages, POST /chat/read
  (VENDOR dan tashqari hamma).
- Sarlavhada chat belgisi: Kuryer — «Ish/Dam» va rasm orasida; Ombor — chat → qo'ng'iroqcha → rasm;
  boshqa ilovalarda qo'ng'iroqcha oldida. O'qilmaganlar — qizil raqam.
- Yangi xabar kelganda ekran tepasidan tushadigan oyna (har sahifada); yopilgach raqam qoladi.
- /chat: suhbatlar, «Yozish» (Barchaga / guruh / xodim), yozishma.
Faqat B54.
```
## B55 — Kuryer: telefon yonga burilsa ham ilova tik qoladi
```
B55: talab (2026-12-15): kuryer ilovasi telefon yonga burilganda burilmasin.
- Android (o'rnatilgan PWA): screen.orientation.lock('portrait'); manifest — portrait.
- iPhone (lock yo'q): yotiq holatda body 90° aylantiriladi — ekran tik holicha qoladi.
Faqat B55.
```
## B56 — Kuryer xaritasi: men → manzil chizig'i to'liq ko'rinadi
```
B56: talab (2026-12-15): bosh sahifadagi xaritada chiziq va ikki nuqta xaritadan chiqib ketmasin.
- MapView `fit` (nuqtalar + chekka joy): ikkala nuqta doim xarita ichida, GPS o'zgarsa qayta sig'diriladi.
Faqat B56.
```

## B57 — Qarzlar bo'limi (Admin, Ombor, Agent)
```
B57: talab (2026-12-15): qarzdorlar ro'yxati va har birining to'liq tarixi.
- Ro'yxat: magazin, egasi, qarz, to'lov muddati (o'tgan — qizil); filtr: hammasi / muddati o'tgan / yaqin.
- Magazin: ochiq qarzlar (buyurtma, kim yozgan, kuryer, sana), pul qabul qilish (qisman — qolgani
  qarz bo'lib qoladi), muddatni uzaytirish, o'zgarishlar tarixi (kim, qaysi xodim, qachon).
- Ombor va Admin: pastki menyuda, planshet/kompyuterda yon menyuda. Agent: bosh sahifada
  "Yangi mijozlar" o'rniga "Qarzlar" kartasi; yangi mijozlar — Mijozlar bo'limida.
Faqat B57.
```
## B58 — AI va bot himoyasi (SMY AI GUARD)
```
B58: talab (2026-12-15, mijoz matni "SMY AI GUARD"): ilovaning ichki texnik ma'lumotlarini AI
kraulerlar va avtomatik yig'uvchilardan himoya qilish — ilova ishiga xalal bermasdan.
- robots.txt (hamma uchun yopiq), ai.txt, /.well-known/ai-policy.json: faqat nom, vazifa, dasturchi.
- .htaccess: AI kraulerlar va SEO yig'uvchilar → 403 (toifalar alohida bloklarda); siyosat
  fayllari, /api, Telegram va havola ko'rinishi botlari ochiq. X-Robots-Tag: noindex (veb + API).
- Maxfiy fayllar ro'yxati kengaytirildi: zaxira, arxiv, baza nusxasi, sozlama fayllari.
Faqat B58.
```
## B59 — Android ilovalari (TWA)
```
B59: talab (2026-12-15): barcha ilovalarning Android ilovasi; saytga yangi versiya chiqsa ilova
o'zi yangilansin — APK qayta yig'ilmasin va qayta o'rnatilmasin.
- 5 ta APK (TWA — sayt qobig'i): Agent, Admin, Ombor, Kuryer, SMY. GitHub Actions yig'adi.
- Imzo kaliti repoga tushmaydi (faqat parol bilan shifrlangan nusxa); assetlinks.json.
- APK saytdan yuklanadi (/apk/…), O'rnatish sahifasida tugma. Yo'riqnoma: docs/ANDROID.md.
Faqat B59.
```
## B60 — Kirish, yuklanish ekrani va sensor tuzatishlari
```
B60: talab (2026-12-15): boshqa ilova paroli terilsa — "Bu ilova ... uchun" oynasi emas, oddiy
"login yoki parol xato"; kirish oynasi animatsiyali; ikonka o'rniga har ilovaga o'z yuklanish
ekrani (rang + SVG); admin Sozlamalar / Ko'proq yonga surilmasin; bosh sahifa xaritasi ustida
ham sahifa surilsin; kuryer xaritasida chiziq yo'l bo'ylab (bo'lmasa egri).
Faqat B60.
```
## B61 — Admin profili: pochta va parolni pochta orqali tiklash
```
B61: talab (2026-12-15): admin o'z ismi, telefoni, parolini o'zgartiradi (B25 da bor) va profiliga
elektron pochta qo'shadi; parolni unutsa — pochta orqali tiklaydi.
- users.email (unique), password_resets (token xeshi, 30 daqiqa, bir marta).
- POST /auth/password/forgot, /auth/password/reset; admin pochta (SMTP) sozlamasi — shifrlangan.
- Admin kirish oynasida "Parolni unutdingizmi?", /forgot-password, /reset-password.
Faqat B61.
```
## B62 — Bir qurilmada kirish boshqasini chiqarib yubormasin
```
B62: talab (2026-12-15): kompyuterdan kirsa telefondan chiqib ketyapti va aksincha — bir marta
kirilgach o'z-o'zidan chiqib ketmasin.
- Sabab: refresh token almashtirilganda javob qurilmaga yetib bormasa (internet, ilova fonga
  o'tdi), eski token qayta kelardi → "o'g'irlik" deb foydalanuvchining BARCHA sessiyalari yopilardi.
- refresh_tokens.family_id, parent_id; javob yetib bormagan holat tan olinadi; o'g'irlik
  gumonida faqat shu zanjir (shu qurilma) yopiladi.
Faqat B62.
```
## B63 — Hujjatlarni kompyuterda saqlash (avtomatik + ixtiyoriy papka)
```
B63: talab (2026-12-15): kompyuterda o'rnatilgan ilova yuk rasmlari, nakladnoy, cheklar va
imzolarni internet bor paytda o'zi yuklab qo'ysin; internet bo'lmasa — qurilmadan ko'rsatsin.
"Ham avtomatik ham ixtiyoriy papka bo'lsin".
- GET /documents/manifest (kursor bilan, rol doirasida).
- Avtomatik: brauzer xotirasi (Cache Storage + IndexedDB), har 10 daqiqada va internet qaytganda.
- Ixtiyoriy papka (Chrome/Edge kompyuter): BARFF hujjatlar/<oy>/<kun raqam magazin>/.
- Oflayn: nakladnoy, rasmlar, imzo, cheklar qurilmadan.
- Qo'shimcha: kuryer Kassa tepasidagi summalar kartadan chiqib ketmasin.
Faqat B63.
```

## B64 — SMY: admin «Obuna» tugmasi; Kassa: xodimlar qo'lidagi naqd va kamomad qarzi
```
B64: talab (2026-12-15):
1) SMY Control admin ilovasidagi «Obuna» tugmasini yashira/ko'rsata olsin. Yashirilganda obuna
   (muddat, hisob, bloklash) o'z holicha ishlayveradi — faqat tugma ko'rinmaydi.
2) Admin Kassa: "Kuryerlar qo'lidagi naqd" → "Xodimlar qo'lidagi naqd", pastida Kuryer / Agent
   tugmalari — kassaga kim qancha topshirishi aniq.
3) Qabul qilishda kam berilsa (masalan 100 000 o'rniga 50 000) — qolgani xodim hisobiga qarz
   bo'lib avtomatik yoziladi, izoh bilan.
Faqat B64.
```

## B65 — To'liq tozalash: faqat xodimlar va mahsulotlar qoladi
```
B65: talab (2026-12-16): ilova tayyor — barcha yetkazilganlar, summalar, amallar 0 bo'lsin,
faqat xodimlar va mahsulotlar qolsin. Mijoz javobi: magazinlar ham o'chsin, ombor qoldig'i 0.
- Admin → Tizim sozlamalari → Ma'lumotlar → "Hammasini noldan boshlash" (tasdiq: NOLDAN).
- Avval zaxira; audit jurnaliga yoziladi.
Faqat B65.
```

## B66 — To'liq xavfsizlik tekshiruvi
```
B66: talab (2026-12-16): "tuliq tekshruvdan sinchikovlik bilan otkaz, xafsizlik tomonini judayam
jiddiy tekshir". Kod + ishlab turgan sayt (diler.barff.uz) tekshiriladi, topilganlar tuzatiladi.
Faqat B66.
```

## B67 — Rasmiylashtirish: magazin ro'yxati, yaqin magazinlar, egasining rasmi, admin o'chirish
```
B67: talab (2026-12-16): rasmiylashtirishda xarita va mayda "Boshqa magazin" o'rniga chiroyli
magazinlar ro'yxati (egasining rasmi, magazin nomi, egasining ismi); agentga yaqin ro'yxatdagi
magazinlar tavsiya sifatida tepada; magazinga egasining rasmini qo'yish; admin panelda magazinni
o'chirish. Avtomatik tanlanish — katalog tepasida tanlangan magazin (o'zgarmaydi).
Faqat B67.
```

## B68 — Rasmiylashtirish eski ko'rinishda, xarita oynasi, to'lov plitkalari, surish tugmasi
```
B68: talab (2026-12-16): rasmiylashtirishdagi magazin bloki eski ko'rinishiga qaytsin (xarita bilan),
xaritada belgi bo'lsin, "Boshqa magazin" chiroyli tugma; egasining surati atrofida ingichka
chiziq. Mijozlar xaritasida belgi ustida egasining ismi, belgi bosilganda oyna belgidan
animatsiya bilan chiqib xarita o'rtasida tursin. To'lov tugmalari surilmasin, chiroyli bo'lsin.
"Omborga yuborish" surish tugmasi animatsiyali, surilganda rangi o'zgarsin.
Faqat B68.
```

## B70 — Qarz limiti: agent mijoz sahifasida, yangi magazinda standart 2 mln
```
B70: talab (2026-12-17): agent Mijozlar bo'limida magazinni tanlab qarz limitini o'zgartira olsin;
yangi magazin qo'shishda ham limit maydoni bo'lsin, standart 2 000 000 so'm; keyin admin yoki
agent o'zgartiradi.
Faqat B70.
```

## B71 — Daftardagi eski savdolarni kiritish
```
B71: talab (2026-12-17): ilovagacha qog'ozda yozilgan savdolarni agent ilovasida kiritish.
Agent Sozlamalarda funksiyani yoqadi/o'chiradi; magazinni yaratadi yoki tanlaydi, katalogdan
mahsulot tanlaydi, sanani (kun, oy, yil) qog'ozdagiga o'zgartiradi, to'lovni qog'ozdagidek
(naqd, qarz, qisman) belgilaydi va bazaga saqlaydi. Oddiy tizimdagidek saqlanadi; admin va
omborda ko'rinadi, kuryerga chiqmaydi.
Faqat B71.
```

## B72 — Yangilanish oynasi (shesterna, chiziq, OK, zarrachalar)
```
B72: talab (2026-12-17): ilova yangilanishi kelganda ekran o'rtasida chiroyli oyna — rangli
shesterna ikonkasi va "Yangilash" tugmasi. Bosilganda shesterna aylanadi, chiziq 3 soniyada
to'ladi, to'lganda OK belgisi chiqadi va oyna mayda zarrachalarga bo'linib sochilib yo'qoladi.
Faqat B72.
```

## B73 — Daftar rejimi: tahrirlash holati va akkaunt sozlamasi
```
B73: talab (2026-12-17, video): daftar rejimi yoqilgan, lekin boshqa telefonda (shu login bilan)
rasmiylashtirishda sana va "Bazaga saqlash" chiqmayapti — oddiy buyurtmadek ishlayapti.
Faqat B73.
```


## B74 — Sozlamalarda "Ilovani yangilash" + APK bo'limi bezagi
```
B74: talab (2026-12-17): yangilanish oynasi ko'rilmay yo'qolib qolsa — barcha ilovalarning
Sozlamalarida "Ilovani yangilash" tugmasi: yangilanish bo'lsa oyna chiqadi, bo'lmasa (yoki allaqachon
yangilangan bo'lsa) chiroyli animatsiyali "Ilova oxirgi versiyada" xabari. APK yuklash bo'limi har
bir ilovaga xos rangda, Android ikonkasi bilan bezatiladi.
Faqat B74.
```

## B75 — Bonus: N blokka M blok
```
B75: talab (2026-12-17): agent ilovasida bonus — masalan 10 blokka 1 blok, 20 ga 2 (avtomatik).
Admin qoidani sozlaydi va agentlarga bonus tugmasini yoqib beradi/taqiqlaydi. Agent Sozlamalarda
yoqadi; rasmiylashtirishda bonus chiqadi, agent shu magazinga bermasa — o'chiradi.
Faqat B75.
```

## B76 — Chegirma: mahsulot foizi va blok soni bo'yicha
```
B76: talab (2026-12-17): admin yoqsa — har mahsulotga chegirma foizi, "nechi blok olsa qancha
chegirma" pog'onalari. Chegirma buyurtma summasidan avtomatik ayriladi.
Faqat B76.
```

## B78 — Sozlamalar ikonkalari: rangli, soyali 3D, maxsus SVG
```
B78: talab (2026-12-17): Sozlamalar ichidagi ikonkalar ko'rimsiz — rangli, soya bilan 3D bo'lsin,
bir qarashda nima ekani tushunarli bo'lsin; ikonkalar o'ziga xos, yangi SVG chizilsin.
Faqat B78.
```

## B79 — Ko'rinish tuzatishlari: qarz summasi, kategoriyalar, mahsulot rasmi
```
B79: talab (2026-12-17): magazin "Qarz va hisob-kitob" kartasida summa ekrandan chiqib ketmasin;
Mahsulotlar kategoriyalari surilganda ekran chetiga kirib ketmasin; mahsulot kartasidagi rasm
to'liq ko'rinsin, pastki o'ng burchakda hajm belgisi (1 L, 500 ML).
Faqat B79.
```

## B77 — Nakladnoy raqamlari, qidirish va reestr
```
B77: talab (2026-12-17): har bir buyurtmaning o'z nakladnoy raqami (1, 2, 3 ...) — ilova o'zi
hisoblaydi, o'zgartirib bo'lmaydi. Nakladnoylar bo'limida raqam terilsa o'sha nakladnoy chiqadi.
Nakladnoy BARFF zavodining namunasi bo'yicha (docs/mijoz-materiallari/2026-12-17-barff-nakladnoy-
namuna.md); kunlik reestr — zavod direktoriga hisobot (PDF, Excel).
Faqat B77.
```

## B81 — Bonus: barcha mahsulot birga (sozlamada tanlov)
```
B81: talab (2026-12-17): bonus faqat bitta mahsulotga hisoblanmasin — magazin bir buyurtmada qaysi
mahsulot olsa ham jami 10 blok bo'lsa bonus. Sozlamada "bir mahsulot uchun" yoki "barcha mahsulot
uchun" tanlovi bo'lsin.
Faqat B81.
```

## B80 — Analitika (agent + admin)
```
B80: talab (2026-12-17): agent ilovasi Mahsulotlar oynasida qidiruvni qisqartirib yoniga chiroyli
ikonkali "Analitika" tugmasi. Ichida to'liq moliya hisob-kitobi, eng ko'p sotilgan mahsulotlar
(rasm bilan), eng faol magazinlar. Shu analitika admin ilovasida ham bo'lsin.
Faqat B80.
```

## B82 — Karta rasmi qaytarildi, chegirma belgisi, bonus ikki alohida qoida
```
B82: talab (2026-12-17): mahsulot kartasidagi rasm ko'rinishini eski holiga qaytar (atrofida joy
qolmasin); hajm belgisi — qorong'i rejimda oq fon, oq rejimda hozirgidek; rasmning pastki chap
burchagida chegirma foizi qizil, kichkina (chegirma yoqilgan bo'lsa). Bonus: "barcha mahsulot birga"
va "har mahsulot alohida" — har biri alohida sozlansin va alohida yoqilsin.
Faqat B82.
```

## B83 — Qarz hisobi avtomatik (yangi buyurtma va daftar) + qarz daftari qizil
```
B83: talab (2026-12-17): agent ilovasida (yangi buyurtma ham, daftardan kiritish ham) 1 mln lik
buyurtmadan 500 ming olinsa — "olingan summa"ga 500 ming yozilganda qolgan 500 ming avtomatik qarzga
yozilsin. Qarz daftarida magazin qarz summasi qizil; muddati yaqin bo'lsa — muddat ham qizil
ogohlantirish.
Faqat B83.
```

## B84 — Ikkala bonus yoqilsa — faqat kattasi
```
B84: javob (2026-12-17): ikkala bonus qoidasi birga yoqilsa — qo'shilmasin, 1 blok (kattasi)
berilsin. "Muddati yaqin" — 3 kun qoladi.
Faqat B84.
```

## B85 — "Olingan summa" maydoni oxirigacha o'chadi
```
B85: talab (2026-12-17): rasmiylashtirishda "Olingan summa" maydonidagi raqamlarni o'chirganda oxirgi
raqam o'chmayapti (to'liq summa qaytib keladi) — oxirigacha o'chsin, yangi summa yozilsin.
Faqat B85.
```

## B86 — Nakladnoy bitta nusxa, "O'zgartirish" tugmasi, surish animatsiyasi
```
B86: talab (2026-12-17): nakladnoy PDF bitta nakladnoydan ikkita chiqyapti — bitta bo'lsin.
Yangi buyurtma tepasidagi magazin yonidagi "O'zgartirish" — rangli, soyali, fondan ajralib tursin.
"Omborga yuborish" surish tugmasi — yonib turgan rang, surilgan sari rangi almashib boradi;
oxiriga yetganda ekran o'rtasida fonsiz 3D "yuborildi" ikonkasi chiqsin.
Faqat B86.
```

## B87 — Admin ilovasida barcha ikonkalar 3D
```
B87: talab (2026-12-19): admin ilovasidagi barcha ikonkalar (175 ta) yangi 3D ko'rinishda —
rangli hajmli plitka, yaltiroq, soya; kichik belgilar plitkasiz; "Tahrirlash" — ixcham doira.
Namunalar mijozga yuborildi va tasdiqlandi ("qo'sh"). Faqat admin; boshqa ilovalar o'zgarmaydi.
Faqat B87.
```

## B88 — B87 bekor: admin ikonkalari oldingi ko'rinishga qaytdi
```
B88: talab (2026-12-19): admin ilovasidagi 3D ikonkalar yoqmadi — oldingi stilga qaytarilsin.
Faqat B88.
```

## B89 — Bonuslar bo'limi
```
B89: talab (2026-12-19): har bir berilgan bonus alohida joyga tushsin, oy oxirida nechta blok bonus
berilgani hisoblansin; agent ilovasida bonus berish/bermaslik va qaysi mahsulotdan berish tanlansin;
bonus asosiy nakladnoyda bo'lmasin — alohida bonus nakladnoy chiqsin. Agent bosh ekranidagi
kartochkalar orasida "Bonuslar" kartasi. Faqat B89.
```

## B90 — Ish vaqti sozlamasi
```
B90: talab (2026-12-19): ish vaqtini qayerdan to'g'rilash mumkin — hozir ertaga yetkazish uchun faqat
dushanba tanlanyapti (yakshanba standart dam olish kuni, admin ilovasida o'zgartiradigan joy yo'q edi).
Admin → Tizim sozlamalari → "Ish vaqti". Faqat B90.
```

## B91 — Agent bonuslari: qiymat va alohida oyna
```
B91: talab (2026-12-19): agent ilovasidagi bonus kartasida bonus bloklari narxi ham hisoblansin
(10 blok bonus — shu 10 blok narxi); kartaga bosilganda yangi "Bonuslar" oynasi ochilsin — to'liq
bonus ma'lumoti va nakladnoy olish. Faqat B91.
```

## B92 — Tanlab tozalash
```
B92: talab (2026-12-19): ilovadagi barcha narsalarni tozalash vaqtida tanlash huquqi bo'lsin —
masalan mahsulotlar va xodimlar belgilab qoldiriladi, boshqa hammasi tozalanadi. Faqat B92.
```

## B93 — To'liq tozalash: barcha ish izlari
```
B93: talab (2026-12-19): tozalashda ilovada qilingan hamma ish o'chsin — chek, nakladnoy, hammasi;
magazinlar (mijozlar) qoldirilsa ham ulardagi barcha buyurtma va cheklar o'chsin, hisoblari nol
bo'lsin. Faqat B93.
```

## B94 — Zaxira nusxalar: avtomatik, tiklash, kompyuter papkasi
```
B94: talab (2026-12-19): ilovaga biror narsa bo'lib ma'lumotlar yo'qolsa, zaxira fayli orqali
qaytaradigan joy bo'lsin — o'ta ehtiyotkorlik bilan. To'liq katta zaxira faqat shu ilovada
saqlansin va har kuni kompyuter papkasiga ham avtomatik yuklab borilsin. Faqat B94.
```

## B95 — Davlat va domen cheklovi (SMY Control boshqaradi)
```
B95: talab (2026-12-19): xarita va magazinlar faqat O'zbekistonda; IP bo'yicha davlat bloklash;
raqamlar faqat O'zbekiston raqami; domen faqat barff.uz. Davlatlarga ruxsat — O'zbekiston,
Tojikiston, Rossiya (va boshqalar): o'chirilgan davlatda ilova ishlamaydi va "ilova yaratuvchisiga
murojaat qiling" oynasi chiqadi. Hammasi SMY Control'dan yoqib-o'chiriladi. Cheklov SMY'dan
tashqari barcha ilovalarga; egasi bloklangan davlatda bo'lsa ham SMY Control ishlayveradi.
Faqat B95.
```

## B96 — Bonus daftardan kiritishda ham
```
B96: talab (2026-12-19): bonus daftardan kiritish rejimida ishlamayapti — u yerda ham ishlasin.
Faqat B96.
```

## B97 — Tozalash menyulari SMY'dan + "Noldan boshlash" USB fleshka kaliti bilan
```
B97: talab (2026-12-19): "Sinov ma'lumotlarini tozalash" va "Hammasini noldan boshlash" menyulari
SMY Control'dan yoqilsin/o'chirilsin. Noldan boshlash faqat alohida USB fleshka bilan ishlasin;
fleshka ko'rinmasa yoki tizim o'rnatilmagan bo'lsa — "ilova yaratuvchisi SMY TECHNOLOGY ga
murojaat qiling" yozuvi chiqsin. Faqat B97.
```

## B98 — SMY Control: neon dizayn, o'z kirish oynasi, Face ID
```
B98: talab (2026-12-21): SMY Control'ni namunadagi rasm (qora + yashil neon "Smart Management
System") bo'yicha qayta tuzish, funksiyalarni haqiqiy boshqaruv tizimidek joylash; videodagidek
Face ID bilan kirish; kirish bo'limi BARFF ilovalarinikidan farqli, o'ziga xos bo'lsin. Faqat B98.
```

## B99 — SMY Control: operatsion konsol, avto Face ID qulfi, disk/RAM, ovozlar
```
B99: talab (2026-12-21): tasdiqlangan konsept bo'yicha yanada chiroyli, professional; hosting
disk joyi va RAM real ko'rsatilsin; ilova ochilganda Face ID avtomatik, o'tgach ilova ochilsin
("o'ta maxfiy tizim"); yuz tekshirilayotganda xakkerlarcha ovozlar. Faqat B99.
```

## B100 — Yetkazilmagan buyurtmalar: sabab, ro'yxat, qayta yuborish, faqat admin bekor qiladi
```
B100: talab (2026-12-22): yetkazilmaganning aniq sababi ko'rinsin; omborga qaytib
"yetkazilmaganlar" ro'yxatida tursin (agent + admin); agent va admin yangi sana bilan qayta
yuborsin; faqat admin bekor qilsin — mahsulot qoldiqqa qaytsin, moliyaga yozilmasin. Faqat B100.
```

## B101 — Avans ogohlantirishi; qayta yuborishdan keyin ombor "Tayyor" bosadi
```
B101: talab (2026-12-22): avans olingan buyurtma bekor qilinganda ogohlantirish; yetkazilmagan
buyurtmani ombor faqat admin yoki agent qayta yuborgandan keyin "Tayyor" qiladi. Faqat B101.
```

## B102 — Agent "Naqd" kartasi, Android'da iPhone'dagidek ko'rinish, silliq pastki menyu
```
B102: talab (2026-12-22): agent bosh sahifasida "Sotuv hajmi" o'rniga naqd pul (davr tanlash:
bugun, 1 hafta, 1 oy, hammasi); Android APK'da ekran iPhone'dagidek; agent va kuryer pastki
menyusi silliq animatsiya bilan. Faqat B102.
```

## B103 — Xaritada joylashuv: "ruxsat berilmadi" noto'g'ri chiqishi
```
B103: talab (2026-12-22): "Yangi magazin" xaritasida joylashuv ba'zan topilmaydi va noto'g'ri
"ruxsat berilmadi" chiqadi (Android va iPhone). Ikki bosqichli aniqlash, aniq xabar, qayta
urinish. Faqat B103.
```

## B104 — Tezlik: server qayta yonishi, zaxiralar kuniga bir va 2 kun
```
B104: talab (2026-12-22): ilova qotmasdan tez ishlasin; zaxira kuniga bir marta, eskilari 2 kunda
o'chsin (serverda joy). Faqat B104.
```
- **B105** — Xarita: aniq GPS rad etilsa ham taxminiy joylashuv bilan topish; ruxsat xabari Android/iPhone yo'llari bilan. ✅
- **B106** — Yangi magazin: GPS aniqlanmasa pin joyi + qo'lda manzil bilan to'g'ridan-to'g'ri saqlash. ✅
- **B107** — Agent "Naqd": Kecha va istalgan sana. ✅
- **B108** — SMY Control: Premium Corporate dizayn (oq/qizil, qora yon menyu), yangi S logo. ✅
- **B109** — SMY Control ulagichi: BARFF alohida SMY Control'ga (smy.itcode.uz) ulanadi, eski ma'lumotlar ko'chiriladi. ✅
- **B110** — Eski SMY ilovasi va `/vendor/*` boshqaruvi BARFF'dan olib tashlandi; `/smy` → smy.itcode.uz. ✅
- **B111** — SMY'da hosting disk/RAM tarif chegarasi bo'yicha (`HOSTING_RAM_LIMIT_MB`). ✅
