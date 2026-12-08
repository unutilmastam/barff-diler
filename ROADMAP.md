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
| B06 | Katalog va narxlar | diler katalogi, admin mahsulot/narx |
| B07 | Savat, manzil, buyurtma berish | birinchi haqiqiy buyurtma |
| B08 | Diler: buyurtmalarim va kuzatish | timeline, polling |
| B09 | Admin: tekshirish va tasdiqlash | Kanban, tafsilot, bandlash |
| B10 | Ombor: yig'ish va tayyor | yig'ish varag'i, kamomad, nakladnoy |
| B11 | Dispetcher: kuryerga berish | xarita + drag & drop |
| B12 | Kuryer ilovasi | qabul → Yandex → topshirish |
| B13 | Bildirishnomalar | push, Telegram, cron |
| B14 | Moliya | balans, to'lov, qarz limiti, akt-sverka |
| B15 | Dashboard, hisobotlar, boshqaruv | KPI, Excel, dilerlar, xodimlar, audit |
| B16 | PWA sayqal | offline, 3 til, tema, animatsiya, Lighthouse |
| B17 | Sinov va ishga tushirish | E2E, xavfsizlik, zaxira, real ma'lumot |
| B18+ | Kengaytmalar | Click/Payme, Play Market/App Store, shtrix-kod |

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
- i18next: uz asosiy; ru va uz-Cyrl uchun kalitlar tayyor (tarjima B16 da).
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

## B06 — Katalog va narxlar
```
B06: docs/06 Diler Katalog, /d/product/:id va Admin /a/products, /a/price-lists.
- API: products, categories (diler o'z narx turidagi narxni ko'radi, qoldiq faqat IN_STOCK/LOW/OUT), admin CRUD, narx jadvali ommaviy tahrir, rasm yuklash (/files, brauzerda siqish).
- Web diler: qidiruv, ta'm chiplari, 2/3/4 ustunli karta to'ri, Stepper (yashik → dona hisob), skeleton, bo'sh holat. Karta dizayni preview.html "Diler · Katalog" ga mos.
- Savat holati Zustand'da (persist), suzuvchi savat paneli.
- Web admin: mahsulot jadvali (DataTable), forma, narx turlari tahrirlanadigan jadval.
Faqat B06. Commit: "B06: katalog va narxlar".
```

## B07 — Savat, manzil, buyurtma berish
```
B07: docs/02 §4.1, §6 va docs/06 /d/cart, /d/checkout, /d/success, /d/addresses.
- Yandex Maps JS API v3: MapView, AddressPicker (pin sudrash, geokoder qidiruv, "Mening joyim").
- API: /me/addresses CRUD; POST /orders (Idempotency-Key, narx muzlatish, address_snapshot, minimal summa, qarz limiti tekshiruvi, raqam BRF-YYMMDD-NNNN, qabul vaqti tugagach sana ertangi kunga).
- order_events ga birinchi yozuv; yaratish faqat order-machine orqali.
- Web: savat, rasmiylashtirish 4 qadami, muvaffaqiyat animatsiyasi.
- Testlar: limit, minimal summa, idempotentlik.
Faqat B07. Commit: "B07: buyurtma berish".
```

## B08 — Diler: buyurtmalarim va kuzatish
```
B08: docs/06 /d/orders, /d/orders/:id; docs/01 §6.
- API: GET /orders (diler filtri), GET /orders/:id (events bilan), /orders/:id/repeat, GET /sync?since= (kursor).
- packages/core/realtime.ts: aqlli polling (faol 10 s, fonda to'xtaydi), TanStack Query keshini yangilash.
- Buyurtma sahifasi: holat hero kartasi, Timeline (joriy bosqich pulsatsiya), kuryer kartasi, tarkib, NEW bo'lsa bekor qilish. preview.html "Buyurtmani kuzatish" ga mos.
Faqat B08. Commit: "B08: diler kuzatish".
```

## B09 — Admin: tekshirish va tasdiqlash
```
B09: docs/02 §4.2 va docs/06 /a/orders, /a/orders/:id.
- API: POST /orders/:id/transition (yagona yo'l, If-Match version, tranzaksiya: status + order_events + stock bandlash FOR UPDATE), PATCH /orders/:id (NEW/PICK_ISSUE da tahrir).
- Web: Kanban ⇄ Jadval, filtrlar, qidiruv, yangi buyurtma ovozi; tafsilot: diler qarz/limit, xaritada manzil, qator bo'yicha qoldiq, Tasdiqlash / Tahrirlash / Rad etish (sabab), klaviatura yorliqlari. Telefonda Kanban → tablar.
- Testlar: bir vaqtda ikki tasdiqlash (409), yetarli bo'lmagan qoldiq.
Faqat B09. Commit: "B09: admin tasdiqlash".
```

## B10 — Ombor: yig'ish va tayyor
```
B10: docs/02 §4.3 va docs/06 Ombor.
- API: /warehouse/queue, /warehouse/pick-list, PICKING / PICK_ISSUE / READY o'tishlari (picked_qty), /stock, /stock/movements.
- Web planshet: navbat, kunlik jami, yig'ish ekrani (preview.html "Ombor planshet"), kamomad oqimi, "Tayyor" faqat hammasi belgilanganda, tayyor yuk rasmi (ixtiyoriy).
- Nakladnoy PDF (pdfmake, BARFF logo, rekvizitlar settings'dan).
Faqat B10. Commit: "B10: ombor".
```

## B11 — Dispetcher: kuryerga berish
```
B11: docs/02 §4.4 va docs/06 /a/dispatch.
- API: /admin/couriers (holat, yuklama), POST /orders/:id/assign, delivery_trips (bir nechta buyurtma bitta reysga), kuryer almashtirish.
- Web: 3 panelli dispetcher (Tayyor ro'yxat · Yandex xarita nuqtalari · kuryerlar), drag & drop (dnd-kit) va belgilab biriktirish; planshetda ham ishlasin.
Faqat B11. Commit: "B11: dispetcher".
```

## B12 — Kuryer ilovasi
```
B12: docs/02 §4.5, docs/01 §7 va docs/06 Kuryer.
- API: /courier/orders, ACCEPTED / ON_THE_WAY / DELIVERED / FAILED o'tishlari (geolokatsiya bilan), naqd summa, dalil fayllari, /courier/cash, /courier/status, /courier/location.
- Web: topshiriq kartasi (preview.html "Kuryer" ga mos: xarita, masofa, yuk, vaqt, KATTA to'lov bloki), SwipeToConfirm.
- "Qabul qilish" → NavigateButton: yandexnavi:// → 1.5 s da ochilmasa yandex.uz/maps rtext; sozlamada Navigator/Yandex Maps/Google tanlovi.
- Topshirish: naqd kiritish, PhotoCapture, SignaturePad; Yetkazilmadi sabablari; Kassa ekrani.
- Haptic (navigator.vibrate) va ovoz.
Faqat B12. Commit: "B12: kuryer ilovasi".
```

## B13 — Bildirishnomalar
```
B13: docs/01 §8 matritsa.
- notifications navbati (jadval), web-push (VAPID), Telegram Bot API (admin va ombor guruhlari), ilova ichidagi qo'ng'iroqcha + /notifications.
- Service worker: push → bildirishnoma, bosilganda tegishli buyurtma ochiladi.
- iPhone uchun: push faqat o'rnatilgan PWA'da — /install sahifasiga yo'naltirish.
- Cron: /api/v1/cron/tick (X-Cron-Key) — navbat yuborish, eslatmalar (30 daq NEW, 15 daq ASSIGNED), qoldiq ogohlantirishi; docs/DEPLOY.md ga cPanel cron qatori.
Faqat B13. Commit: "B13: bildirishnomalar".
```

## B14 — Moliya
```
B14: docs/03 ledger_entries va docs/02 §6.
- DELIVERED da ORDER_DEBIT + PAYMENT_CASH; admin to'lov kiritish (/admin/payments); dealers.balance keshi tranzaksiyada; qarz limiti.
- Diler /d/balance: balans, limit progress, harakatlar, akt-sverka PDF.
- Admin: to'lovlar jurnali, qarzdorlar ro'yxati (eskirish), kuryer kassasini qabul qilish (handover).
- Testlar: balans = SUM(ledger), limit chegarasi.
Faqat B14. Commit: "B14: moliya".
```

## B15 — Dashboard, hisobotlar, boshqaruv
```
B15: docs/06 Admin qolgan ekranlari.
- /a dashboard: KPI, savdo grafigi (Recharts, ta'm ranglari), top dilerlar/mahsulotlar, "Diqqat talab".
- Hisobotlar: savdo, mahsulot, diler, kuryer samaradorligi, qarzlar + Excel eksport (exceljs).
- Dilerlar profili, arizalarni tasdiqlash (login yaratish, Telegram/SMS orqali parol), kuryerlar, xodimlar, sozlamalar, audit jurnali, OWNER faqat-ko'rish rejimi.
Faqat B15. Commit: "B15: dashboard va boshqaruv".
```

## B16 — PWA sayqal
```
B16:
- docs/08-PWA-IPHONE.md dagi BARCHA talablarni 4 ilovada bajar va §6 tekshiruv ro'yxatini o'tkaz.
- vite-plugin-pwa har bir ilovada: o'z manifesti (nom, ikonka, scope), offline shell, katalog keshi, internet yo'q banneri, kuryer harakatlari offline navbati (internet qaytganda yuboriladi).
- Har bir ilovada /install sahifa (Android tugma, iPhone 3 qadam rasm bilan).
- To'liq tarjima: ru va uz-Cyrl.
- Animatsiyalar sayqali (sahifa o'tishlari, ro'yxat paydo bo'lishi), prefers-reduced-motion.
- Kirish imkoniyati: kontrast, focus, aria; Lighthouse: Performance, Accessibility, Best Practices, PWA ≥ 90 (telefon rejimida).
- 360 / 390 / 768 / 1024 / 1280 kengliklarda Playwright skrinshot testlari.
Faqat B16. Commit: "B16: PWA sayqal".
```

## B17 — Sinov va ishga tushirish
```
B17:
- Playwright E2E to'liq oqim: diler buyurtma → admin tasdiq → ombor tayyor → admin kuryerga → kuryer qabul/topshirdi → diler "Yetkazildi" ko'radi, balans to'g'ri.
- Xavfsizlik tekshiruvi: har bir endpoint uchun rol testlari (boshqa dilerning buyurtmasini ko'ra olmaslik va h.k.).
- Zaxira nusxa skripti + cron, tiklash yo'riqnomasi.
- MOCK ma'lumotlarni tozalash skripti, haqiqiy mahsulot/diler importi (Excel shablon).
- docs/QOLLANMA.md: har bir rol uchun qisqa foydalanish qo'llanmasi.
Faqat B17. Commit: "B17: ishga tushirishga tayyor".
```

## B18+ — Kengaytmalar (keyin)
- Click / Payme onlayn to'lov (diler oldindan to'laydi → `payment_status=PAID`)
- Capacitor: Play Market va App Store ilovasi (native push, fon geolokatsiya)
- Ombor shtrix-kod skaneri (kamera)
- Bitta reysda marshrut optimallashtirish
- Bo'sh tara (yashik) qaytarish hisobi
- 1C / Didox eksport
