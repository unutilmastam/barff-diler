# Progress

| Bosqich | Holat | Sana | Izoh |
|---|---|---|---|
| Arxitektura | ✅ tayyor | 2026-12-08 | docs/, design/, ROADMAP.md |
| B01 | ✅ tayyor | 2026-12-08 | monorepo skeleti + CI |
| B02 | ✅ tayyor | 2026-12-08 | dizayn tizimi, UI komponentlar, /admin/dev/ui |
| B03 | ✅ tayyor | 2026-12-08 | backend asos, baza (Drizzle), seed, holat mashinasi |
| B04 | ✅ tayyor | 2026-12-08 | auth, rollar, login, layoutlar, sozlamalar, ariza |
| B05 | ✅ tayyor | 2026-12-08 | avtomatik deploy (GitHub Actions → cPanel) |
| B05b | ✅ tayyor | 2026-12-09 | SSH'siz deploy: deploy branchi + cPanel Cron (`server-pull.sh`) |
| B06 | ✅ tayyor | 2026-12-08 | v2 qayta tuzilish: diler ilovasi, AGENT, shops, SMY, order-machine v2, SmyMark |
| B07 | ✅ tayyor | 2026-12-08 | oylik obuna: holat, imzo, 402, banner, SMY Control, kvitansiya |
| B08 | ✅ tayyor | 2026-12-08 | katalog va narxlar: magazin narxi, savat, admin mahsulot/narx, offline kesh, bundle ≤ 180 KB |
| B09 | ✅ tayyor | 2026-12-09 | magazinlar va xarita: AddressPicker, geo proksi + limit, /shops CRUD, dublikat, Diler Magazinlar |
| B10 | ✅ tayyor | 2026-12-09 | diler buyurtma olish: Bosh, Rasmiylashtirish, offline navbat, Buyurtmalarim, cheklar |
| B11 | ✅ tayyor | 2026-12-09 | admin tasdiqlash: Kanban ⇄ Jadval, tafsilot, qoldiq band qilish, If-Match, majburiy tuzatish |
| B12 | ✅ tayyor | 2026-12-09 | ombor: navbat (NEW ham), kunlik jami, yig'ish ekrani, kamomad, kuryerga berish, qoldiq, nakladnoy PDF |
| B13 | ✅ tayyor | 2026-12-09 | admin dispetcher: tayyor buyurtmalar · xarita · kuryerlar, sudrab tashlash va belgilab biriktirish, reyslar |

> 2026-12-08: arxitekturaga qo'shildi — B06 Oylik obuna (yangi), B16 to'liq Moliya, B17 Mijozlar xaritasi. B06 dan keyingi bosqichlar raqami bittaga surildi (jami 18).

## B01 — Monorepo skeleti + CI

**Qilindi**
- pnpm workspaces + Turborepo: `apps/{mijoz,admin,ombor,kuryer,portal,api}`, `packages/{shared,ui,core}`.
- 4 ta PWA ilova (React 19 + Vite 8 + TS): har biri o'z `base` va service worker `scope` i bilan (`/mijoz/`, `/admin/`, `/ombor/`, `/kuryer/`), o'z manifesti (`name`, `orientation`, `start_url`), `index.html` da docs/08 §1 dagi iOS meta teglari. Har birida bitta sahifa — ilova nomi (BARFF Diler / Admin / Ombor / Kuryer) + render testi.
- `apps/portal` — `/` dagi statik sahifa, 4 ilovaga havola.
- `apps/api` — Fastify 5: `GET /api/v1/health → {"status":"ok"}`; esbuild bilan bitta `dist/server.js` (ESM, node20) ga bundle; `fastify.inject` testlari.
- `packages/shared` — `Role` (6 ta) va `OrderStatus` (12 ta) (docs/02 §1-2), `API_PREFIX`; testlar.
- `packages/ui` — `styles.css` (`design/tokens.css` ni ulaydi, safe-area, `100dvh`, `focus-visible`, `prefers-reduced-motion`); komponentlar B02 da.
- `packages/core` — bo'sh (B04+).
- `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`), ESLint 10 flat config (typescript-eslint strict type-checked, `no-explicit-any`, react-hooks, ilovalararo importni taqiqlovchi qoida), Prettier, Vitest.
- Root skriptlar: `dev`, `build`, `lint`, `typecheck`, `test` (+ `format`).
- `.github/workflows/ci.yml`: install → lint → typecheck → test → build (pnpm cache), `dist` artefakt sifatida yuklanadi.
- `.gitignore`, `apps/api/.env.example`, `packages/core/.env.example`.

**Tekshirildi:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — yashil; `node apps/api/dist/server.js` → `/api/v1/health` `{"status":"ok"}`.

**Qoldi / keyingi bosqichlarga**
- PWA ikonkalari (PNG, `@vite-pwa/assets-generator`) va iOS splash — B18 (hozir manifestda `icons: []`).
- Tailwind v4, shriftlar, UI komponentlar — B02.
- Deploy workflow (`deploy.yml`) — B05.

**Ochiq savollar:** `docs/SAVOLLAR.md` #14–15.

## B02 — Dizayn tizimi va UI komponentlar

**Qilindi**
- `packages/ui/src/styles.css` — yagona uslub kirish nuqtasi: Tailwind v4 + `design/tokens.css` + `@theme inline` xaritasi (`styles/theme.css`). Tailwind'ning standart palitrasi o'chirilgan — faqat BARFF tokenlari: `bg-surface`, `text-2`, `shadow-md`, `rounded-lg`, `text-st-way`, `bg-st-way-bg`, `bg-grad-brand`, `glass`, `font-heading`, `pt-safe` ...
- Shriftlar: `@fontsource/inter` (400–700) va `@fontsource/manrope` (600–800) — lotin, lotin-ext, kirill, kirill-ext (o'zbek kirill `қ ғ ҳ` uchun).
- Ikonkalar: `design/icons/*.svg` → SVGR (`pnpm --filter @barff/ui icons`) → `packages/ui/src/icons/generated` → `<Icon.JuiceCrate size={20} />` (21 ta, `title` berilsa `role="img"`, aks holda `aria-hidden`). Umumiy ikonkalar — `lucide-react`.
- Tema: `ThemeProvider` / `useTheme` / `ThemeToggle` — `light | dark | system`, `<html data-theme>`, tizimni kuzatish, `localStorage` (`barff-theme`), `theme-color` meta; `initTheme()` birinchi chizishdan oldin.
- `UIProvider` — tema + Motion (`reducedMotion="user"`) + Tooltip + Toaster.
- Komponentlar (docs/05 §4): Button, IconButton, Input, Textarea, PhoneInput (+998), MoneyInput, Select, Combobox, Stepper (uzoq bosish), Chip, SegmentedControl, Card (paydo bo'lish animatsiyasi), StatCard, StatusBadge, PaymentBadge, Sheet (telefonda pastdan + sudrab yopish, kompyuterda o'ngdan), Dialog, ConfirmDialog, Toast (Sonner; telefonda pastda, kompyuterda yuqori o'ngda), Tabs, BottomTabBar, Sidebar (+ ixcham rail), DataTable (TanStack Table v8: saralash, qidirish, ustun tanlash, telefonda karta, 4 holat), Timeline, EmptyState, ErrorState, Skeleton, SwipeToConfirm, SignaturePad (PNG/SVG eksport), PhotoCapture (brauzerda siqish ≤ 3 MB), NavigateButton (Navigator → 1.5 s → Yandex Maps), Money, Logo.
- `packages/shared`: `ORDER_STATUS_META` (12 holat → nom, rang toni, pulsatsiya), `PAYMENT_BADGE_META`, `formatMoney` / `formatMoneyShort` / `parseMoney` (`1 250 000 so'm`, `84,6 mln`, bigint qo'llanadi), `formatUzPhone` / `toE164UzPhone`. StatusBadge va PaymentBadge shu xaritadan oladi.
- `cn()` = clsx + tailwind-merge (BARFF tokenlari bilan sozlangan) — `className` orqali override ishonchli ishlaydi.
- 4 ilova ham `packages/ui` dan foydalanadi (`UIProvider`, `Card`, `Logo`, `Icon`, `ThemeToggle`); portal ham shu uslublarda.
- **`/admin/dev/ui`** — barcha komponentlar va holatlar, preview.html bo'limlari tartibida (ranglar, holatlar, tugmalar, forma, soyalar, ikonkalar, KPI, oynalar, navigatsiya, jadval, 4 holat, kuryer). Faqat `import.meta.env.DEV` da — production build'ga kirmasligi tekshirildi. Ma'lumotlar `MOCK`.
- Testlar: `packages/ui` — 50 ta (Button, IconButton, badge'lar, Money, Input/Phone/Money, Stepper, Chip, SegmentedControl, Empty/Error, Timeline, ConfirmDialog, Combobox, DataTable, SwipeToConfirm, tema, ikonkalar, navigatsiya havolalari, tailwind-merge); `packages/shared` — format testlari.

**Tekshirildi:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — yashil. `/admin/dev/ui` Playwright'da 1280px (yorug'/qorong'i) va 390px da ko'rildi: konsol xatosi yo'q, gorizontal toshish yo'q; Sheet (telefonda pastdan, sudrab yopiladi / kompyuterda o'ngdan), Select, Combobox, Toast joylashuvi ishlaydi.

**Qoldi / keyingi bosqichlarga**
- `MapView`, `AddressPicker` (Yandex Maps JS API v3) — API kaliti kerak (SAVOLLAR #10); B07 (manzil) da qo'shiladi. `NavigateButton` kalitsiz ishlaydi — tayyor.
- Matnlar hozircha o'zbek (lotin) — `ru`, `uz-Cyrl` tarjimalari B16 (i18n).
- Vektor (SVG) logo yo'q — `Logo` hozircha PNG (SAVOLLAR #8).

## B03 — Backend asos va baza

**Qilindi**
- **Baza (Drizzle ORM + mysql2):** `apps/api/src/db/schema.ts` — docs/03 dagi barcha 22 jadval, indekslar, unique cheklovlar, FK va enumlar (enum qiymatlari `packages/shared/src/enums.ts` dan). Umumiy ustunlar (`columns.ts`): `id` BIGINT UNSIGNED, `public_id` ULID CHAR(26), pul — `BIGINT` (so'm, JS'da butun son), vaqt — `DATETIME(3)` UTC, soft delete (`deleted_at`).
- **Migratsiyalar:** `drizzle-kit generate` → `apps/api/migrations/0000_init.sql`. Ishga tushirish: `node server.js migrate` (bundle yonidagi `migrations/` papkasi; `ALTER DATABASE … utf8mb4_unicode_ci` ham bajariladi). Dev'da: `pnpm --filter @barff/api db:migrate`.
- **Ulanish:** `createDatabase()` — havza 5 ulanish (shared hosting), `timezone: 'Z'` + har ulanishda `SET time_zone = '+00:00'`, `utf8mb4_unicode_ci`.
- **MOCK seed** (`node server.js seed [--reset]`): 1 admin, 1 menejer, 1 omborchi, 2 kuryer, 3 diler (Surxondaryo: Denov, Termiz, Sherobod — taxminiy koordinatalar), 2 kategoriya, 6 mahsulot (`assets/products` dagi granat, apelsin, olcha, shaftoli, olma, multifrukt — `qulupnay-ananas` yo'q), 2 narx turi ("Ulgurji (MOCK)", "VIP (MOCK)" −5%), qoldiq + boshlang'ich `IN` harakati, sozlamalar. Hammasi `MOCK` belgili, `products.is_mock = 1`. Idempotent (ikkinchi marta — o'tkazib yuboriladi). Productionda `--force` siz taqiqlangan. Parol: `SEED_PASSWORD` yoki standart `barff-mock-2026` (faqat sinov uchun).
- **Fastify tuzilmasi (docs/01 §4):** `src/app.ts` (`buildApp`), `src/server.ts` (CLI: `start | migrate | seed`), `src/config.ts` (Zod bilan env tekshiruvi), `src/plugins/` (`error-handler`, `security`, `docs`), `src/modules/health/`, `src/lib/` (`AppError`, `ulid`).
- **Yagona xato formati:** `{ error: { code, message, details?, requestId } }` (sxema `packages/shared/src/errors.ts` da). Zod validatsiya → 400 `VALIDATION_ERROR`, holat o'tishi → 409 `INVALID_TRANSITION` / 403 `FORBIDDEN_TRANSITION`, 404, 429 `RATE_LIMITED`, 500 `INTERNAL` (productionda xabar yashiriladi).
- **Logger:** pino (productionda JSON, dev'da `pino-pretty`), `authorization`/`cookie` redakt qilinadi; `x-request-id` qabul qilinadi/qaytariladi.
- **Xavfsizlik:** `@fastify/helmet` (CSP `default-src 'none'`, HSTS, `frame-ancestors 'none'`), `@fastify/rate-limit` (IP bo'yicha 120/daqiqa, `/health` bundan mustasno), body limit 1 MB.
- **Swagger:** `/api/docs` (UI) va `/api/docs/json` (OpenAPI 3.1, Zod sxemalardan). Swagger UI statik fayllari bundle yoniga (`dist/docs-static`) nusxalanadi.
- **`GET /api/v1/health`** → `{ status, db: ok|down|not_configured, version, uptime }`; baza ishlamasa 503.
- **Holat mashinasi:** `packages/shared/src/order-machine.ts` (docs/02 §3) — `canTransition`, `allowedTransitions`, `nextStatuses`, `assertTransition`, `requiresReason`, `TransitionError`. Testlar: 12 holat × 12 holat × 6 rol = 864 kombinatsiyaning har biri mustaqil kutilgan ro'yxat bilan solishtiriladi (25 ruxsat etilgan o'tish), yakuniy holatlar, OWNER faqat o'qiydi, xato kodlari.
- **docker-compose.yml** (MySQL 8.0, tmpfs, UTC, utf8mb4) — faqat CI/test uchun; `barff_diler_test` bazasi `docker/mysql-init` da yaratiladi.
- **CI:** MySQL konteyneri → testlar `TEST_DATABASE_URL` bilan (integratsiya testlari: migratsiya, seed, sonlar, kirill matn, bcrypt, buyurtma + `order_events`, UTC, health db ok/down) → bundle bilan `migrate` + `seed` (2 marta) tekshiruvi.

**Tekshirildi:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — yashil (shared 897, api 22 test, shu jumladan MySQL 8 integratsiyasi). `dist/server.js` (NODE_ENV=production) bilan: `migrate`, `/api/v1/health` → `db: ok`, `/api/docs` 200, 404 xato formati.

**Qoldi / keyingi bosqichlarga**
- Auth (JWT, login, refresh), RBAC middleware — B04. Swagger productionda hozircha o'chiq (`DOCS_ENABLED`), B04 da ADMIN bilan ochiladi.
- `order_events` faqat qo'shiladi (UPDATE/DELETE yo'q) — kod darajasida ta'minlanadi (B06 buyurtma servisi). MySQL trigger shared hostingda SUPER huquqisiz ishlamasligi mumkin.
- `updated_at` ilova darajasida yangilanadi (drizzle `$onUpdateFn`): drizzle-kit `DATETIME(3)` uchun `ON UPDATE CURRENT_TIMESTAMP(3)` ni to'g'ri chiqarmaydi.

**Ochiq savollar:** `docs/SAVOLLAR.md` #17–18.

## B04 — Auth, rollar, layoutlar

**Qilindi — API (`apps/api`)**
- `POST /auth/login` (telefon istalgan ko'rinishda → E.164, bcryptjs cost 11), `POST /auth/refresh`, `POST /auth/logout`, `GET/PATCH /auth/me` (til), `POST /auth/change-password`, `POST /public/dealer-application`.
- Access — JWT HS256 15 daq (`jose`, sof JS), faqat xotirada. Refresh — tasodifiy 256-bit, cookie `brf_rt` (`httpOnly; SameSite=Strict; Path=/api; Secure` productionda, 30 kun), bazada faqat HMAC-SHA256 xeshi.
- **Rotation + o'g'irlikni aniqlash:** har refresh'da token almashadi; almashtirilgan token qayta kelsa — foydalanuvchining barcha sessiyalari yopiladi. Logout/parol almashtirish yozuvni o'chiradi (o'g'irlik deb hisoblanmaydi). Parol almashtirilganda boshqa qurilmalar chiqarib yuboriladi.
- **Brute-force:** IP+telefon bo'yicha 5 xato/daq → 15 daq blok (`Retry-After`), qo'shimcha IP limit 20/daq; mavjud bo'lmagan telefon uchun ham bcrypt bajariladi (vaqt bo'yicha farq yo'q), xabar bir xil.
- **RBAC:** `requireAuth()`, `requireRole(...)` (`src/plugins/auth.ts`) — har so'rovda foydalanuvchi bazadan tekshiriladi (bloklangan yoki roli o'zgargan — darhol 401). `must_change_password` bo'lsa — faqat me / change-password / logout ochiq (403 `PASSWORD_CHANGE_REQUIRED`).
- **Ma'lumot darajasidagi filtrlar** (`src/lib/scope.ts`): `orderScope` — diler faqat o'z `dealer_id`, kuryer faqat `courier_id = o'zi`, omborchi CONFIRMED…READY; `dealerScope`, `requireDealerId`. B06+ modullar shu yordamchilardan foydalanadi.
- Swagger productionda faqat ADMIN (Bearer yoki brauzerdagi refresh cookie orqali); `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` productionda majburiy (≥ 32 belgi, har xil).
- Migratsiya `0001`: `users.must_change_password`.
- Yangi xato kodlari: `INVALID_CREDENTIALS`, `ACCOUNT_DISABLED`, `PASSWORD_CHANGE_REQUIRED`.

**Qilindi — `packages/shared`**: auth Zod sxemalari (login, parol, me, ariza, javob), `APPS` + `appForRole` / `canUseApp` (ilova ↔ rol), `UZ_REGIONS`.

**Qilindi — `packages/core`**
- `AuthSession`: sahifa ochilganda cookie orqali tiklash, access tugashidan 1 daq oldin avtomatik yangilash, 401 → bitta refresh + qayta urinish (single-flight), tablar/ilovalar orasida Web Locks bilan navbat, offline'da sessiya saqlanadi.
- `http()` — timeout, yagona `ApiRequestError`; `errorMessage()` — kodlar bo'yicha tushunarli matn.
- TanStack Router skeleti (`createBarffApp`): `/login`, `/wrong-app`, `/change-password`, himoyalangan `/_app` → menyu bandlari + `/settings`. Kirmagan → `/login?redirect=...` (ochiq redirectdan himoya), boshqa rol → "Bu ilova … uchun" + to'g'ri ilovaga havola, parol majburiy → almashtirish sahifasi, menyuda yo'q rol yo'lni to'g'ridan-to'g'ri ochsa → bosh sahifa.
- TanStack Query, i18next (`uz` asosiy; `ru`, `uz-Cyrl` — barcha kalitlar tarjima qilingan, TS kalitlar mosligini tekshiradi; tanlov `localStorage` + serverda `users.locale`).
- Sahifalar: Login, WrongApp, ChangePassword, Settings (hisob, til, mavzu, push — B13, parol, chiqish, versiya), Profile, ComingSoon, NotFound.

**Qilindi — UI (`packages/ui`)**
- `AuthLayout` — mesh gradient + xira mahsulot kollaji (telefon), brend paneli + 3 ta mahsulot kartasi (≥ 1024px), shisha karta, logo, ilova nomi.
- `AppShell` — telefon: pastki shisha tab bar (safe-area), 5 tadan ko'p bo'lim bo'lsa "Ko'proq" paneli; planshet (768–1279): rail; kompyuter (≥ 1280): to'q yashil Sidebar + foydalanuvchi kartasi. "Asosiy qismga o'tish" havolasi. `PageHeader` (yopishqoq shisha), `PageBody`, `PasswordInput`, `buttonClass()`.
- Mahsulot rasmlari: 2 MB PNG → 480px WebP (~24 KB) — `scripts/build-product-thumbs.mjs` (Chromium canvas, native modulsiz; dev vositasi). `qulupnay-ananas` ishlatilmaydi.
- `PhoneInput` xatosi tuzatildi: prefiks chizilmasdan kiritilgan birinchi raqam yo'qolardi.

**Qilindi — ilovalar**
- Menyular docs/06 bo'yicha: Mijoz (Katalog · Buyurtmalar · Balans · Profil), Kuryer (Topshiriqlar · Kassa · Tarix · Profil), Ombor (Navbat · Qoldiq · Sozlamalar), Admin (14 bo'lim, rolga qarab: MANAGER — xodimlar/tizim sozlamalari/auditsiz; OWNER — faqat ko'rish bo'limlari). Bo'lim sahifalari hozircha "Tez orada" (B06+).
- Portal: `/apply/` — "Diler bo'lish" arizasi (React, alohida sahifa; asosiy portal yengil qoldi), bot tuzog'i, 5 ariza/soat/IP.

**Tekshirildi:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — yashil (api 46 — shu jumladan MySQL bilan auth integratsiyasi, core 29, shared 903, ui 51, ilovalar 3×4, portal 3). Playwright (haqiqiy API + MySQL): 390px / 900px / 1024px / 1280px, yorug'/qorong'i — login, redirect (`?redirect` query bilan), sahifa yangilanganda sessiya saqlanadi, cookie `httpOnly/Strict/Path=/api`, MANAGER `/users` ga kira olmaydi, diler Kuryer ilovasida — "Bu ilova Kuryer uchun"; konsol xatosi yo'q, gorizontal toshish yo'q.

**Qoldi / keyingi bosqichlarga**
- ~~B05 deploy: serverda `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` o'rnatilishi shart~~ → B05: `.env` (DEPLOY.md 5-qadam).
- `/install` (PWA o'rnatish yo'riqnomasi), `/notifications` — B13/B16.
- Admin tomonidan parolni tiklash (va `must_change_password = 1`) — B15 (xodimlar/dilerlar boshqaruvi).
- Bundle hajmi: ~800 KB (gzip ~250 KB) bitta chunk — B16 da marshrutlar bo'yicha bo'lish (lazy) va vendor chunk.
- `ru` / `uz-Cyrl` tarjimalarini ona tilida so'zlashuvchi tekshirishi — B16.

**Ochiq savollar:** `docs/SAVOLLAR.md` #19–23.

## B05 — Avtomatik deploy

**Qilindi**
- `.github/workflows/deploy.yml` — `main` da CI yashil bo'lgach (`workflow_run`, faqat `push`) yoki qo'lda (Actions → Deploy → Run workflow):
  1. Secrets tekshiruvi — yetishmasa, tushunarli xato va DEPLOY.md qadami.
  2. CI tekshirgan aynan shu commit build qilinadi (`BUILD_SHA`).
  3. SSH: kalit, `known_hosts` (`SSH_KNOWN_HOSTS` yoki `ssh-keyscan`), serverda `rsync` borligi.
  4. API → `~/.barff-deploy/api` (staging) → `scripts/deploy-remote.sh`: Node'ni cPanel nodevenv'dan topadi (≥ 20), **yangi kod bilan migratsiya**. Faqat muvaffaqiyatli bo'lsa `barff-diler-api/` ga ko'chiradi (`.env`, `tmp/`, loglar, `node_modules` saqlanadi), so'ng `touch tmp/restart.txt`.
  5. `/api/v1/health` — `status: ok` va **yangi versiya** (`+<sha7>`) kelguncha 3 daqiqagacha kutadi.
  6. Veb: avval yangi xeshlangan fayllar, keyin `index.html`/`sw.js` + eskilarni o'chirish (`--delete --delay-updates`). `api/`, `.well-known/`, `cgi-bin/` ga tegilmaydi; cPanel ildiz `.htaccess` ga Passenger blokini yozgan bo'lsa — saqlanadi.
  7. Tekshiruv: `/`, `/apply/`, 4 ilova, `sw.js`, manifest va har bir ilovaning asosiy JS fayli — 200.
  - Istalgan xato → workflow qizil. Bir vaqtda bitta deploy (`concurrency`), SSH kaliti oxirida o'chiriladi.
- `apps/portal/public/.htaccess` (portal dist → `public_html/diler/.htaccess`):
  - HTTP → HTTPS (`.well-known` dan tashqari);
  - `/api` va mavjud fayllar o'zgarishsiz;
  - `/mijoz` → `/mijoz/`; har bir ilova va `/apply/` uchun SPA fallback;
  - topilmagan `assets/*` uchun haqiqiy 404 (index.html emas);
  - `assets/` — 1 yil `immutable`, `*.html`/`sw.js`/`registerSW.js`/`workbox-*`/manifest — `no-cache`;
  - MIME turlari (webmanifest, webp, woff2), gzip, `-Indexes`;
  - xavfsizlik sarlavhalari: `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` (kamera/geolokatsiya — faqat o'zi);
  - nuqtali/`.env`/`.log`/`.map`/`.sql` fayllar yopiq.
- `scripts/assemble-web.sh` — portal + 4 ilovani bitta `deploy/web` papkaga yig'adi va tekshiradi: `index.html`, `sw.js`, manifest va `/<app>/` bazasi bo'lishi; `.map` fayllar olib tashlanadi. CI ham ishlatadi.
- API — cPanel Passenger'ga moslash:
  - `dist/app.cjs` startup fayli (CommonJS → `import('./server.js')`);
  - `PORT` — raqam yoki unix socket yo'li;
  - `.env` ilova papkasidan o'qiladi (`BARFF_ENV_FILE` — staging migratsiya uchun; mavjud o'zgaruvchilar ustun);
  - Passenger yuklaganda argv e'tiborsiz (doim `start`);
  - `/v1/...` (prefiks kesilgan) → `/api/v1/...`;
  - `req.ip` bo'sh bo'lganda (unix socket) mijoz IP — `X-Forwarded-For` / `X-Real-IP` dan. Rate-limit va login throttle bu holatda **yiqilardi** — tuzatildi.
- `node server.js create-admin <telefon> "<ism>"` — productionda birinchi ADMIN:
  - faqat faol ADMIN yo'q bo'lsa ishlaydi;
  - 14 belgili vaqtinchalik parol beradi;
  - `must_change_password = 1`;
  - `audit_logs` ga yoziladi.
- CI: bundle `app.cjs` unix socket orqali ishga tushiriladi, `/api/v1/health` (db ok) va `/v1/health` tekshiriladi; `assemble-web.sh` tekshiruvi.
- `docs/DEPLOY.md` — telefondan bajariladigan 10 qadam: subdomen + SSL, MySQL, Terminal/SSH, Setup Node.js App, `.env` (JWT kalitlari bitta buyruq bilan yaratiladi), deploy SSH kaliti, GitHub Secrets/Variables, birinchi deploy, birinchi admin, tekshiruv + UptimeRobot, muammolar jadvali, kundalik ish/orqaga qaytarish.
- docs/07, `.env.example` yangilandi (`app.cjs`, `.env` fayli, `openssl rand -hex 32`).

**Tekshirildi**
- `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — yashil (api 55: `runtime`, `create-admin` — MySQL bilan; shared 903, ui 51, core 29, ilovalar 3×4, portal 3).
- **Haqiqiy Apache 2.4** (mod_rewrite/headers/deflate) bilan `.htaccess`: barcha SPA yo'llari, 301/404/403, kesh sarlavhalari, gzip, ACME fayli.
- Deploy oqimi lokal "server"da boshidan oxirigacha ikki marta: workflow qadamlari o'zgarishsiz, `ssh`/`rsync` mahalliy almashtiruvchi bilan, Apache + `restart.txt` ni kuzatuvchi "Passenger" simulyatori. Natijalar:
  - migratsiya → almashtirish → restart → health (yangi versiya) → veb → tekshiruv yashil;
  - buzilgan migratsiyada API almashtirilmadi;
  - cPanel `.htaccess` bloki saqlandi, `api/`, `.well-known` ga tegilmadi.
- Playwright: Apache orqali `/admin/users` → login → qaytish → sahifa yangilanganda sessiya saqlanadi.
- `create-admin`: bo'sh production bazada yaratish, ikkinchi marta rad, noto'g'ri kiritish → tushunarli xato, vaqtinchalik parol bilan login.

**Qoldi (foydalanuvchi bajaradi — docs/DEPLOY.md)**
- cPanel: subdomen, MySQL, Node.js App, `.env`, SSH kalit; GitHub Secrets; Claude tarmog'ini `main` ga merge; birinchi admin.
- Haqiqiy serverda birinchi deploy natijasi bo'yicha: SAVOLLAR #15 (Passenger prefiksi), #17 (MySQL plagini), #28 (SSH IP cheklovi).
- Staging (`dev` → `test-diler`) — SAVOLLAR #24.
- Xatolarni Telegram'ga yuborish (docs/07 §5) — B13 (bildirishnomalar).

**Ochiq savollar:** `docs/SAVOLLAR.md` #24–28.

> 2026-12-08: B14 Jonli GPS kuzatuv qo'shildi (docs/11). B14 dan keyingi bosqichlar raqami bittaga surildi (jami 19).
> 2026-12-08: Telegram bot (docs/12) B15 ichiga qo'shildi — token Admin ilovasidan ulanadi. Bosqich raqamlari o'zgarmadi.

> **2026-12-08 — v2 (mijoz talabi):** Mijoz ilovasi bekor qilindi → **Diler (savdo agenti) ilovasi** asosiy ilova; ombor admin kutmasdan qabul qiladi va kuryerga beradi; 5-ilova **SMY**; cheklar; faoliyat hisoboti; SMY belgisi; tezlik talablari. ROADMAP qayta raqamlandi (B06 — v2 qayta tuzilish, jami 20 bosqich). Avval `docs/00-V2-OZGARISHLAR.md` ni o'qing.

## B06 — v2 qayta tuzilish

**Qilindi**
- **Ilovalar:** `apps/mijoz` → `apps/diler` (`git mv`):
  - `/diler/`, PWA scope `/diler/`, nom "BARFF Diler", shisha ikonka;
  - pastki menyu (docs/13 §1): Bosh · Katalog · Magazinlar · Buyurtmalar · Profil.
- **5-ilova `apps/smy`:**
  - `/smy/`, "SMY Control", faqat VENDOR, o'z manifesti (`noindex`), portalda yo'q;
  - menyu: Obuna · Sozlamalar (B07 da to'ldiriladi).
- `packages/shared/apps.ts`: `diler`, `smy`, `inPortal`, `PORTAL_APPS`. Har bir ilova faqat o'z rollarini kiritadi:
  - admin — ADMIN, MANAGER, ACCOUNTANT, OWNER;
  - diler — AGENT;
  - smy — VENDOR.
- **Rollar:** `DEALER` → `AGENT`; `ACCOUNTANT` va `VENDOR` qo'shildi. Tegishli joylar: shared, DB enum, seed, i18n (3 til), auth/scope.
  - `orderScope`: AGENT — o'z buyurtmalari; VENDOR — 403 (zavod ma'lumotlari yo'q).
  - `shopScope`: `agent_can_see_all_shops`.
- **Baza:**
  - `0002_v2_shops.sql`:
    - `dealers` → `shops`, id saqlanadi (manzil, koordinata asosiy manzildan);
    - `addresses`, `orders`, `ledger_entries` ga `shop_id`;
    - `orders` ga `agent_id`, `source`, `created_lat/lng/distance_m`, `offline_created_at`, `receipt_code`;
    - `DEALER` foydalanuvchilar → `AGENT`;
    - FULLTEXT qidiruv;
    - v2 sozlamalari (`require_admin_confirmation=false`, `agent_can_see_all_shops=true`, `order_far_from_shop_m=300`, chek sozlamalari).
  - `0003_v2_drop_dealers.sql`: `dealer_members`, `dealer_applications`, `dealers` o'chirildi.
  - Migratsiya ma'lumotli dev bazada va bo'sh bazada sinaldi.
- **Seed:** 9 xodim (+ buxgalter, direktor, 2 diler-agent) va 5 MOCK magazin (3 tasi Denov, 2 tasi Termiz).
- **`node server.js vendor:create --phone +998... [--name ...]`:**
  - faqat bitta faol VENDOR;
  - vaqtinchalik parol, birinchi kirishda almashtiriladi;
  - audit yoziladi.
- **order-machine v2** (docs/00 §5):
  - ombor NEW dan to'g'ridan-to'g'ri qabul qiladi;
  - `require_admin_confirmation` (opts) yoqilsa, NEW dan faqat ADMIN/MANAGER o'tkazadi;
  - `transitionSteps(NEW→PICKING)` avtomatik `CONFIRMED` hodisasini qo'shadi;
  - testlar: 12×12×8 o'tish, ikkala rejimda.
- **SmyMark** (`packages/ui/brand/SmyMark.tsx`, docs/15 §B):
  - qayerda: tab bar o'ng pastida (tugmalar ostidagi `--smy-strip` polosada), sidebar pastida, login pastida, portalda;
  - SMY ilovasida to'liq "SMY TECHNOLOGY";
  - tokenlar: `--smy-mark-fs` (10px), `--smy-mark-opacity` (.35 / qorong'ida .28), `--smy-strip`;
  - `pointer-events: none`, `aria-hidden`.
- **Playwright** (`e2e/`, CI'da `pnpm e2e`): 5 ilova + portal × 360/390/768/1280 × (login, asosiy ekran) — 44 test.
  - Belgi ko'rinadi, ≤ 12px, xira, bosishni to'smaydi.
  - Hech bir tugma, havola, ikonka, rasm yoki matn bilan kesishmaydi.
  - Skrinshotlar CI hisobotida (`playwright-report` artefakti).
  - Test birinchi variantda belgining "Profil" tugmasi ichiga tushganini topdi — tuzatildi.
- `/apply` va `POST /public/dealer-application` olib tashlandi. Portal statik (React'siz), 4 ta havola.
- **`.htaccess`:**
  - `/mijoz/*` → `/diler/*` va `/apply` → `/` (301);
  - SPA fallback 5 ilova uchun.
  - `deploy.yml` 5 ilovani va 301 ni tekshiradi; `assemble-web.sh` 5 ilovani yig'adi.
- Admin menyusi: Dilerlar/Arizalar o'rniga **Magazinlar** va **Dilerlar (agentlar)**.
- docs/04 (ariza endpointlari olib tashlandi), docs/DEPLOY.md (`/diler/`, `/smy/`, 301, `vendor:create`). docs/06 Mijoz bo'limi docs/13 ga havola (main'da allaqachon).

**Katalog ishi (eski B06, WIP) — saqlandi, B08 da davom etadi**
- Commit `WIP: katalog kartalari`. Diler ilovasiga ko'chirildi: `apps/diler/src/catalog/*` (kartalar, qidiruv, filtr, mahsulot sahifasi, savat paneli), `apps/diler/src/cart/*` (Zustand + persist).
- API: `GET /categories`, `/products`, `/products/:id`, `/files/products/:name`. AGENT narxi hozircha standart narx turi; `?shopId=` B08 da.
- Admin: `apps/admin/src/products/*` — mahsulotlar jadvali (WIP, menyuga ulanmagan).

**Tekshirildi**
- `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — yashil:
  - shared 2355, api 74 (MySQL bilan), ui 51, core 31;
  - diler 15, smy 5, admin 4, ombor 3, kuryer 3, portal 3.
- `pnpm e2e` — 44/44.

- **CI tuzatish:** katalog ishi bilan `UPLOAD_DIR` productionda majburiy bo'lib qolgan edi. Natijada CI'dagi API ishga tushish tekshiruvi yiqildi (keyingi deployda server API'si ham ishga tushmasdi).
  - Endi `UPLOAD_DIR` berilmasa — `~/barff-diler-uploads` ishlatiladi va logda ogohlantirish chiqadi.
  - docs/DEPLOY.md §5 ga qator qo'shildi.

**Qoldi / keyingi bosqichlarga**
- **Bundle hajmi:** boshlang'ich JS hozir ~260–270 KB gzip, chegara ≤ 180 KB (docs/15 §C). size-limit CI va bo'lish (i18n tillari, zod, lazy marshrutlar) — B08 (ROADMAP).
- Bosh sahifa, Magazinlar, Buyurtmalar ekranlari — B08–B10. SMY ilovasi mazmuni — B07.
- `activity_log`, `receipts` jadvallari — tegishli bosqichlarda (B10 / B18).

**Ochiq savollar:** `docs/SAVOLLAR.md` #41–46.

## B07 — Oylik obuna

**Qilindi**
- **`packages/shared/subscription.ts`:** `getSubscriptionState` (ACTIVE / EXPIRING ≤7 kun / GRACE / SUSPENDED), sabablar (PAID, EXPIRING, GRACE, GRACE_OVER, MANUAL_LOCK, TAMPER), Toshkent kalendari, `extendPaidUntil` (o'tmagan — `paid_until` dan, o'tgan — bugundan; oy oxiri qisqartiriladi), API sxemalari. 31 unit test.
- **Baza** (`0004_b07_subscription.sql`): `subscription` (bitta yozuv, HMAC imzo), `subscription_payments`, `subscription_events`. Seed: 30 kunlik ACTIVE obuna, `Standart (MOCK)`, 1 500 000 so'm (MOCK).
- **Imzo:** HMAC-SHA256 (`LICENSE_SECRET`) — `paid_until`, `grace_days`, `manual_lock`, tarif. Buzilsa → SUSPENDED + `TAMPER_DETECTED` (takrorlanmaydi) + VENDOR'ga Telegram. Buzilgan yozuvni PATCH/lock bilan "tozalab" bo'lmaydi (409) — faqat uzaytirish, bugundan.
- **Middleware** (`plugins/subscription.ts`): SUSPENDED da `402 SUBSCRIPTION_EXPIRED`; istisnolar docs/09 §3 (`/health`, `/auth/*`, `/license/status`, `/vendor/*`); 60 s kesh, o'zgarishdan keyin darhol yangilanadi.
- **API:** `/license/status`, `/license/payments`, `/vendor/subscription` (+ extend, PATCH, lock, unlock), `/vendor/payments`, kvitansiya PDF (`pdf-lib`, sof JS, lazy), `/vendor/usage` (faqat sonlar, VENDOR o'zi hisobga olinmaydi), `/vendor/health` (24 soatdagi 5xx xatolar soni bilan).
- **Eslatmalar:** 7/3/1 kun, GRACE, SUSPENDED — ADMIN/OWNER ga `notifications` (har biri bir marta), GRACE/SUSPENDED VENDOR'ga Telegram. Server soatiga bir tekshiradi + `node server.js license:remind`. Push/Telegram yuborish navbati — B15.
- **packages/core:** 402 ni ushlaydi (`session.onSubscriptionExpired`) → darhol to'xtatilgan ekran; `/license/status` ilova ochilganda, har 5 daqiqada va oynaga qaytganda. Status xato bersa ilova bloklanmaydi (faqat 402/SUSPENDED bloklaydi).
- **packages/ui:** `SubscriptionBanner` (EXPIRING sariq, GRACE qizil — faqat ADMIN/OWNER) va `SuspendedScreen` (ADMIN/OWNER: summa, qo'ng'iroq/Telegram, oxirgi to'lovlar; xodimlar: "administrator bilan bog'laning"). 4 ilovaga `AppLayout` orqali ulandi.
- **SMY Control:** Obuna (holat, uzaytirish: 1/3/6/12 oy, summa = oy × narx, yangi muddat oldindan ko'rinadi, hodisalar), To'lovlar (+ kvitansiya PDF), Statistika (sonlar, oylik buyurtmalar diagrammasi, tizim salomatligi), Boshqaruv (summa, imtiyozli kunlar, tarif; bloklash/chiqarish — sabab majburiy), Sozlamalar.
- **Admin:** Tizim → **Obuna** (ADMIN/OWNER, faqat ko'rish): holat, aloqa, to'lovlar; kvitansiya — ADMIN.
- `.env.example`, CI, docs/DEPLOY.md: `LICENSE_SECRET`, `VENDOR_BOT_TOKEN`, `VENDOR_TELEGRAM_CHAT_ID`. docs/04: obuna endpointlari.

**Tekshirildi**
- `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — yashil:
  - shared 2386, api 91 (MySQL bilan: har holat, istisno yo'llar, imzo buzilishi, uzaytirish hisobi, 402, rollar), ui 54, core 38;
  - diler 15, smy 8, admin 5, ombor 3, kuryer 3, portal 3.
- `pnpm e2e` — 44/44.

**Qoldi / keyingi bosqichlarga**
- "VENDOR xodimlar ro'yxatida ko'rinmaydi va o'zgartirilmaydi": xodimlar API'si hali yo'q (B-keyingi). VENDOR faqat CLI bilan yaratiladi, statistikadan chiqarilgan; xodimlar moduli qo'shilganda filtr va himoya shart (eslatma).
- Bildirishnomalarni push/Telegram orqali yuborish — B15 (hozir `notifications` jadvaliga yoziladi).
- Bundle hajmi chegarasi — B08.

- **Deploy (B07 dan keyin, foydalanuvchi so'rovi):** server sozlanmaguncha (GitHub Secrets umuman yo'q) `deploy.yml` qizil emas — `gate` job'i "o'tkazib yuborildi" deb yozadi, deploy job'i kulrang (skipped). Secrets qisman bo'lsa — avvalgidek qizil va nimasi yetishmasligini aytadi.

**Ochiq savollar:** `docs/SAVOLLAR.md` #47–50.

## B08 — Katalog va narxlar

**Qilindi**
- **API:** `/products?shopId=` — AGENT magazin narx turini ko'radi (magazin tanlanmasa — standart narx turi), qoldiq faqat `IN_STOCK/LOW/OUT`; javobda `minOrderAmount`; mahsulotda `barcode`. Admin: mahsulot CRUD, narx turlari (yangi — nusxa + foiz, standart qilish), ommaviy narx tahriri (PUT). Rasm: brauzer WebP 800/400/200 px tayyorlaydi (server native modulsiz), variant bo'lmasa asosiy fayl. MOCK rasmlar uchun ham 200/400/800 variantlari (`scripts/product-image-variants.py`).
- **Diler — Katalog (docs/13 §3):** qidiruv (150 ms debounce), kategoriya chiplari, karta → mahsulot Sheet'i, "+" → Stepper, sonni bosish → raqamli klaviatura Sheet'i (10/20/50 tez tugmalar), 50+ mahsulotda virtualizatsiya (`@tanstack/react-virtual`), `srcset` 200/400/800.
- **Diler — Savat (§4):** Zustand + persist (v2: magazin, migratsiya), suzuvchi savat paneli (qo'shilganda "bump"), chapga surib o'chirish + "Bekor qilish" (Undo, 5 s), minimal buyurtma progressi, tozalash tasdig'i. Planshet/kompyuterda (≥ 768 px) katalog + savat 2 ustun.
- **packages/core/offline:** IndexedDB kesh (`offlineCached`, `useOfflinePrefill`) — katalog va kategoriyalar tarmoq yo'qligida keshdan; chiqishda tozalanadi. B10 offline uchun asos.
- **Admin:** Mahsulotlar jadvali, mahsulot formasi (yangi/tahrir, rasm yuklash, o'chirish), Narxlar — mahsulot × narx turi jadvali (katakni tahrirlash, faqat o'zgarganlar saqlanadi, noto'g'ri qiymatda saqlash o'chiq, yangi narx turi, "Standart qilish"). Direktor (OWNER) — faqat ko'rish.
- **Tezlik (docs/15 §C):** har ilovaning boshlang'ich JS'i ≤ 180 KB gzip (diler 174, admin 176, ombor 173, kuryer 173, smy 175):
  - sahifalar `lazyPage` bilan alohida chunk + bo'sh vaqtda oldindan yuklash;
  - ru / uz-Cyrl va sahifa matnlari (`uz-pages`) — kerak bo'lganda;
  - Motion — faqat Sheet/SwipeToConfirm ichida (`MotionScope`, LazyMotion), Card — CSS animatsiya;
  - Sonner (toast) va "Ko'proq" paneli — dangasa;
  - paketlarda `sideEffects: false`.
- **CI:** `size-limit` (`.size-limit.json`, `pnpm size`) — chegaradan oshsa CI qizil.

**Tekshirildi**
- `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — yashil: shared 2386, api 94 (MySQL bilan: magazin narxi, rasm variantlari), ui 54, core 41, diler 24, admin 10, smy 8, ombor 3, kuryer 3, portal 3.
- `pnpm size` — 5/5 chegarada. `pnpm e2e` — 44/44.

**Qoldi / keyingi bosqichlarga**
- "Rasmiylashtirish" (buyurtma yuborish) — B10; hozir tugma xabar ko'rsatadi.
- Magazin tanlash va "Oldingi buyurtmalar" chipi — B09/B10 (savatda `shopId` allaqachon saqlanadi).
- Mahsulot tavsifi (description) maydoni bazada yo'q — SAVOLLAR #51.
- INP ≤ 100 ms o'lchovi (Lighthouse CI, CPU ×4) — keyingi bosqichlarda; hozir virtualizatsiya, debounce va lazy yuklash bilan ta'minlangan.

**Ochiq savollar:** `docs/SAVOLLAR.md` #51–53.

## B09 — Magazinlar va xarita

**Qilindi**
- **packages/shared/address-format.ts:** Yandex (`ru_RU`) komponentlari → "Denov, Amir Temur ko'chasi, 11-uy": kirill→lotin, ko'cha turlari (улица/проспект/переулок/проезд/массив...), rus egalik shakllarini soddalashtirish, uy/korpus, tuman/viloyat. 100 ta test (Denov, Termiz, Sherobod, Toshkent va b.).
- **packages/shared/shops.ts:** magazin/geo Zod sxemalari, `distanceMeters`, `formatDistance`, nom o'xshashligi (dublikat), `newClientId` (ULID).
- **Baza (0005):** `shops.client_id`, `shop_change_requests`, `geo_cache` (90 kun), `geo_usage` (kunlik hisoblagich).
- **API:** `/geo/reverse`, `/geo/suggest` (server proksi, kalit faqat serverda, kesh, rate limit, 80% ogohlantirish, 100% → qo'lda rejim), `/shops` CRUD + `/shops/sync`, dublikat (telefon yoki 50 m + o'xshash nom → 409), boshqa dilerning magazinini tahrirlash → so'rov, magazin rasmi (WebP). Hujjat: docs/04 "Magazinlar va geo".
- **packages/ui/map:** `loadYmaps` (JS API v3, bir martalik dinamik yuklash, timeout, qayta urinish), `MapView` (o'z yorug'/qorong'i stil — ranglar tokenlardan, shisha boshqaruvlar, SVG markerlar React portal orqali, grid-klasterlash, "men" nuqtasi, kalitsiz/xato holati), `AddressPicker` (markazda qotgan pin — ko'tarilish/tushish, 500 ms dan keyin teskari geokodlash + AbortController + ~10 m kesh, qidiruv 3+ belgi / 400 ms, "Mening joyim" + aniqlik ogohlantirishi > 50 m, uy raqami qo'lda, limit/kalitsiz — qo'lda rejim, `geo_precision`).
- **Diler:** Magazinlar — ro'yxat ⇄ xarita, qidiruv (nom/egasi/telefon), filtrlar (mening, qarzi bor, uzoq vaqt buyurtmasiz), tartib (yaqinlik GPS / nom / oxirgi buyurtma), offline kesh; marker bosilsa pastdan karta. Magazin sahifasi — sarlavha, qarz/limit/qoldiq, mini-xarita, Buyurtma olish (savatga magazin bog'lanadi → katalog shu magazin narxida) · Qo'ng'iroq · Yo'l (Yandex) · Tahrirlash. "Yangi magazin" Sheet — nom, egasi, telefonlar, AddressPicker (GPS avtomatik), mo'ljal, rasm (WebP), dublikat oynasi [Ha, shuni tanlash] / [Yo'q, yangi].
- **Xarita kaliti:** `VITE_YANDEX_MAPS_KEY` (deploy: GitHub secret `YANDEX_MAPS_KEY`, ixtiyoriy). Kalitsiz ilova to'liq ishlaydi (xarita o'rnida tushunarli xabar).
- **uz_UZ tekshiruvi:** v3 da yo'q → `ru_RU` (SAVOLLAR #54).

**Tekshirildi**
- `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — yashil: shared 2504, api 111 (MySQL: geo kesh/limit, dublikat, idempotentlik, so'rovlar), ui 65, core 41, diler 29, admin 10, smy 8, ombor 3, kuryer 3, portal 3.
- `pnpm size` — 5/5 chegarada (diler 174,9 KB; xarita kodi Magazinlar chunk'ida). `pnpm e2e` — 44/44.

**Qoldi / keyingi bosqichlarga**
- Offline yaratilgan magazin outbox orqali yuborilishi — B10 (offline outbox bilan); `clientId` allaqachon idempotent.
- Magazin sahifasidagi buyurtmalar tarixi va statistika — buyurtmalar bo'limi (B10) bilan.
- Admin: `shop_change_requests` ni ko'rib chiqish ekrani va geo sarfi kartasi — admin magazinlar bosqichida (API tayyor: `/admin/geo/usage`).
- "Bugungi marshrut" (ixtiyoriy) — keyinroq.
- Haqiqiy Yandex kaliti bilan qurilmada sinov (stil, klaster, pin animatsiyasi) — kalit berilgach.

**Ochiq savollar:** `docs/SAVOLLAR.md` #54–60.

## Qo'shimcha — CLI: create-user (2026-12-09)

- `node server.js create-user --role AGENT|WAREHOUSE|COURIER|MANAGER --phone … --name "…" [--vehicle "…"]` — xodim yaratish (Admin "Foydalanuvchilar" bo'limi tayyor bo'lguncha). Vaqtinchalik parol bir marta chiqadi, birinchi kirishda almashtirish majburiy (`must_change_password`), kuryer `FREE` holatida, band telefon rad etiladi, `audit_logs` (`user.cli_create`). ADMIN/VENDOR/OWNER/ACCOUNTANT bu buyruq bilan yaratilmaydi.
- Testlar: argumentlar va rol tekshiruvi + MySQL (4 rol, parol xeshi, audit, band telefon). Hujjat: docs/DEPLOY.md §5.

## B13 — Admin dispetcher

**Qilindi**
- **Baza:** `delivery_trips.public_id` (migratsiya `0007_b13_dispatch`). Reys = bir kuryerning bir kundagi (buyurtmaning yetkazish sanasi) rejalashtirilgan (`PLANNED`) buyurtmalari.
- **shared:** `dispatch.ts` — doska (navbat, kuryerlar, reyslar), biriktirish kiritmasi (≤ 30 ta, takrorsiz) va natijasi (`assigned` / `failed`), `isDispatchLate` (oyna boshlanishiga < 60 daq. qolgan, hali kuryerga berilmagan).
- **API:** har bir `→ ASSIGNED` (ombordan ham) buyurtmani kuryerning shu kundagi `PLANNED` reysiga qo'shadi (yo'q bo'lsa ochiladi; kuryer qatori qulflanadi — ikki reys ochilmaydi). Kuryer almashtirilsa yoki qaytarib olinsa, eski reys bo'sh qolsa o'chiriladi. Yangi: `GET /admin/dispatch?date=` (tayyor + qaytgan buyurtmalar xarita nuqtasi bilan, kuryerlar yuklamasi, tugamagan reyslar: yashik, naqd olinadigan summa), `GET /admin/couriers`, `POST /admin/dispatch/assign` (bir nechta buyurtma bitta kuryerga; har biri alohida tranzaksiya — biri xato bersa qolganlari o'tadi), `POST /orders/:id/assign` (bittasi yoki kuryerni almashtirish). `FAILED` buyurtma bitta so'rovda `READY → ASSIGNED`. Hammasi order-machine orqali, `order_events` ga yoziladi. Hujjat: docs/04 "Dispetcher".
- **Admin → Yetkazish (`/dispatch`):** kompyuterda (≥ 1280 px) 3 panel — chapda tayyor buyurtmalar (kechikayotgani qizil chiziq, yetkazilmay qaytgani belgili), markazda Yandex xarita (tayyorlar — yashil, kechikayotgan — qizil, kuryerdagilar — xira; nuqtani bosish — belgilash), o'ngda kuryerlar (holat, mashina, yuklama, bugun yetkazgani, qo'ng'iroq) va ularning reyslari (yashik, naqd). Buyurtmani ushlagichidan kuryer kartasiga **sudrab tashlash** (`@dnd-kit/core`, sichqoncha / sensorli ekran / klaviatura); belgilanganlardan birini sudrasa — hammasi ketadi. **Belgilab biriktirish:** kuryer kartasida "Shu kuryerga (N)" yoki pastki panel → kuryer tanlash oynasi. Reysdagi buyurtmani boshqa kuryerga sudrash (almashtirish) yoki qaytarib olish (tasdiq bilan). Planshetda (768–1279 px) — ro'yxat ⇄ xarita + kuryerlar ustuni; telefonda — Buyurtmalar / Xarita / Kuryerlar. Bugun/Ertaga, 10 s da yangilanish, 4 holat. Direktor (OWNER) — faqat ko'rish.
- **Tuzatildi:** litsenziya testidagi oxirgi migratsiya nomi endi jurnaldan o'qiladi (har bosqichda qo'lda o'zgartirish shart emas).

**Tekshirildi**
- `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — yashil: shared 2530, api 149 (MySQL: doska + RBAC, bir nechta buyurtma bitta reysga, eskirgan versiya → `failed`, qolganlari o'tadi, keyingisi o'sha reysga qo'shiladi, almashtirish → yangi reys, bir xil kuryer 400 / eskirgan 409 / noto'g'ri kuryer 400, qaytarib olish → bo'sh reys o'chadi, `FAILED → READY → ASSIGNED`, kiritish chegaralari), ui 70, core 43, diler 33, admin 20, ombor 10, smy 8, portal 4, kuryer 3.
- `pnpm size` — 5/5 chegarada (admin 177,6 KB; dispetcher va `dnd-kit` alohida lazy faylda).
- `pnpm e2e` — 72/72. Yangi: 1280 px — 3 panel, sichqoncha bilan sudrab tashlash → so'rov (versiya bilan) → reysda; 1024 va 768 px — belgilab "Shu kuryerga (2)", xarita bo'limi; 360 px — belgilash → pastki panel → kuryer tanlash; hammasida gorizontal siljish yo'q (e2e 360 px da reys qatori kengligi xatosini topdi — tuzatildi).

**Qoldi / keyingi bosqichlarga**
- Reysni kuryer boshlashi (`ACTIVE`) va tugatishi (`DONE`), kassa topshirish (`/admin/trips/:id/handover`) — B14 (kuryer ilovasi) va B17 (moliya).
- Kuryerga ovozli push — B16 (bildirishnomalar).
- Kuryerlarning jonli joylashuvi xaritada — B15 (GPS).
- Haqiqiy Yandex kaliti bilan xaritani ko'rish (CI'da kalit secret orqali).

**Ochiq savollar:** `docs/SAVOLLAR.md` #81–84.

## B12 — Ombor

**Qilindi**
- **shared:** `warehouse.ts` — navbat holatlari va bo'limlar (Yig'ish / Tayyor / Kuryerda), kechikish (`isLate`: oraliq boshlanishiga < 60 daq., Toshkent vaqti), navbat/yig'ish/kunlik jami/kuryerlar/qoldiq/harakatlar sxemalari, `stockMovementInputSchema` (IN > 0, ADJUST ± sabab bilan), nakladnoy rekvizitlari (MOCK). `orderTransitionSchema` ga `items[{productId, pickedQty, note}]`, `courierId`, `photoKey`.
- **API:** ombor admin kutmasdan ishlaydi — `NEW → PICKING` (avtomatik `CONFIRMED`, qoldiq band); `require_admin_confirmation` yoqilsa faqat `CONFIRMED`. `PICK_ISSUE` (kamomad qatorlari `meta.issues`), `READY` (hamma qator to'liq bo'lishi shart, ixtiyoriy tayyor yuk rasmi), `PICK_ISSUE → PICKING` (miqdor kamayadi, farq bo'shatiladi, summa qayta hisoblanadi), `ASSIGNED` (kuryer majburiy, almashtirish), `ASSIGNED/FAILED → READY`. Yangi: `/warehouse/queue`, `/warehouse/orders/:id`, `/warehouse/pick-list`, `/warehouse/couriers`, `/warehouse/packed-photos`, `/files/packed/:name`, `/stock`, `/stock/movements` (GET/POST), `/orders/:id/invoice.pdf`, `/admin/settings/requisites`. `activity_log`: yig'ishni boshladi / tayyorladi / kuryerga berdi. Hujjat: docs/04 "Ombor".
- **Nakladnoy PDF:** A4, BARFF logo (`assets/brand/barff-logo-dark-360.png`), rekvizitlar sozlamadan, oluvchi, jadval (sahifalarga bo'linadi), jami, imzo joylari. `pdf-lib` (sof JS — SAVOLLAR #74).
- **core:** umumiy `StockScreen` (qidiruv, "Faqat kamlar", bor/band/bo'sh/min, kamlar qizil, Kirim/Tuzatish oynasi, harakatlar tarixi) — Ombor ilovasi va Admin → Ombor; `openPdf` (Blob URL, iOS popup blokeri).
- **Ombor ilovasi (planshet birinchi):** Navbat — kun (Bugun/Ertaga/Hammasi), bo'limlar soni bilan, kunlik jami (mahsulot bo'yicha yashik, javon tartibida), kartalar (kechikkani qizil chiziq, belgilangan qatorlar, izoh, kuryer), "Qabul qilib yig'ish" (qoldiq yetmasa ro'yxat + "Baribir boshlash"), "Kuryerga berish" (bo'sh kuryerlar oldin, yuklamasi va bugun yetkazgani bilan), kuryerni almashtirish, qaytarib olish, `FAILED → Tayyor`. Yig'ish ekrani (preview.html "Ombor planshet"): katta qatorlar, javon joyi, 44+ px belgilash tugmasi (belgilar planshetda saqlanadi), qatorni bosish — kamomad oynasi (haqiqiy miqdor + izoh), yon panel: "Bajarildi 3 / 4", kamomad va izoh eslatmalari, Nakladnoy, tayyor yuk rasmi (ixtiyoriy), "Tayyor" faqat hammasi belgilanganda / "Kamomadni yuborish"; telefon va tik planshetda asosiy tugma pastda yopishib turadi. Qoldiq sahifasi.
- **Admin:** Ombor bo'limi (qoldiq, admin — kirim/tuzatish), buyurtma tafsilotida "Nakladnoy (PDF)", Tizim sozlamalari → Nakladnoy rekvizitlari.

**Tekshirildi**
- `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — yashil: shared 2530, api 136 (MySQL: kirim/tuzatish/403, to'liq oqim navbat → kunlik jami → NEW→PICKING (avto CONFIRMED, band) → READY to'liq emas 409 → PICK_ISSUE → diler davom (miqdor/summa/band kamaydi) → rasm → READY → kuryer (yo'q → 400, bir xil → 400, almashtirish) → READY ga qaytarish; ombor kamomad bilan boshlash; admin tasdig'i yoqilganda NEW ko'rinmaydi; nakladnoy PDF; rekvizitlar), ui 70, core 43, diler 33, admin 15, ombor 10, smy 8, portal 4, kuryer 3.
- `pnpm size` — 5/5 chegarada (admin 177,5 KB; ombor sahifalari lazy).
- `pnpm e2e` — 68/68. Yangi: 1024 va 768 px — navbat → "Qabul qilib yig'ish" (If-Match) → belgilash → "Tayyor"; 360 px — kuryerga berish, yig'ish ekrani, qoldiq; hammasida gorizontal siljish yo'q (e2e 768/360 px da qator kengligi xatosini topdi — tuzatildi).

**Qoldi / keyingi bosqichlarga**
- Kuryer ilovasi (`ASSIGNED → ACCEPTED ...`), reyslar, dispetcher — o'z bosqichlarida.
- Nakladnoyda kirill harflari (SAVOLLAR #74), haqiqiy rekvizitlar (#77).
- Haqiqiy planshetda (iPad/Android) qo'lqop bilan sinov.

**Ochiq savollar:** `docs/SAVOLLAR.md` #74–80.

## B11 — Admin tasdiqlash

**Qilindi**
- **shared:** `admin-orders.ts` — qoldiq effekti (`stockEffect`: band / bo'shatish / chiqim), `STOCK_HELD_STATUSES`, Kanban ustunlari (`KANBAN_COLUMNS`, telefonda tablar), `/admin/orders` so'rov/karta/tafsilot sxemalari, majburiy tuzatish va ichki izoh sxemalari; `allowShortage` transition va tahrirga qo'shildi.
- **API:** `POST /orders/:id/transition` — bitta tranzaksiya: buyurtma `FOR UPDATE`, `If-Match` versiya, holat mashinasi, `order_events`, qoldiq `FOR UPDATE` + `stock_movements` (`RESERVE`/`UNRESERVE`/`OUT`); yetmasa `409 STOCK_NOT_ENOUGH` (admin/menejer `allowShortage` bilan o'tkazadi, tarixda belgi). `PATCH /orders/:id` — admin/menejer istalgan faol buyurtmani tahrirlaydi (narx muzlatilgan, qoldiq qayta band). `POST /orders/:id/force-status` (faqat ADMIN, sabab, audit). `GET /admin/orders`, `GET /admin/orders/:id`, `PATCH /admin/orders/:id/note`. Hujjat: docs/04.
- **Admin:** `/orders` — Kanban (5 ustun: Yangi, Tasdiqlandi, Yig'ilmoqda, Tayyor, Yo'lda) ⇄ Jadval (holat filtri, "yakunlanganlar ham"), filtrlar (sana, diler, kuryer, to'lov), qidiruv, har 10 s yangilanish, yangi buyurtma ovozi (yoqish/o'chirish) + toast + kartani belgilash; kartada "kim harakat qildi" ("Ombor qabul qildi — Bobur, 09:31") va "Magazindan uzoqda"; telefonda Kanban → tablar. `/orders/:id` — magazin kartasi (qarz, limit, qolgan limit, qarzga limitdan oshsa ogohlantirish, xaritada manzil), buyurtmani olgan diler + masofa, qator bo'yicha qoldiq (✓/⚠), Tasdiqlash / Tahrirlash (Sheet: miqdor, mahsulot qo'shish, sana, oyna, to'lov, izoh) / Rad etish (sabab + chiplar) / Bekor qilish / Majburiy tuzatish, qoldiq yetmasa ogohlantirish oynasi, boshqa xodim o'zgartirsa xabar, ichki izoh, tarix (majburiy/kamomad/avtomatik belgilar), klaviatura: A, R, E, J/K.
- **Tuzatildi:** i18n kalitlari ko'paygach diler `CartLines` da TS "excessively deep" — `t` funksiyaga uzatilmaydi, hook ishlatiladi.

**Tekshirildi**
- `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — yashil: shared 2526, api 131 (MySQL: band/bo'shatish, **bir vaqtda ikki tasdiqlash → 200 + 409, qoldiq bir marta band**, eskirgan If-Match → 409, **yetarli bo'lmagan qoldiq → 409 / admin allowShortage**, admin tahriri (muzlatilgan narx), majburiy tuzatish (403/400/audit), ro'yxat filtrlari, tafsilot + izoh), ui 70, core 43, diler 33, admin 15, smy 8, portal 4, ombor 3, kuryer 3.
- `pnpm size` — 5/5 chegarada (admin 177,2 KB; buyurtma sahifalari lazy).
- `pnpm e2e` — 63/63. Yangi: 1280 px Kanban (5 ustun, gorizontal siljish yo'q), Jadval, tafsilot → A tugmasi → qoldiq ogohlantirishi → "Baribir tasdiqlash" (If-Match yuboriladi); 360 px — tablar.

**Qoldi / keyingi bosqichlarga**
- Ombor kirimi (`/stock`, B12) — hozircha qoldiq kam bo'lsa admin "Baribir tasdiqlash" bilan o'tkazadi (SAVOLLAR #70).
- Kuryer biriktirish (`/dispatch`), ombor ekranlari — o'z bosqichlarida.
- Telegram/push xabarnoma yangi buyurtma haqida — B-Telegram bosqichida (hozir admin ilovasida ovoz + polling).

**Ochiq savollar:** `docs/SAVOLLAR.md` #70–73.

## B10 — Diler buyurtma olish

**Qilindi**
- **shared:** buyurtma sxemalari (`orderCreateSchema` — `clientId`/`shopClientId`, GPS, `offlineCreatedAt`), yetkazish kunlari (cutoff, ish kunlari, Toshkent), agent home/stats/sync sxemalari, chek snapshot va sozlamalari.
- **API:** `POST /orders` (Idempotency-Key, narx muzlatish, minimal summa, kredit limiti, `BRF-YYMMDD-NNNN`, GPS masofa — faqat xodimlarga, offline vaqt ≤ 72 soat, `order_events` + `activity_log`), `GET/PATCH /orders/:id` (versiya bilan), `transition`, `/agent/config|home|orders|stats`, `/shops/:id/frequent-products`, `/sync`, cheklar (`receipts` jadvali, ochiq `/public/receipts/:code`), admin chek sozlamalari. Hujjat: docs/04 "Buyurtmalar".
- **core:** IndexedDB outbox (magazin → buyurtma tartibi, tarmoq/5xx/401 da to'xtaydi, 4xx — "xato"), `useOutboxSync` (ochilishda, `online`, ko'rinishda, har 30 s), `useOnline`, polling (`realtimeQueryOptions`, 10 s, fonda emas), offline banner, Profil havolalari.
- **Diler:** Bosh ekran (salomlashuv, bugungi 4 ko'rsatkich, "Yangi buyurtma" → Mahsulotdan / Magazindan, yaqin magazinlar, faol buyurtmalar); Rasmiylashtirish — bitta ekranda 4 blok (magazin + mini-xarita + limit, sana Bugun/Ertaga/Indinga/boshqa + oyna, to'lov, izoh chiplari) va SwipeToConfirm "Omborga yuborish"; Muvaffaqiyat (yuborildi / navbatda); Buyurtmalarim (tablar, filtr, timeline, PICK_ISSUE kartasi, narx farqi, NEW da tahrir/bekor); Yuborilmaganlar; Statistika; katalogda "Oldingi buyurtmalar" chipi va "Takrorlash"; offline yangi magazin ham navbatga tushadi.
- **Cheklar (docs/14):** `Receipt` komponenti, 58/80 mm, QR (uqr, SVG), PNG ulashish (Web Share), havola + WhatsApp, Bluetooth ESC/POS (faqat Android/Chrome; iOS da yashirin), PDF (chop etish oynasi); portal `/c/<code>` sahifasi (noindex); Admin → Tizim sozlamalari → Chek.
- **Tuzatildi (e2e topdi):** yangi qurilmada birinchi marta Bosh ekrandan magazin tanlansa, savat egaga bog'langanda magazin o'chib ketardi; Bosh ekran va sana tanlashda o'zbekcha sana ("Chorshanba, 9-dekabr") — Android Chrome'da `uz` ICU yo'q edi; bugungi ko'rsatkichlar 360–390 px da 2×2 to'r.

**Tekshirildi**
- `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — yashil: shared 2519, api 122 (MySQL: idempotentlik, minimal summa, limit, offline narx, tahrir/versiya, PICK_ISSUE, home/stats/sync, cheklar), ui 70, core 43, diler 33, admin 10, smy 8, portal 4, ombor 3, kuryer 3.
- `pnpm size` — 5/5 chegarada (diler 176,6 KB; offline qatlam alohida chunk).
- `pnpm e2e` — 59/59. Yangi (docs/13 §12): saqlangan magazin + 3 mahsulot → yuborildi (~4 s, chegara 30 s); internetsiz → "Buyurtma saqlandi", aloqa qaytganda bitta buyurtma; javob yo'qolsa qayta yuboriladi, lekin buyurtma bitta (bir xil Idempotency-Key); 360/390/768/1024 × uz/ru/uz-Cyrl × qorong'i mavzu — 6 ekranda gorizontal siljish yo'q.

**Qoldi / keyingi bosqichlarga**
- Kuryer cheki (`DELIVERY`) — kuryer bosqichida; Ombor/Kuryer ekranlari — o'z bosqichlarida.
- Jonli xarita (kuryer qayerda) — docs/11 bosqichida.
- Haqiqiy qurilmada sinov: iPhone PWA (Web Share rasm), Android + Bluetooth printer (printer tanlangach, SAVOLLAR #38).
- Chekda logo — vektor logo kelgach (SAVOLLAR ochiq).

**Ochiq savollar:** `docs/SAVOLLAR.md` #61–66.

## B05b — SSH'siz deploy (pull)

Hosting SSH'ni tashqi IP'lardan bloklaydi (SAVOLLAR #28) — GitHub serverga ulanolmaydi, shuning uchun server o'zi tortadi.

**Qilindi**
- `.github/workflows/release.yml` — CI `main` da yashil bo'lgach (yoki qo'lda, istalgan `ref` — orqaga qaytarish): build → `deploy` branchiga bitta commit (force push): `web/` (portal + 5 ilova, `assemble-web.sh`), `api/` (`apps/api/dist`, migratsiyalar bilan, `.map` siz), `server-pull.sh`, `RELEASE` (manba commit). Oxirida 12 daqiqagacha `/api/v1/health` da yangi versiya kuzatiladi (faqat ma'lumot).
- `scripts/server-pull.sh` — cPanel Cron (har 5 daqiqa): lock (`mkdir`, eskirgan lock tozalanadi) → `git fetch --depth=1 deploy` → yangi commit yo'q bo'lsa jim chiqish → build tekshiruvi → zaxira (`~/.barff-deploy/backup`) → migratsiya (yangi kod + `~/barff-diler-api/.env`; xato bo'lsa hech narsaga tegilmaydi) → API va veb almashtiriladi (`.env*`, `tmp/`, `uploads/`, `node_modules/`, loglar, `public_html/diler/api/`, `.well-known/` saqlanadi; Passenger `.htaccess` bloki saqlanadi; avval yangi xeshlangan fayllar) → `tmp/restart.txt` → `/api/v1/health` (yangi versiya kutiladi) → xato bo'lsa zaxiradan qaytarish. Xato bergan commit qayta urinilmaydi (yangi commit yoki `--force`). `--status`. Log `~/barff-diler-deploy.log` (1 MB dan oshsa qisqartiriladi). `rsync` bo'lmasa `cp` bilan ishlaydi. Butun skript `main()` ichida — `git reset` o'zini yangilasa ham buzilmaydi.
- `deploy.yml` (SSH) — ixtiyoriy: qo'lda yoki repo variable `DEPLOY_MODE=ssh`.
- `docs/DEPLOY.md` qayta yozildi: faqat cPanel (Terminal / Git Version Control / Cron Jobs / File Manager), telefondan; SSH ilova kerak emas. docs/07 §4, docs/01 yangilandi.

**Tekshirildi**
- `server-pull.sh` — soxta release repo, soxta `node`/`curl` bilan (rsync'siz muhit): birinchi deploy; yangi commit yo'q → jim; migratsiya xato → eski versiya o'zgarmadi, keyingi cron qayta urinmadi; `--force` → yangilandi; health xato → zaxiradan tiklandi; `.env`, `uploads/`, `api/`, `.well-known/` saqlandi, ortiqcha fayl o'chirildi; Passenger bloki saqlandi; band va eskirgan lock.
- `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — yashil.

**Qoldi**
- Serverda: klon + Cron (docs/DEPLOY.md 2–4-qadam), birinchi deployda SAVOLLAR #15, #17, #67 tasdiqlanadi.

**Ochiq savollar:** `docs/SAVOLLAR.md` #67–69.

## Qo'shimcha — PDF'da kirill harflari (2026-12-09)

- Nakladnoy (`invoice-pdf.ts`) va obuna kvitansiyasi (`receipt-pdf.ts`) endi rus va o'zbek kirill harflarini chiqaradi.
- Yondashuv: `assets/fonts/DejaVuSans*.ttf` (erkin litsenziya, `LICENSE-DejaVu.txt`) + `@pdf-lib/fontkit` (sof JS), faqat ishlatilgan harflar joylanadi (subset) — PDF ~50–80 KB.
- `build.mjs` shriftlarni `dist/fonts` ga ko'chiradi; shrift topilmasa Helvetica zaxira (kirill o'rniga `?`).
- Shriftda yo'q belgi (masalan, xitoy harfi) `?` bo'ladi; tipografik apostrof/qo'shtirnoq oddiyga almashtiriladi.
- Diler cheki (brauzer, Inter shrifti) va termoprinter (ESC/POS, CP866) kirillni avvaldan qo'llaydi — o'zgarmadi.
- Testlar: `src/lib/pdf-fonts.test.ts` (4 ta).

## Qo'shimcha — "Diler" → "Agent" va admin xodim qo'shadi (2026-12-09)

**Mijoz talabi:** diler ilovasi nomi "Agent" bo'lsin; agent, omborchi va kuryerni admin o'zi ro'yxatdan o'tkazib parol bersin, ular shu parol bilan kirsin.

**Qilindi**
- Nom: ilova "BARFF Agent" (sarlavha, iPhone ikonka nomi, manifest, portal), barcha matnlar (uz, ru, uz-kirill) "diler" → "agent", nakladnoyda "Agent". Manzil `/diler/` o'zgarmadi (SAVOLLAR #85).
- API: `GET/POST /admin/users`, `PATCH /admin/users/:id`, `POST /admin/users/:id/password` (faqat ADMIN, `packages/shared/src/staff.ts`). Bloklash, telefon yoki parol o'zgarsa — sessiyalar darhol yopiladi; har amal audit jurnaliga (parolsiz).
- Admin → **Xodimlar**: ro'yxat (rol filtri, qidiruv), "Xodim qo'shish" (rol, ism, telefon, parol — "Parol yaratish" tugmasi, kuryerga mashina), keyin kirish ma'lumotlari oynasi (ilova manzili, telefon, parol, "Nusxa olish"). Tahrirlash, yangi parol, bloklash/faollashtirish. 4 holat (skeleton, bo'sh, xato, ma'lumot).
- Testlar: `staff.integration.test.ts` (4 — agent/omborchi/kuryer admin bergan parol bilan kiradi, bloklash, yangi parol, ruxsat), `apps/admin/src/users/staff.test.tsx` (4).

**Ochiq savollar:** `docs/SAVOLLAR.md` #85–87.

## Qo'shimcha — telefonsiz xodim (login) va ilova ikonkalari (2026-12-09)

**Mijoz talabi:** har ilovaning o'z ikonkasi bo'lsin; ro'yxatdan o'tkazishda telefonga kod kelmasin, xodimning raqami ixtiyoriy bo'lsin.

**Qilindi**
- Baza: `users.phone` ixtiyoriy, yangi `users.login` (unikal) — migratsiya `0008_staff_login`.
- Kirish: `POST /auth/login {login, password}` — telefon yoki login (eski `{phone}` ham ishlaydi). Kirish ekranida "Telefon / Login" tanlovi (oxirgisi eslab qolinadi). SMS kod yo'q.
- Admin → Xodimlar: telefon va login ixtiyoriy (kamida bittasi), band login/telefon — maydon ostida xato; kirish ma'lumotlari oynasida login ko'rinadi. Profil va sozlamalarda telefon yoki login.
- Telefonsiz kuryer/agent bo'lsa — dispetcher, buyurtma sahifalarida qo'ng'iroq tugmasi chiqmaydi.
- Ikonkalar: `scripts/gen-app-icons.mjs` — Agent (yashil, magazin), Ombor (sariq, ombor), Kuryer (ko'k, yuk mashinasi), Admin (to'q, doska), SMY (binafsha, qalqon); manifest, iPhone `apple-touch-icon`, brauzer yorlig'i (SVG).
- Testlar: staff integratsiya (+1: login bilan kirish, band login, olib tashlash), admin (+1), core kirish (+1).

**Ochiq savollar:** `docs/SAVOLLAR.md` #88–89.


## B14 — Kuryer ilovasi + yetkazish cheki (2026-12-09)

**Qilindi**
- **Server** (`apps/api/src/modules/courier`): `GET /courier/orders`, `/courier/orders/:id`, `/courier/cash`, `/courier/history`, `PATCH /courier/status`, `POST /courier/location`, `POST /courier/proof-photos`, `/courier/signatures`, `POST /admin/trips/:id/handover`. Hujjat: docs/04 "Kuryer (B14)".
- **O'tishlar** order-machine orqali (`POST /orders/:id/transition`, endi COURIER ham):
  - `ACCEPTED` / `ON_THE_WAY` — joylashuv bilan; reys `ACTIVE`, kuryer `BUSY`.
  - `DELIVERED` — naqd (farq bo'lsa izoh majburiy), dalil rasmi, imzo, qabul qiluvchi ismi, kam topshirilgan yashiklar (qolgani omborga qaytadi, summa qayta hisoblanadi).
  - Qarz jurnali birinchi marta yoziladi (`ledger_entries`, `shops.balance`), `paidAmount` va `paymentStatus` yangilanadi.
  - `FAILED` — tayyor sabab (yopiq, javob yo'q, rad etdi, manzil noto'g'ri, boshqa); yuk band qoladi.
  - Reys tugasa — `DONE`, naqd jami; kuryer yana `FREE`.
- **Sozlamalar** (migratsiya `0009_b14_courier`): "qabul = yo'lga chiqish", imzo (o'chiq / ixtiyoriy / majburiy), rasm majburiy. Yangi jadval `courier_live` — kuryerning oxirgi joylashuvi (B15 jonli xarita uchun).
- **Yetkazish cheki** (docs/14): kuryer `DELIVERY` chek beradi — olingan naqd, magazin qarzi, qabul qiluvchi. Chek oynasi umumiy kodga ko'chirildi (`@barff/core/receipt`, lazy) — Agent ham, Kuryer ham ishlatadi.
- **Kuryer ilovasi** (`apps/kuryer`):
  - Topshiriqlar: katta kartalar, katta to'lov bloki (naqd — to'q sariq), kechikkani qizil, yashik, og'irlik, masofa. "Ishdaman / Dam" tugmasi, qo'ldagi naqd.
  - Yangi topshiriq kelganda ovoz va tebranish.
  - Tafsilot: xarita, magazin va agentga qo'ng'iroq, yuk ro'yxati.
    - "Surib qabul qilish" → "Yo'lni ko'rsatish" (Yandex Navigator; 1.5 s da ochilmasa Yandex Xaritalar) → "Yo'lga chiqdim" → "Topshirish" / "Yetkazilmadi".
  - Topshirish: yashik sonini kamaytirish, naqd (avtomatik kutilgan summa), izoh, rasm, imzo, kim qabul qildi → surib tasdiqlash → "Topshirildi!" va chek.
  - Kassa (bugungi naqd, adminga topshirilmagani), Tarix (sabablari bilan).
  - Sozlamalar: navigator tanlovi (Yandex Navigator / Yandex Xaritalar / Google Maps), ovoz.
  - Yo'lda joylashuv 30 s da bir yuboriladi (faqat yetkazish paytida).
  - Har ekran 4 holatda; 3 tilda.
- **Tuzatildi:** yuk va magazin rasmlari faqat WebP qabul qilardi, iPhone esa JPEG yuboradi — endi WebP, JPEG, PNG qabul qilinadi.
- **Testlar:**
  - API: `courier.integration.test.ts` (6).
  - shared: `courier.test.ts` (6).
  - Kuryer jsdom (7).
  - Playwright `kuryer.spec.ts` (360 va 390px; to'liq yo'l: qabul → yo'lga chiqish → topshirish).
  - Hammasi: lint, typecheck, test (API 160), build, size (kuryer 175.5 KB), e2e 76 — yashil.

**Qoldi**
- Admin ekranida "Naqdni qabul qildim" tugmasi (API tayyor: `POST /admin/trips/:id/handover`) — Moliya bo'limi bilan (docs/10).
- Admin sozlamalar ekranida kuryer sozlamalari (qabul = yo'lga chiqish, imzo, rasm) uchun tugmalar — hozir standart qiymatlar ishlaydi, o'zgartirish faqat bazada.
- Jonli xarita va GPS qurilma — B15.

**Ochiq savollar:** `docs/SAVOLLAR.md` #90–95.

## B15 — Jonli GPS kuzatuv (faqat telefon)

**Qilindi**
- **Mijoz qarorlari:** mashina GPS qurilmasi hozircha yo'q — joylashuv faqat kuryer telefonidan (SAVOLLAR #96); «Ishdaman» majburiy — «Dam» da buyurtma ko'rinadi, bildirishnoma keladi, lekin qabul qilib bo'lmaydi (#97).
- **Baza** (migratsiya `0010_b15_tracking`): `positions` (joylashuv tarixi), `tracking_alerts` (ogohlantirishlar), `order_tracking` (geozona), `courier_live` ga tezlik/yo'nalish/to'xtagan vaqt, `users.tracking_consent_at`; sozlamalar `tracking_overspeed_kmh`, `positions_keep_days`.
- **shared** `tracking.ts`: manba tanlash, hudud va sakrash tekshiruvi, yo'nalish, geozona bosqichlari, ETA, iz soddalashtirish, to'xtashlar, kunlik hisob, marker rangi, sxemalar (11 test).
- **API:** telefon nuqtasi (`/courier/location`), rozilik (`/courier/status`), qabulda «Ishdaman» tekshiruvi, `/admin/tracking/live|trail|report`, `/orders/:id/tracking` (faqat o'z buyurtmasi, faqat yo'lda), `/public/receipts/:code/tracking`; geozona (≤ 1 km, ≤ 150 m) va agentga bildirishnoma; ogohlantirishlar; har daqiqa "signal yo'q" va kuniga bir eski nuqtalarni tozalash. Integratsiya testi 3 ta (163 jami).
- **Kuryer ilovasi:** «Ishdaman» birinchi marta — rozilik oynasi; «Ishdaman» da GPS har sahifada ishlaydi (10 s / 30 m, turib qolsa daqiqada bir), yo'lda ekran o'chmaydi (Wake Lock), GPS holati belgisi; «Dam» da topshiriq sahifasida "Avval «Ishdaman» ni yoqing" va katta tugma.
- **Xarita** (`MapView`): kuryer markeri (yo'nalish strelkasi, holat rangi, silliq siljish), chiziqlar (iz, marshrut), `fitPoints`.
- **Admin → Kuzatuv** (`/tracking`): jonli xarita (5 s), kuryerlar paneli, kuzatib borish, tanlangan kuryerning bugungi izi va manzillarga yo'nalishi, ogohlantirishlar; Tarix — kun bo'yicha iz, to'xtashlar, yetkazishlar, pleyer (×10/×30/×60); Hisobot — davr bo'yicha km, vaqt, yetkazishlar.
- **Agent** buyurtma sahifasi (yo'lda): "Kuryer qayerda" — xarita, bosqich, masofa, taxminiy vaqt, "sizdan oldin N ta", to'liq ekran.
- **Chek sahifasi** `/c/:code`: yo'ldagi buyurtma uchun kuzatuv kartasi (bosqich, masofa, vaqt, "Xaritada ko'rish" — Yandex marshrut havolasi).
- **Testlar:** lint, typecheck, test (API 163, shared 2547, kuryer 16, admin 29, portal 5), build, size (admin 179.3 KB, kuryer 176.6 KB), e2e 76 — yashil.

**Qoldi**
- Mashina GPS qurilmasi (agar kerak bo'lsa).
- Chek sahifasida haqiqiy xarita (hozir havola) — portalga xarita kaliti kerak.
- Admin sozlamalar ekranida tezlik chegarasi va saqlash muddati uchun tugmalar (hozir standart qiymatlar).

**Ochiq savollar:** `docs/SAVOLLAR.md` #96–97.


## Xodimni o'chirish, xodim rasmi va yangi dizayn (v2 "Quiet Premium")

**Qilindi**
- **Xodimni o'chirish** (migratsiya `0011_staff_delete`, `users.deleted_at`): `DELETE /admin/users/:id` — yumshoq o'chirish, telefon/login bo'shaydi, sessiyalar yopiladi, faol buyurtmali kuryer — 409, o'zini — 400 (SAVOLLAR #98). Admin → Xodimlar → Tahrirlash oynasi pastida "Xodimni o'chirish" (tasdiq bilan).
- **Xodim rasmi:** `POST/DELETE /admin/users/:id/avatar`, `GET /files/avatars/:name`; brauzer rasmni markazdan kvadrat qirqib 512 px WebP qiladi (`compressImage({ square })`). Ro'yxatda rasm yoki bosh harflar.
- **Dizayn:** yangi palitra (vazmin zumrad, neytral kulranglar, och holat ranglari, yorug' va qorong'i tema — hammasi WCAG AA), yumshoq neytral soyalar, ingichka ikonkalar, ixcham tugmalar va segment boshqaruvi, yengil kartalar va chiplar.
- **Sozlamalar** iOS uslubida qayta qilindi: profil kartasi, guruhlangan ixcham qatorlar (`ListGroup`/`ListRow`/`ListButtonRow` — `packages/ui`), til — tizim ro'yxati, mavzu — kichik ikonka tugmalar, parol va chiqish — qatorlar.
- Testlar: API staff 7 (o'chirish, rasm), admin xodimlar 6.

- **Butun tizim** (mijoz: "bitta oyna emas, butun tizim"): 5 ta ilova demo ma'lumot bilan rasmga olinib, birma-bir ko'rib chiqildi.
  - Admin yon paneli yorug' va havodor (qorong'i temada — to'q), `--sidebar-*` tokenlari; logo temaga qarab.
  - Yangi komponentlar: `Switch` (iOS o'chirgich), `ChoiceList` (✓ belgili tanlov ro'yxati) — tizim sozlamalari (cheklar), kuryer sozlamalari (navigator, ovoz), "Yetkazilmadi" sabablari.
  - Profil sahifalari (agent, kuryer) — guruhlangan ro'yxat; Kanban ustunlarida holat rangidagi nuqta, ixcham kartalar; kuryer kartasida "naqd olinmaydi" bloki vazmin (naqd olinadigani — ko'zga tashlanadigan, docs/06 §4).
  - Hamma joyda: og'ir (extrabold) shrift → bold, KATTA HARFLI yorliqlar → oddiy, 2 px chegaralar → 1 px, maydonlar 44 px, sarlavhalar ixchamroq.
- Tekshiruv: lint, typecheck, test (API 165, admin 30, ui 70, core 44...), build, size (admin 179.3 KB), e2e 76 — yashil.

**Qoldi**
- Hali qurilmagan bo'limlar ("Tez orada": admin bosh sahifa, magazinlar, agentlar, hisobotlar...) o'z bosqichida shu uslubda qilinadi.


## Holat ranglari (mijoz: "har bir jarayon o'z rangida bo'lsin")

**Qilindi**
- Kuryer "Ishdaman / Band / Dam" — ixcham kapsula: Ishdaman — ko'k (yo'lda rangi, pulsli nuqta), Band — sariq, Dam — kulrang + oy ikonkasi.
- Amal tugmalari o'zi olib boradigan holat rangida (`Button tone`, `SwipeToConfirm tone`, `buttonClass(..., tone)`; yangi token `--on-status`):
  - kuryer: "Qabul qilish" — qabul/yo'lda rangi, "Yo'lga chiqdim" — yo'lda, "Topshirdim" — yetkazildi (yashil), "Yetkazilmadi" — qizil;
  - ombor: "Yig'ishni boshlash" — yig'ilmoqda, "Tayyor" — tayyor, "Kuryerga berish" — kuryerga berildi; "Davom ettirish" — yumshoq rangli;
  - admin: "Tasdiqlash" — tasdiqlandi rangi.
- Buyurtma kartalarida chap tomonda holat rangidagi chiziq (admin Kanban, dispetcher, agent buyurtmalari, kuryer topshiriqlari, ombor navbati); kechikkan — qizil.
- Tekshiruv: lint, typecheck, test, build, size (admin 179.7 KB), e2e 76 — yashil.


## B16 — Bildirishnomalar va Telegram bot

**Qilindi**
- **Baza** (migratsiya `0012_b16_notifications`): `notifications` ga push/Telegram holati, `notification_marks`, `telegram_bot` (token AES-256-GCM shifrlangan), `telegram_chats`, `telegram_link_codes`, `telegram_outbox`, `telegram_actions` (bir martalik nonce), `telegram_event_routes`.
- **Hodisalar:** buyurtma yaratilishi va har bir holat o'tishi bilan bir tranzaksiyada bildirishnoma + Telegram navbati yoziladi (rol bo'yicha: agent, admin, ombor, kuryer).
- **Web-push:** sof Node `crypto` (RFC 8291 + VAPID), `/push/config`, `/push/subscribe`; 410 — obuna o'chadi. Har ilovada `push-sw.js` (Workbox `importScripts`): xabar → bildirishnoma, bosilsa buyurtma ochiladi; kuryerga yangi topshiriq — ovozli/tebranuvchi.
- **Telegram bot** (webhook, `secret_token`): Admin → Tizim sozlamalari → Telegram bot — qadamlar, token (parol maydoni, hech qachon qaytarilmaydi/logga tushmaydi), holat paneli, guruhlarni `/ulash KOD` bilan ulash, sinov xabari, uzish, "qaysi xabar qaysi guruhga" jadvali.
  - Rolga qarab buyruqlar (`/bugun`, `/navbat`, `/kassa`, `/buyurtmalar`, `/balans`, `/til`...); admin botdan yangi buyurtmani tasdiqlaydi/rad etadi (sabab tanlab), kuryer "Qabul qilish" — RBAC + holat mashinasi, nonce bir marta, xabar tahrirlanadi.
  - `telegram_outbox`: chatga 1 xabar/s, guruhga 20/daqiqa, 429 `retry_after`, 403 — chat uziladi, 5 urinish.
  - Kunlik hisobot: admin 20:00, ombor 08:00; eslatmalar: NEW 30 daqiqa, ASSIGNED 15 daqiqa; qoldiq kam.
- **Har ilovada:** sarlavhada qo'ng'iroqcha (o'qilmaganlar soni), `/notifications` sahifasi (4 holat, "Hammasini o'qildi", bosilsa buyurtma), Sozlamalar → push o'chirgichi va "Telegram'ni ulash" (10 daqiqalik havola) / uzish.
- **Cron:** `/api/v1/cron/tick` (`X-Cron-Key`) — `docs/DEPLOY.md` §6a.
- Hajm uchun: obuna matnlari ham lazy chunk'ga o'tdi (admin 179.4 KB).
- Tekshiruv: lint, typecheck, test (API 184, shared 2572, core 51, admin 33...), build, size (hammasi ≤ 180 KB), e2e 76 — yashil.

**Qoldi**
- VENDOR obuna xabarlari — avvalgidek alohida `VENDOR_BOT_TOKEN` orqali (B07), o'zgarmadi.
- iPhone o'rnatish sahifasi (`/install`) — docs/08 bosqichida.

**Ochiq savollar:** `docs/SAVOLLAR.md` #100–104.


## B17 — To'liq Moliya bo'limi

**Qilindi**
- **Baza** (migratsiya `0013_b17_finance`): `cash_accounts`, `cash_movements`, `expense_categories`, `expenses`, `payment_allocations`, `cash_closings`; `products.cost_price` (bir yashik tannarxi), `ledger_entries.cash_account_id`, `reversal_of_id`; `REVERSAL` jurnal turi; `ACCOUNTANT` (Buxgalter) roli ishlatiladi. Seed: standart kassalar (naqd, bank, onlayn) va xarajat turlari.
- **Qoidalar:** topshirishda `ORDER_DEBIT` + `PAYMENT_CASH` va magazin balansi bitta tranzaksiyada; "Qarzga" buyurtma limitdan oshsa yoki admin bloklagan/qarz N kundan eski bo'lsa (`creditBlockDays` sozlamasi) — 422 `CREDIT_BLOCKED`/`CREDIT_LIMIT_EXCEEDED`. Kassadan mablag'dan ortiq chiqim — 422 `CASH_INSUFFICIENT`.
- **API** (`modules/finance`): to'lov qabul qilish (FIFO yoki qo'lda taqsimlash, ortiqchasi — avans), storno (teskari yozuv, sabab majburiy), kvitansiya PDF; qarzdorlar (filtrlar, limit/blok, agentga eslatma); kassalar, o'tkazma, kuryerdan naqd qabul qilish, kunni yopish va Z-hisobot PDF; xarajatlar (chek rasmi, bekor qilish); foyda (tannarx yo'q bo'lsa taxmin qilinmaydi — "Tannarx kiritilmagan"); umumiy ko'rsatkichlar, qarz yoshi; akt-sverka (JSON/PDF/Excel); 7 ta hisobot (PDF/Excel). Excel — o'zimizning kichik XLSX yozuvchi (`lib/xlsx.ts`, bog'liqliksiz).
- **Ruxsatlar (docs/10):** ADMIN/ACCOUNTANT — hammasi; MANAGER — To'lovlar va Qarzdorlar, to'lov qabul qiladi; OWNER — faqat ko'radi. Storno, xarajat, kassa yopish/o'tkazma, limit — faqat ADMIN/ACCOUNTANT (serverda tekshiriladi).
- **Admin `/finance`** (lazy): 8 ta bo'lim — Umumiy, To'lovlar, Qarzdorlar, Kassa, Xarajatlar, Foyda, Akt-sverka, Hisobotlar. Telefonda jadvallar kartaga aylanadi. Mahsulot formasida "Tannarx" maydoni.
- **Diler magazin sahifasi:** "Qarz va hisob-kitob" kartasi — qarz/avans, qarzga mumkin, limit chizig'i, oxirgi harakatlar, akt-sverka PDF (telefonda "Ulashish").
- **Testlar:** API 8 ta moliya testi (balans = SUM(jurnal), kassa = SUM(harakatlar), FIFO, storno, limit chegarasi, rollar), admin moliya UI testi (ADMIN 8 bo'lim, MANAGER 2 bo'lim, storno yo'q, OWNER to'lov qabul qilmaydi), diler magazin kartasi.
- Tekshiruv: lint, typecheck, test (API 192, shared 2584, admin 36, diler 33, ui 70, core 51...), build, size (admin 179.7 KB, diler 178.0 KB), e2e 76 — yashil.

**Qoldi**
- SMS eslatma yo'q — eslatma agentga (ilova + Telegram) boradi.
- Bank ko'chirmasini avtomatik import qilish — yo'q (qo'lda kiritiladi).

**Ochiq savollar:** `docs/SAVOLLAR.md` #105–110.

## B18 — Dashboard, xarita, Faoliyat hisoboti, boshqaruv

**Qilindi**
- **API** (`modules/board`, hammasi obuna middleware'i ortida, RBAC serverda): `/admin/dashboard` (KPI, 7/30 kunlik sotuv, "Diqqat talab", top magazin/mahsulot), `/admin/activity/*` (xodimlar xulosasi, bitta xodimning kuni, jonli lenta, reyting, PDF/Excel eksport), `/admin/shops/map` + Excel eksport (magazin holati: faol/yangi/qarzdor/uxlab qolgan), `/admin/map/orders`, `/admin/reports/:kind`, `/admin/shops` (ro'yxat, tahrir, agentga biriktirish, o'zgartirish so'rovlarini tasdiqlash/rad etish), `/admin/agents`, `/admin/audit`. 9 ta integratsiya testi.
- **Admin ilovasi** (barcha sahifalar bitta lazy chunk'da):
  - **Bosh sahifa** — 7 KPI karta, sotuv grafigi (buyurtma — yashil, yetkazilgan — ko'k), "Diqqat talab", top magazinlar va mahsulotlar.
  - **Faoliyat** — Xodimlar (har bir xodim kartasi + soatbay grafik), Jonli lenta, Reyting; davr va guruh filtri; xodim kuni sahifasi (`/activity/:id`, xarita + vaqt chizig'i).
  - **Xarita** — magazinlar rang bo'yicha, qatlamlar (buyurtmalar, issiqlik, zavod nuqtasi), filtrlar, magazin kartasi, "Joyi yo'q" ro'yxati, Excel.
  - **Hisobotlar**, **Magazinlar** (ro'yxat + So'rovlar), **Magazin sahifasi** (OWNER/ACCOUNTANT — faqat ko'radi), **Agentlar**, **Kuryerlar**, **Audit jurnali**.
- Rekvizitlarda zavod koordinatasi (lat/lng) — xaritada zavod belgisi.
- `packages/ui` MapView: yangi rang tonlari, marker o'lchami/halqa/ikonka, issiqlik qatlami, klaster eng "yomon" rangni oladi. Ikonkalar umumiy `SvgIcon` orqali (hajm kamaydi).
- Hajm: `modulePreload: false` (barcha chunk'lar baribir service worker tomonidan oldindan keshlanadi) — admin 177.7 KB.
- Tekshiruv: lint, typecheck, test (API 201, admin 42), build, size (admin 177.7, diler 177.7, ombor 174.8, kuryer 176.7, smy 175.3 KB), e2e 76 — yashil.

**Qoldi**
- `daily_user_stats` keshi yo'q — ko'rsatkichlar so'rov paytida hisoblanadi (ma'lumot ko'payganda qo'shiladi).
- Kartadan magazinni xaritada surib joyini o'zgartirish — yo'q (magazin sahifasidan tahrirlanadi).

**Ochiq savollar:** `docs/SAVOLLAR.md` #111–117.

## Dizayn v3 — namuna rasmlar bo'yicha yorqin "shisha" uslub (B19 dan oldin, mijoz talabi)

**Qilindi**
- `design/tokens.css` yangilandi: yorqin yashil brend, holat ranglari, gradientlar (`--grad-*`), yaltiroq qatlam (`--sheen`), qavariq "shisha" soya (`--gloss`), rangli nurli soyalar (`--glow-*`), shisha karta foni (`--card-glass`), sahifa foni nurlari (`--page-glow`); qorong'i temada neon yashil va yashil chegarali kartalar.
- `packages/ui`: `IconTile` (rangli gradient plitka, ikki tonli ikonka), `actionTileClass` (bosh sahifadagi katta plitka-tugmalar), `ProductThumbs` (buyurtma kartasidagi mahsulot rasmlari), holat rangidagi tugmalar va "surib tasdiqlash" — yaltiroq gradient; `Card` — shisha fon; yangi utilitalar `card-glass`, `icon-duo`, `icon-glow`.
- Pastki menyu ingichka (76 → 62 px): faol bo'lim — yashil ikki tonli ikonka + nur, tepada yonib turgan chiziq; qizil gradient belgi.
- API: buyurtma/ombor/kuryer ro'yxatlariga `thumbs` (mahsulot rasmlari, 200px, ko'pi bilan 3 ta); agent bosh sahifasiga haftalik savdo (`week`).
- Diler: bosh sahifa (profil kartasi, "Bugungi savdo" kartasi, 4 rangli plitka), buyurtma kartasi mahsulot rasmi bilan, katalog kartalari, savat paneli.
- Ombor: hisoblagichlar — raqam rangli yaltiroq doira ichida; buyurtma kartasida mahsulot rasmlari; tugmalar gradient.
- Kuryer: topshiriq kartasi (rangli plitka, mahsulot rasmlari, to'lov bloki), surib tasdiqlash tugmasi gradient.
- Admin: yashil gradient yon panel, KPI plitkalari, gradient ustunli grafik, holatlar doira diagrammasi.
- Tekshiruv: lint, typecheck, test, build, size (admin 178.2, diler 178.3, ombor 175.3, kuryer 177.2, smy 175.8 KB), prettier, e2e 76 — yashil.

**Qoldi**
- "BARFF Fruit Drinks" barg logotipi fayli yo'q — hozirgi logo qoldi (#118).
- B19 (PWA sayqal + tezlik) — to'xtatilgan, foydalanuvchi aytganda davom etadi.

**Ochiq savollar:** `docs/SAVOLLAR.md` #118–120.

## B19 — PWA sayqal + tezlik

**Qilindi**
- **Har ilovaning o'z manifesti** (`packages/core/vite/pwa.ts` → `barffPwaOptions`): nom, `id`/`scope` = ilova papkasi, standalone, ikonkalar (192/512/maskable), tezkor havolalar (shortcuts), `lang: uz`. Ikonkalar yangilandi (`scripts/gen-app-icons.mjs`).
- **iOS splash ekranlari** (`scripts/gen-splash.mjs`, `packages/core/vite/splash.ts`): 12 iPhone + 6 iPad, yorug'/qorong'i; Admin va Ombor — gorizontal ham. PNG 64 rangga siqilgan (`upng-js`, sof JS) — ~25 KB/fayl. Service worker ularni oldindan keshlamaydi.
- **Boshlang'ich ekran** (`bootShell`): JS yuklanguncha `index.html` ichida ilova ikonkasi + aylana; tema skripti CSS'dan oldin — qorong'i rejimda oq chaqnash yo'q.
- **Service worker:** `registerType: 'prompt'` — yangi versiya "Yangilash" toast'i (avtomatik qayta yuklash yo'q), har soatda tekshiruv; offline qobiq (`navigateFallback`); rasmlar `CacheFirst` (30 kun), katalog `NetworkFirst` (3 s). Ro'yxatdan o'tish `load` dan keyin alohida chunk'da.
- **O'rnatish:** har ilovada `/install` sahifasi (kirishsiz): iPhone uchun 3 qadam rasmli (telefon maketi), Android — "O'rnatish" tugmasi (`beforeinstallprompt`). iPhone Safari'da pastki banner ("Keyinroq" — 7 kunga yashirinadi). Kirish va Sozlamalarda havola.
- **iPhone qulayliklari:** klaviatura ochilganda pastki menyu yashirinadi, Sheet va pastki tugmalar klaviatura ustiga chiqadi (`--kb-height`); `overscroll-behavior: none`; uzoq bosishda menyu chiqmaydi; ikonkada o'qilmagan bildirishnomalar soni (badge); bosh ekrandan ochilganda xotira "doimiy" so'raladi.
- **Kuryer offline navbati** (`apps/kuryer/src/tasks/queue.ts`): internet yo'q bo'lsa holat o'zgarishi (rasm va imzo bilan) IndexedDB'ga yoziladi, aloqa tiklanganda ketma-ket yuboriladi (versiya avtomatik), server rad etsa — xabar. Ekranda "N ta amal yuborilmagan" paneli + "Hozir yuborish".
- **Tarjima:** `packages/ui` komponentlarining ichki matnlari (yopish, tanlang, qayta urinish, rasm, imzo, menyu ...) endi joriy tilda (ru, uz-Cyrl) — `UiStringsProvider`.
- **Animatsiya:** sahifa almashganda yumshoq paydo bo'lish, ro'yxatlar ketma-ket chiqishi (`stagger`); `prefers-reduced-motion` da o'chadi.
- **Tezlik (Lighthouse, telefon rejimi):** logo PNG 300 KB → WebP 12 KB; kirish kollaji 200 px rasmlar; boshlang'ich ekran; birinchi chizish `startTransition` bilan bo'laklarga bo'lingan; sahifalarni oldindan yuklash `load` dan keyin, bittadan; telefonda avtomatik fokus yo'q. Natija: Performance 91–97, Accessibility 100, Best Practices 96 (5 ilova). Bosh sahifada "Bugungi savdo" kartasi uchun joy oldindan band (CLS 0,10 → 0,01). Katalog kartalari `memo`.
- **CI:** Lighthouse CI (`lighthouserc.json`, 5 ilova × 3 marta, ≥ 90 bo'lmasa qizil); Playwright: manifest/splash/ikonka, `/install` (5 ilova, ru), iOS banner, 5 kenglik (360/390/768/1024/1280) skrinshotlar, Diler CPU ×4 stsenariylari (tugma javobi, CLS). Test serveri endi production kabi gzip + kesh sarlavhalari bilan.
- Tekshiruv: lint, typecheck, test (API 201, shared 2584, core 51, ui 70, diler 33, kuryer 20, admin 42 ...), build, size (diler 179.8, admin 179.7, ombor 176.9, kuryer 179.0, smy 177.4 KB), prettier, e2e 95, Lighthouse CI — yashil.

**docs/08 §6 tekshiruv ro'yxati**
- Avtomatik tekshirildi: to'g'ri nom/ikonka/manifest, splash havolalari, `viewport-fit=cover` + safe-area, 16px input (zoom yo'q), tema tizimga ergashadi, offline "Internet yo'q" banneri, 5 ilova alohida `scope`/`id` (bir-biriga xalaqit bermaydi), iPad gorizontal splash (Admin, Ombor).
- **Haqiqiy iPhone'da tekshirish kerak** (emulyatorda bo'lmaydi): splash va Safari panelsiz ochilish, Dynamic Island, klaviatura ustidagi tugma, push → buyurtma ochilishi, ikonkadagi badge, Yandex Navigator, kamera, yopib-ochganda login saqlanishi.

**Qoldi**
- Tugma javobi (INP): CPU ×4 emulyatsiyada katalog bosishlari ~50–140 ms, sahifa almashish ~130–260 ms — Diler maqsadi ≤ 100 ms ga hali yetmagan (#121). Haqiqiy o'rta Android'da o'lchash kerak.
- Bundle chegarasiga yaqin (diler 179.8 / 180 KB) — keyingi qo'shimchalar uchun zod'ni boshlang'ich chunk'dan chiqarish kerak bo'ladi (#122).

**Ochiq savollar:** `docs/SAVOLLAR.md` #121–125.

## Dizayn v4 — premium shisha uslub (mijoz ko'rsatmasi)

**Qilindi** (hamma narsa markazdan, `design/tokens.css` + `packages/ui` orqali — 5 ilova birdan yangilandi)
- **Ranglar:** mijoz palitrasi — asosiy #00C853, to'q #006B35, neon #39FF72, och #B8FF75, fon #F4F8FF, matn #14251D / #64748B; aksentlar to'q sariq #FF9D32, ko'k #238BFF, binafsha #A855F7. Tekis rang o'rniga gradientlar.
- **Shisha (3 daraja):** `glass-soft` (ro'yxat qatorlari, blur'siz — tez), `card-glass` (kartalar: blur 24px + saturate 180%), `glass` (suzuvchi menyu, oynalar, Sheet, toast). Oq chegara (`--glass-border`), ichki oq aks + yumshoq soya. `prefers-reduced-transparency` va `backdrop-filter` yo'q brauzerlarda — to'liq oq fon.
- **Fon nuri:** butun ekran ortida yashil, to'q sariq, ko'k, och yashil "yorug'lik dog'lari" (`body::before`, bir marta chiziladi).
- **Tugmalar:** asosiy — yonib turgan 3D yashil gradient, ichki aks, yashil nur; ustiga kelganda ko'tariladi, bosilganda "botadi" (scale 0,97). Ikkinchi darajali — shaffof shisha. Chip, segment, kiritish maydoni (ichi botgan shisha) ham yangilandi.
- **Pastki menyu:** ekran ustida suzib turgan shisha kapsula; faol bo'lim — yashil gradient kapsula + nur. SMY belgisi o'z joyida (e2e tekshiradi).
- **Shrift:** sarlavha va raqamlar — Inter 800 (SF Pro uslubi), Manrope olib tashlandi. Katta moliyaviy raqamlar uchun `figure` utilitasi.
- **Animatsiyali statistika:** `useCountUp`, `AnimatedNumber`, `<Money animate>` — raqam 0,7 s da sanab chiqadi (agent "Bugungi savdo", admin KPI kartalari); `prefers-reduced-motion` da darhol.
- **Qorong'i rejim:** "neon shisha" — qora-yashil fon, shaffof to'q kartalar, neon yashil aksent.
- Tekshiruv: lint, typecheck, test, build, size (diler 179.8, admin 179.7, ombor 176.9, kuryer 179.0, smy 177.4 KB), prettier, e2e — yashil. Shisha blur va soyalar tezlikka ta'sir qilmasligi o'lchandi (effektlar o'chirilganda ham CPU ×4 natijasi bir xil).

**Qoldi**
- Haqiqiy iPhone/Android'da ko'rish (blur va nur GPU'da tekshirilmagan).
- Barg logotipi fayli (#118) — berilsa almashtiriladi.

**Ochiq savollar:** `docs/SAVOLLAR.md` #127.

## Dona / Blok — dona bilan sotish (mijoz talabi)

**Qilindi**
- **Agent ilovasi:** katalog sarlavhasining o'ng burchagida shisha "DONA | BLOK" almashtirgichi (mahsulot oynasida ham). BLOK rejimida kartada blok narxi va +/− blok bilan; DONA rejimida dona narxi (blok ÷ blokdagi dona, avtomatik) va +/− dona bilan. Savat, raqamli klaviatura, rasmiylashtirish, buyurtma va muvaffaqiyat sahifalari "2 blok + 3 dona" ko'rinishida. Tanlov qurilmada eslab qolinadi; eski savat (blokda) avtomatik donaga aylantiriladi.
- **Server:** `order_items.qty_loose`, `picked_loose` ustunlari; ortiqcha dona bloklarga aylantiriladi; summa = blok × narx + dona × dona narxi. Qoldiq (`stock`) va harakatlar endi DONADA (migratsiya 0014). Yig'ish, kamomad, kuryer topshirishi (qisman), nakladnoy PDF, chek, Telegram xabarlari dona bilan.
- **Ombor:** yig'ish ekranida "3 blok + 5 dona", kamomadda blok va dona alohida; qoldiq ekranida "12+5" (blok+dona), kirim/tuzatishni blokda yoki donada kiritish.
- **Kuryer:** topshirishda magazin kamroq olsa — blok va dona alohida kamaytiriladi, summa dona narxi bilan qayta hisoblanadi.
- **Admin:** buyurtma tafsiloti va tahririda dona; mahsulot qoldig'i blok+dona; mahsulot qo'shish/tahrirlash (Admin → Mahsulotlar) o'z joyida, "Minimal qoldiq" blokda.
- "Yashik" so'zi hamma joyda "blok" ga almashtirildi (uz, ўз, ru).
- Tekshiruv: lint, typecheck, test, build, size, prettier, e2e.

**Qoldi**
- Dona narxini qo'lda belgilash (hozir avtomatik) — kerak bo'lsa.
- Ombor navbatidagi buyurtma kartasida faqat butun bloklar soni ko'rinadi (dona — buyurtma ichida).

**Ochiq savollar:** `docs/SAVOLLAR.md` #128.

## B20 — Sinov va ishga tushirish

**Qilindi**
- **To'liq oqim E2E (haqiqiy API + MySQL):** `scripts/e2e-full.sh` + `e2e/tests-full/flow.spec.ts` (CI'da ham). 1) Agent yangi magazin qo'shadi (GPS) → buyurtma (Olma + Anor, 1 380 000 so'm) → ombor admin kutmasdan qabul qilib yig'adi → kuryerga beradi → kuryer qabul, yo'lda, naqd bilan topshiradi + chek → agent "Yetkazildi", magazin qarzi 0 → admin Faoliyat'da hamma harakat. 2) "Admin tasdig'i majburiy" yoqilgan: ombor buyurtmani ko'rmaydi → admin tasdiqlaydi → ombor oladi.
- **Admin tasdig'i sozlamasi UI'da:** Tizim sozlamalari → "Admin tasdig'i majburiy" (faqat ADMIN o'zgartiradi, auditga yoziladi). `GET/PUT /admin/settings/orders`.
- **Xavfsizlik:** `security.integration.test.ts` — HAR BIR endpoint × 8 rol jadvali: jadvalda yo'q yangi endpoint testni qizil qiladi; tokensiz/soxta token → 401; ruxsatsiz rol → 403; hech qayerda 5xx yo'q; VENDOR zavod ma'lumotini ko'rmaydi; kuryer bo'limi faqat kuryerga. Tokensiz so'rov endi body tekshiruvidan oldin 401 oladi (auth hook preValidation'ga ko'chirildi).
- **Telegram, GPS, obuna:** mavjud integratsiya testlari (notify, tracking, license) bilan qoplangan — B16/B15/B07 da yozilgan.
- **Zaxira nusxa:** `node server.js backup | backup:list | restore <fayl> --yes` (sof JS, mysqldump'siz, gzip, rotatsiya `BACKUP_KEEP=14`). Tiklashdan oldin avtomatik xavfsizlik nusxasi. Cron va yo'riqnoma — `docs/ZAXIRA.md`. CI'da backup → restore sinovi.
- **Haqiqiy ma'lumot importi:** Admin → Tizim sozlamalari → "Ma'lumotlarni yuklash": mahsulot va magazin Excel shabloni, "Tekshirish" (xatolar qator raqami bilan), "Yuklash" (hammasi yoki hech narsa). O'zimizning XLSX o'quvchi (`lib/xlsx-read.ts`, kutubxonasiz).
- **MOCK tozalash:** o'sha sahifada; avval zaxira, keyin MOCK buyurtma/to'lov/tarix, MOCK magazin/mahsulot/xodimlar o'chiriladi; `TOZALASH` deb yozib tasdiqlanadi. Test barcha FK bo'yicha "yetim" qator qolmaganini tekshiradi.
- **`docs/QOLLANMA.md`:** har bir rol uchun qisqa qo'llanma.
- Tekshiruv: lint, typecheck, test (API 220, shared 2587 …), build, size (diler 179.85, admin 179.8 KB), prettier, e2e (93) va to'liq oqim e2e (2) — yashil.

**Qoldi**
- Yandex xaritasi CI'da yuklanmaydi (kalit yo'q) — xaritadagi nuqta tanlash qo'lda sinaladi.
- Haqiqiy serverda: cron'ga `backup` qatorini qo'shish (ZAXIRA.md), birinchi importdan oldin tozalash.
- Admin bundle 180 KB chegarasida (#122).

**Ochiq savollar:** `docs/SAVOLLAR.md` #129–130.

## B20+ — mijoz izohlari (Telegram, push, xarita, menyu, holat belgilari)

**Qilindi**
- **Telegram bot sahifasi** endi chap menyuda alohida "Telegram bot" bo'limi (Tizim guruhida). Sabab: serverda `SETTINGS_ENCRYPTION_KEY` qo'yilmagan bo'lsa token saqlanmasdi — endi kalit berilmasa JWT kalitidan avtomatik hosil qilinadi (#131).
- **Push bildirishnoma:** `VAPID_*` kalitlari `.env` da bo'lmasa server birinchi ishga tushganda o'zi yaratib bazada (shifrlangan) saqlaydi. iPhone'da ruxsat oynasi endi bosishning o'zida so'raladi (oldin tarmoq so'rovidan keyin so'ralgani uchun Safari oynani ko'rsatmasdi). Server kaliti almashsa eski obuna avtomatik yangilanadi.
- **Xarita — manzil avtomatik:** Yandex geokoder kaliti yo'q / limit tugagan / xato bo'lsa server OpenStreetMap (Nominatim) orqali manzilni aniqlaydi (#132). Xarita ostida "Pin turgan joy manzilini olish" tugmasi — bosilsa pin turgan joy manzili qayta olinadi.
- **Xarita turi:** Sxema / Gibrid / Sputnik almashtirgich (chap yuqorida, tanlov eslab qolinadi).
- **Yandex yozuvi:** "Yandex Kartalarda ochish" va uzun matn yashirildi; kichik logotip va "Shartlar" havolasi chap pastki burchakda kichraytirilgan (Yandex shartlari bo'yicha logotip qolishi shart).
- **Admin chap menyu** endi ekranga qotirilgan (`fixed`) — sahifa qancha uzun bo'lsa ham yashil fon tugamaydi.
- **iPhone status bar** (soat, batareya) ostida ingichka to'q yashil chiziq — oq sarlavha ustida oq yozuv ko'rinmay qolardi.
- **Kuryer:** "Ishdaman" — yashil, "Dam" — qizil.
- **Admin:** kuryer holati oldida rangli nuqta (Ishdaman — xira yashil, Yetkazishda — sariq, Dam — xira qizil): Kuryerlar, Yetkazish, Kuzatuv sahifalarida.
- Tekshiruv: lint, typecheck, test (API 226), build, size (admin 179.98 / 180 KB), prettier, e2e 93 + to'liq oqim 2 — yashil.

**Qoldi**
- Sputnik/gibrid qatlami va Yandex yozuvining ko'rinishi haqiqiy kalit bilan telefonda tekshirilishi kerak (CI'da xarita kaliti yo'q).
- Admin bundle 180 KB ning 0,02 KB yaqinida — keyingi qo'shimchadan oldin kamaytirish shart (#122).

**Ochiq savollar:** `docs/SAVOLLAR.md` #131–133.

## Hujjatlar: mijozning master dizayn hujjati (2026-12-14)

- Mijoz yuborgan "BARFF Enterprise — Master Design System" to'liq saqlandi: `docs/mijoz-materiallari/2026-12-14-dizayn-v5-master.txt`. Tahlil va moslashtirish qarorlari — `docs/17-DIZAYN-V5.md` (ko'k #1877F2, shisha yo'q, aniq yorug'/qorong'u palitra). SAVOLLAR 134 hal qilindi; 142–145 yangilandi. ROADMAP B22 shu hujjatga bog'landi.

## B25 — Hodim xavfsizligi: maxfiy kod, blok, murojaat, profil

**Qilindi**
- **Maxfiy kod (R17, R19):** Agent / Ombor / Kuryer ilovasida login'dan OLDIN 5 xonali kod oynasi (5 katakcha, iOS "kodni to'ldirish", 16px). Kod to'g'ri — qurilma shu hodimga bog'lanadi, keyin login/parol. Login paytida server qurilma tokeni aynan shu hodimniki ekanini tekshiradi — login/parolni bilgan begona odam o'z telefonidan kira olmaydi (403 `DEVICE_NOT_VERIFIED`). Kod har qurilmada bir marta (SAVOLLAR 140).
- **Admin (Xodimlar):** "Maxfiy kod" — avtomatik yoki o'zi yozadi (11111, 12345 kabi oson kod va boshqa hodimdagi kod rad etiladi); kod faqat bir marta ko'rinadi, bazada HMAC xeshi (#147). Kartada "Kod yo'q" belgisi. "Qurilmalar" — tasdiqlangan telefonlar, "Bekor qilish" (sessiya ham yopiladi).
- **Blok va murojaat (R18):** 3 xato → qurilma bloklanadi (#146), adminga bildirishnoma. Blok oynasida ism/telefon/izoh bilan "Adminga murojaat"; admin "Murojaatlar" (son bilan) → "Blokdan ochish" → hodimda kod oynasi o'zi qaytadi (20 s da tekshiradi). IP bo'yicha 10 xato/soat — 429.
- **Profil rasmi (R15):** `user.avatarUrl` endi `/auth/me` va login javobida — admin yuklagan rasm hodimning o'z ilovasida (menyu, Profil, Sozlamalar) ham chiqadi (`UserAvatar`).
- **Admin profili (R16):** Sozlamalar → qalam: rasm, ism, telefon (band — 409); parol — mavjud "Parolni almashtirish" (joriy parol bilan). Menejer/buxgalter/direktor — o'z rasmi.
- **Server:** `staff_devices` jadvali, `users.access_code_hash/_set_at`, `refresh_tokens.device_id` (migratsiya 0015). `ACCESS_CODE_REQUIRED` (standart: production'da yoqiq). Xavfsizlik jadvaliga yangi endpointlar qo'shildi.
- **Tezlik:** boshlang'ich JS'dan zod'ning JSON Schema generatori chiqarildi (`packages/core/vite/zod-slim.ts`) — har ilovada ~5,6 KB gzip tejaldi (diler 174,7, admin 174,5 KB / 180). Kod oynasi matnlari lazy bo'limda.
- Testlar: API integratsiya (`device.integration.test.ts` — 10 ta: kod, 3 xato, murojaat, ochish, bekor qilish, IP chegara, admin profili, hodim rasmi), frontend (kod oynasi 4 ta, admin kod/murojaat 1 ta), to'liq oqim E2E production rejimida kod bilan.
- Tekshiruv: lint, typecheck, test, build, size, e2e (93) va to'liq oqim e2e (2) — yashil.

**Qoldi / diqqat**
- **Deploy'dan keyin admin har bir Agent/Omborchi/Kuryerga kod berishi shart** (docs/DEPLOY.md §6b) — aks holda chiqib ketgan hodim qayta kira olmaydi.
- Dizayn hali v4 (B22 da yangilanadi).

**Ochiq savollar:** `docs/SAVOLLAR.md` #146–148 (qarorlar bilan).

## B27 — Telegram rol kalitlari va telefon moslik (docs/16 §8, R23–R27)

**Qilindi**
- **Rol kalitlari (R24):** admin "Telegram bot → Hodim kalitlari" da Admin / Agentlar / Omborchilar / Kuryerlar uchun kalit (`XXXX-XXXX-XXXX`) yaratadi, ko'radi, nusxalaydi, yangilaydi. Bazada AES-256-GCM (admin qayta ko'radi) + SHA-256 (qidiruv); audit'da kalit yo'q. Yangilanganda eski kalit darhol ishlamaydi, ulanganlar qoladi, eski kalit bilan boshlangan jarayon bekor.
- **Telefon moslik (R25):** bitta umumiy bot. Hodim `/start` → kalit (matn yoki `/start KALIT`; kichik harf/chiziqchasiz ham) → "Telefon raqamni yuborish" (`request_contact`, faqat o'z raqami). Raqam ilovadagi **shu turdagi faol** hodimniki bo'lsa — ulanadi (`users.telegram_phone`, `telegram_linked_at`), aks holda rad. Noto'g'ri kalit 5 marta → chat 1 soat blok; kalitga o'xshamagan matn hisoblanmaydi.
- **Admin kaliti (R26):** admin botda `/holat`, `/tozalash` (tasdiq tugmasi bilan), `/sozlash`. Ilovada ham "Bot xabarlarini o'chirish": bot yuborgan bildirishnomalar oxirgi 47 soatdan o'chiriladi (Telegram cheklovi).
- **Shaxsiy xabarlar matritsasi (R27):** hodisa × hodim turi (Admin, Agent, Ombor, Kuryer) — faqat hodisa boradigan juftliklar; standart avvalgi xatti-harakat bilan bir xil. Bildirishnoma markazi shu sozlamani qo'llaydi.
- **Ulangan hodimlar:** ro'yxat, "ilova orqali" belgisi, ilovadagi raqam o'zgarsa "qayta ulash kerak" ogohlantirishi, "Uzish".
- Guruhlar ixtiyoriy bo'lib qoldi (#149), ilova orqali ulash saqlandi (#150).
- Migratsiya 0016: `telegram_role_keys`, `telegram_key_sessions`, `telegram_personal_routes`, `users.telegram_phone/_linked_at`, `telegram_outbox.deleted_at`.
- Testlar: API integratsiya `telegram-keys.integration.test.ts` (7 ta: kalit RBAC/shifr, to'liq ulanish, begona kontakt, boshqa rol raqami, 5 xato blok, yangilash, admin /tozalash va purge, ogohlantirish va uzish, matritsa), xavfsizlik jadvali, admin UI testi.

**Qoldi / diqqat**
- Deploy'dan keyin admin kalitlarni yaratib hodimlarga berishi kerak (QOLLANMA).
- Haqiqiy Telegram'da sinov (request_contact tugmasi Telegram Desktop'da ishlamaydi — telefondan).

**Ochiq savollar:** `docs/SAVOLLAR.md` #149–153 (qarorlar bilan).

## B22 — Dizayn v5 (docs/17, mijoz master dizayni)

**Qilindi**
- **Tokenlar:** `design/tokens.css` to'liq v5 — asosiy ko'k #1877F2, yorug' (fon #F5F7FC, karta oq, chegara #E8EDF5) va qorong'u (fon #0B1120, karta #172235, ko'k #4D9BFF) palitra mijoz hujjatidan. Eski o'zgaruvchi nomlari saqlandi (komponentlar buzilmadi), shisha/gradient/porlash tekis qiymatga aylandi. Radius: tugma 11, karta 17; shrift shkalasi, soyalar, sidebar 250 / topbar 72.
- **Komponentlar (`packages/ui`):** Button (tekis ko'k, 42–44 px), IconButton, Card (oq, ingichka chegara, yengil soya), StatCard (yumshoq doira ikonka + ixtiyoriy `Sparkline` trend), IconTile/amal plitkalari (oq karta + rangli doira), maydonlar (r10, #E3E9F2), BottomTabBar (pastga yopishgan, faol — yumshoq ko'k), Sidebar (oq, faol — #E8F1FF), PageHeader (mobil — oq yopishqoq, desktop — fon ustida).
- **Shisha effekti olib tashlandi:** `backdrop-blur`, glass/glow/sheen sinflari barcha ilovalarda tozalandi; sahifa porlashi yo'q.
- **Yuqori panel:** desktopda yorug'/qorong'u almashtirgich (qo'ng'iroqcha yonida).
- **Nomlar:** "Bosh sahifa" → "Boshqaruv paneli" (admin), Diler "Magazinlar" tabi → "Mijozlar" (uz/ru/kirill).
- Kontrast AA (#154), qilinmaganlar (#155).
- Tekshiruv: lint, typecheck, test, build, size (diler 174,6 / admin 174,5 KB), e2e (93) — yashil; 5 ilova 390/768/1440 px, yorug' va qorong'u skrinshot bilan ko'zdan kechirildi.

**Qoldi / diqqat**
- Ishlab chiqarish/xomashyo bo'limlari (#142), chegirma (#143) — mijoz tasdig'iga bog'liq.
- Sparkline boshqaruv paneli ma'lumotiga hali ulanmagan.

**Ochiq savollar:** `docs/SAVOLLAR.md` #154–155.

## B23 — Tezlik: birinchi kirish va qayta ochish (docs/16 R6)

**O'lchov / sabab:** ilova har ochilganda butun ekran `/auth/refresh` javobini kutardi — Passenger uxlab qolgan bo'lsa 2–5 s oq/skeleton ekran (R6 "yopib qayta kirsa yana sekin"). Ma'lumotlar ham har safar noldan olinardi. Menyu chunklari idle prefetch va SW precache allaqachon bor edi (B13/B17).

**Qilindi**
- **Sessiya darhol:** oxirgi profil (token emas) qurilmada saqlanadi; qayta ochilganda ekran serverni kutmaydi, refresh fonda (rad etilsa — login). Refresh ilova yaratilishi bilan, React chizilishidan oldin boshlanadi. Internet yo'q holda ochilsa ham ilova ishlaydi (#156).
- **So'rov keshi IndexedDB'da** (`packages/core/src/offline/queryPersist.ts`, kutubxonasiz): barcha muvaffaqiyatli so'rovlar foydalanuvchi + ilova kaliti bilan saqlanadi, qayta ochilganda darhol ko'rinadi va "eskirgan" belgisi bilan serverdan yangilanadi. 3 kundan eski yoki boshqa versiya — tiklanmaydi; Telegram kalitlari saqlanmaydi; chiqishda o'chadi.
- **Sovuq start:** DEPLOY.md — har daqiqalik cron API'ni uyg'oq ushlaydi, tekshirish buyrug'i.
- Testlar: core (sessiya qayta ochish, kesh saqlash/tiklash/eskirish/maxfiy), E2E tezlik: server 4 s javob bermaganda ekran ~0,9 s da (SW'siz, CPU ×4 emas) — ilgari ≥ 4 s. To'liq oqim E2E (haqiqiy API) yashil.
- Tekshiruv: lint, typecheck, test, build, size (≤ 180 KB), e2e (93 + 3 tezlik + 2 to'liq oqim).

**Qoldi / diqqat**
- Lighthouse o'lchovi haqiqiy serverda (#157). Keshdan ≤ 300 ms — SW precache bilan telefon o'rnatilgan PWA'da tekshiriladi (Playwright SW'ni bloklaydi).

**Ochiq savollar:** `docs/SAVOLLAR.md` #156–157.

## B24 — Xarita sayqali (docs/16 §4, R8, R11–R14)

**Tekshirildi (0a — qayta qilinmadi):** Sxema / Gibrid / Sputnik almashtirgich, Yandex yozuvlarini ixchamlash (logotip + "Shartlar" kichik, qolgani yashirin — R11, R12, #135).

**Qilindi**
- **Xarita doim yorug' (R13):** `YMap` temasi ilova temasiga bog'lanmaydi; xarita bloki `data-theme="light"` — markerlar, tugmalar, chiziqlar ham yorug' tokenlar bilan (ilova qorong'i bo'lsa ham). `tokens.css` da `[data-theme="light"]` bo'lagi, Tailwind `dark:` varianti bunday bo'lak ichida ishlamaydi.
- **Gibrid (R14):** sputnik ustida sariq yo'llar, ko'cha nomlari va uy raqamlari oq matn + to'q kontur bilan (yangi `--map-hybrid-*` tokenlari). Element nomlari `@yandex/ymaps3-types` dan tekshirildi. Denov qamrovi — #158.
- **Ikki barmoq zoom faqat xaritada (R8):** ilova qobig'ida `touch-action: pan-x pan-y` (Android, ikki marta bosish ham), iOS uchun `gesturestart/change/end` xaritadan tashqarida bekor qilinadi; xarita `touch-action: none` — o'z imo-ishorasi (#136).
- Testlar: gibrid stili (ui), zoom bloki (core).
- Tekshiruv: lint, typecheck, test, build, size, e2e — yashil.

**Qoldi / diqqat**
- Haqiqiy telefonda (iPhone + Android) tekshirish: matnni kattalashtirib bo'lmasligi, xaritada ikki barmoq ishlashi, Denov'da gibrid yozuvlari.

**Ochiq savollar:** `docs/SAVOLLAR.md` #136 (qaror), #158.

## B26 — Yandex Navigator va kuryer kartasi (docs/16 R20–R22)

**Qilindi**
- **"Yo'l" — faqat Yandex Navigator (R20):** agent (magazin sahifasi) va kuryer (topshiriq) tugmasi `yandexnavi://build_route_on_map` ni ochadi; 1,5 s da sahifa ko'rinib tursa — brauzer xaritasi EMAS, "Yandex Navigator kerak" oynasi (App Store / Google Play, platformaga qarab). O'rnatilguncha har bosishda shu oyna; boshqa funksiyalar bloklanmaydi (#139). Kuryer sozlamalaridagi navigator tanlovi olib tashlandi. Admin ilovasi — eski xatti-harakat (kompyuterda Yandex Maps veb).
- **Kuryer — faqat telefon (R21):** `AppShell phoneOnly` — menyu doim pastda, kenglik 430 px; planshet/kompyuterda markazda + "telefon uchun" eslatmasi (#159). Sahifa sarlavhasi/tanasi keng ekran uslubini olmaydi.
- **Sariq karta (R22):** chapda aylana rasm (oq halqa), ism va kichik "Kuryer", o'ngda uzunchoq "Ish" (yashil) / "Dam" (qizil) tugmasi — matn + ikonka, bosilganda almashadi; "Ish" ga birinchi o'tishda rozilik saqlandi (#97). Matnlar «Ishdaman» → «Ish» (uz, kirill, ru «Работа»).
- Testlar: NavigateButton (o'rnatish oynasi, brauzerga o'tmaslik), kuryer (karta, Ish/Dam almashtirgich, rozilik).
- Tekshiruv: lint, typecheck, test, build, size, e2e — yashil; 390 / 1280 px, yorug'/qorong'u skrinshot.

**Qoldi / diqqat**
- Haqiqiy iPhone/Android'da: Navigator o'rnatilgan/o'rnatilmagan holat (iOS'da aniqlash taxminiy — 1,5 s).

**Ochiq savollar:** `docs/SAVOLLAR.md` #159.

## B28 — Bildirishnoma UX (docs/16 R9–R10)

**Qilindi**
- **Tepadan tushadi (R9):** ilova ichidagi barcha xabarlar (toast) telefonda tepada (safe-area ostida), kompyuterda yuqori o'ngda. 3 soniyada o'zi yo'qoladi; chapga yoki o'ngga surib yopiladi; pastga surish yopmaydi (#137). Kamaytirilgan harakat — animatsiyasiz.
- **Yangi bildirishnoma (R9, R10):** qo'ng'iroqcha yangi o'qilmagan bildirishnomani sezsa — sarlavha + matn bilan xabar ("Ochish" — buyurtmaga), va ovozli signal. Ilova ochilgandagi eski bildirishnomalar uchun chiqmaydi.
- **Ovoz (R10):** umumiy modul `core/notifications/sound.ts` — birinchi bosishda ochiladi (iOS talabi), kuryer/admin signallari ham shu modulda; bir hodisa ikki marta chalinmaydi (#138).
- Testlar: E2E `toast.spec.ts` (tepada, 3 s, barmoq bilan surish — haqiqiy touch, reduced-motion), core (yangi bildirishnoma xabari, eskisi chiqmaydi), ui (sozlama).
- Tekshiruv: lint, typecheck, test, build, size, e2e — yashil.

**Qoldi / diqqat**
- iPhone'da ovoz faqat ilova ochiq va bir marta bosilgandan keyin; yopiq ilovada — push (iOS 16.4+, bosh ekranga o'rnatilgan).
- Mijoz ovoz fayli (#138).

**docs/16 bosqichlari (B22–B28) shu bilan tugadi.**

## B29 — Namunalar bo'yicha bosh sahifalar

**Qilindi**
- **Namunalar:** `docs/design-refs/04-admin-dashboard-yorug.png` qo'shildi (01, 02 — kuryer namunalari avvaldan bor).
- **StatCard:** to'q rangli ikonka doirasi + och halqa (namunadagidek), avval qiymat, keyin nom; ixtiyoriy `trailing` (strelka) — tor kartada yuqori o'ng burchakda. Container query endi to'g'ri ishlaydi (avval karta keng bo'lsa ham qatorga o'tmasdi).
- **Kuryer bosh sahifasi:** "Assalomu alaykum!" + "Bugungi vazifalaringiz quyida"; sariq kuryer kartasi (R22) saqlandi; 2×2 ko'rsatkich — Yangi topshiriqlar, Bugun yetkazildi (→ Tarix), Qo'limdagi naqd (→ Kassa), Yo'lda; katta "Keyingi topshiriq" tugmasi; "Mening marshrutim" — xarita (men → magazin, uzuq chiziq, masofa), mahsulot rasmi, "Yetkazishni tasdiqlash" (yo'lda bo'lsa) yoki "Ochish"; "Kunlik statistika" — 7 kunlik ustunlar + bugun yig'ilgan naqd va kechagiga nisbatan %; keyin topshiriqlar ro'yxati.
- **API:** `GET /courier/orders` → `week` (7 Toshkent kuni, har kun bor: yetkazilgan soni, yig'ilgan naqd). Integratsiya testi.
- **Admin boshqaruv paneli:** Bugungi savdo va Bugun yetkazildi kartalarida 7 kunlik trend chizig'i va kechagiga nisbatan %; "Tezkor amallar" kartasi (xarita yonida).
- Tarjimalar: uz, ru, uz-Cyrl.
- Testlar: kuryer (bosh sahifa bloklari, qisqa naqd), E2E kuryer va to'liq oqim (ro'yxat bo'yicha tanlash), API.
- Tekshiruv: lint, typecheck, test, build, size (≤ 176,7 KB), e2e 99 ta, fullstack 2 ta — yashil.

**Qoldi / diqqat**
- Namunadagi "daromad" va "qolgan vaqt" — ma'lumot yo'q, o'rniga naqd va yo'ldagilar (#160).

**Ochiq savollar:** `docs/SAVOLLAR.md` #160–161.

## B30 — Sodda mahsulot qo'shish

**Qilindi**
- **Forma:** bitta karta — rasm (katta maydon), nomi, hajmi yoki og'irligi + birlik (ml / litr / gramm / kilo, kasr: "1,5"), bir blokda nechta dona, blok narxi ↔ dona narxi (biri kiritilsa ikkinchisi hisoblanadi), Saqlash. Qolganlari — yopiq "Qo'shimcha sozlamalar".
- **Server:** slug, kategoriya, ta'm, kirill/rus nomi berilmasa o'zi to'ldiradi (#162); slug band bo'lsa "-2"; `packPrice` — standart narx turiga (#163). PATCH endi standart qiymat qo'ymaydi.
- **Baza:** `0017_b30_measure_unit` — `products.measure_unit` (ml | g). Miqdor butun son asosiy birlikda. Buyurtma snapshot'ida ham birlik (eski buyurtmalar — ml).
- Hamma ekranlarda (diler katalogi, savat, buyurtma, ombor, kuryer, chek, nakladnoy) "500 g", "1,5 kg" to'g'ri chiqadi.
- Excel orqali mahsulot yuklash kartasi olib tashlandi (#164).
- Testlar: shared (birlik, slug, ta'm, minimal kirish, PATCH), API (avtomatik maydonlar, narx, "-2"), admin (narx hisoblash, litr → ml).
- Tekshiruv: lint, typecheck, test (API 244), build, size, e2e 99, fullstack 2 — yashil.

**Ochiq savollar:** `docs/SAVOLLAR.md` #162–164.

## B31 — Kuryer ilovasi namuna bo'yicha (1:1)

**Qilindi**
- **Namuna:** `docs/design-refs/05-kuryer-binafsha-namuna.png`.
- **Rang:** kuryer ilovasi `<html data-accent="violet">` — binafsha asosiy rang, fon, "Bugungi maqsad" gradienti, kubok ranglari (tokens.css, faqat kuryer). Yangi radius tokenlari `--r-2xl`, `--r-3xl`.
- **Sarlavha:** BARFF logo + "Kuryer ilovasi"; o'ngda «Ish / Dam» (qo'ng'iroqcha oldida, har sahifada), qo'ng'iroqcha, avatar (Ish — yashil nuqta). Core: `AppDefinition.headerStart/headerEnd/themeButton/settingsExtra`.
- **Asosiy:** 3 ko'rsatkich (bugungi buyurtmalar, yetkazilgan, jarayonda), "Bugungi maqsad" (progress, SVG kubok, Batafsil → Statistika), marshrut xaritasi (men → manzil chizig'i, masofa, Navigator tugmasi), "Yangi buyurtma" kartasi (raqam, summa, manzil, masofa; Rad etish / Qabul qilish).
- **Pastki panel:** Asosiy · Buyurtmalar (ro'yxat) · Statistika (haftalik, Kassa, Tarix) · Sozlamalar (umumiy + ovoz, kunlik maqsad). Sariq kuryer kartasi olib tashlandi (#167).
- **Server:** kuryer «Rad etish» — ASSIGNED → READY (#165); javob ombor ko'rinishida (buyurtma endi kuryerniki emas); bildirishnoma "tayyor".
- Yangi topshiriq signali endi har sahifada ishlaydi.
- Testlar: holat mashinasi, API (rad etish), kuryer (bosh sahifa, qabul/rad, menyu), E2E kuryer va to'liq oqim.
- Tekshiruv: lint, typecheck, test, build, size (≤ 176,8 KB), e2e 99, fullstack 2 — yashil.

**Ochiq savollar:** `docs/SAVOLLAR.md` #165–168.

## B32 — Bildirishnoma ovozi (mijoz fayli)

**Qilindi**
- Mijoz fayli "BARFF Variant 2 — Warm Duo" (WAV, 92 KB) → `packages/core/src/notifications/notify.mp3` (MP3 96 kbit/s, 13 KB). Vite alohida xeshli fayl qilib chiqaradi — JS bundle hajmi o'zgarmaydi; service worker `barff-sounds` keshida saqlaydi (internetsiz ham chalinadi).
- `core/notifications/sound.ts`: `playSound({ volume, fallback })` — fayl `AudioContext` orqali (birinchi bosishda ochiladi va yuklanadi); fayl tayyor bo'lmasa — WebAudio zaxira tonlari. `playNotify` (qo'ng'iroqcha), kuryer `playNewTask`, admin `playNewOrder` — hammasi shu ovoz. 60 s takrorlanmaslik saqlandi.
- Test: `sound.test.ts` (fayl chalinadi / takrorlanmaydi / zaxira tonlar).

**Qoldi / ochiq savollar**
- Ilova yopiq bo'lsa push bildirishnomasi telefon tizimi ovozi bilan keladi — veb maxsus ovozga ruxsat bermaydi (SAVOLLAR 169).

## B33 — Kuryer bezagi, tepadagi pardani olib tashlash

**Qilindi**
- Barcha ilovalar: iPhone soat qatori ostidagi oq "parda" (`StatusBarScrim`, v5 da oq bo'lib qolgan) olib tashlandi (SAVOLLAR 170).
- Kuryer → Asosiy: ko'rsatkich kartalari ixcham (ikonka + son bir qatorda), "Bugungi maqsad" kichraytirildi (kubok kichik, progress va "Batafsil" bir qatorda).
- Kuryer sarlavhasi: xira binafsha fon (`--header-soft`), pastki burchaklar yumaloq; qo'ng'iroqcha oq chip ichida (`--header-chip`). Yorug' va qorong'i tokenlar.
- Pastki menyu: `BottomTabBar` `variant="accent"` (ilova ta'rifi `tabBar: 'accent'`) — yumaloq panel, soya, faol bo'lim gradient kapsulada. Boshqa ilovalar o'zgarmadi.

**Qoldi / ochiq savollar**
- Yorug' rejimda iPhone soati (oq) o'qilishi — SAVOLLAR 170.

## B34 — iOS 26: tepadagi qatlam va pastki menyu

**Qilindi**
- Mijoz skrinshoti (iPhone, iOS 26): soat qatori ostida oq xira qatlam — tizim sahifa fonidan bo'yaydi. `html` foni va `theme-color` endi sarlavha rangida (`--header-bg`: odatda oq, kuryerda och binafsha / qorong'ida to'q binafsha). `PageHeader` foni ham shu token.
- Pastki menyu ekran pastidan ajralgan va ikki barobar baland edi (tizim pastda joy qoldiradi + `safe-area-inset-bottom`). `pwa/runtime.ts` `measureViewportGap` → `--vp-gap-bottom`; `--safe-bottom` = max(0, inset − gap). Menyu ostida oq "etak" (bo'shliq ko'rinmaydi). Kuryer menyusi: `pt-1`, `rounded-t-2xl`, ikonkalar o'lchami o'zgarmadi.
- Test: `runtime.test.ts` (bo'shliq hisoblash).

**Qoldi / ochiq savollar**
- Haqiqiy iPhone'da tekshirish (SAVOLLAR 171).

## B35 — Kategoriya xatosi, SMY belgisi, "Ilova haqida"

**Qilindi**
- Mahsulot qo'shish: serverda kategoriya bo'lmasa (yangi o'rnatilgan baza) "Kategoriya yo'q" xatosi chiqardi. Endi `firstCategoryId` "Umumiy" kategoriyani o'zi yaratadi. Yangi `POST /admin/categories` (ADMIN, MANAGER; faqat nomi, slug avtomatik, takror nom — o'sha). Admin formasi: `CategoryField` — ro'yxat + "Yangi kategoriya" (shu joyda qo'shiladi va tanlanadi); ro'yxat bo'sh bo'lsa "«Umumiy» avtomatik".
- SMY belgisi butunlay olib tashlandi: `SmyMark`, `smy.ts`, `smyVariant` (AppShell, Sidebar, BottomTabBar, AuthLayout, SuspendedScreen, core sahifalari), `.smy-mark` uslubi, tokenlar, portal sahifalari, `e2e/tests/smy-mark.spec.ts`. Pastki menyu ostidagi bo'shliq — `--tabbar-pad-bottom`.
- Barcha ilovalar Sozlamalarida "Ilova haqida": xato/kamchilik haqida yaratuvchiga yozish matni, Telegram tugmasi, versiya (uz/ru/kirill).
- Testlar: API (kategoriya), admin (formadan kategoriya), core (Ilova haqida).

**Qoldi / ochiq savollar**
- Yaratuvchining Telegram manzili — @ITcoDe_Uz qo'shildi (SAVOLLAR 172 hal qilindi).

## B36 — Admin: Telegram sozlamalari (telefonda)

**Qilindi**
- "Qaysi xabar qaysi guruhga" va "Shaxsiy xabarlar: kimga nima" — jadval (min-w 480px) telefonda kesilib, kalitlar yarmi ko'rinmasdi va gorizontal siljirdi. Endi `settings/RouteMatrix.tsx`: tepada guruh / hodim turi tanlanadi, ostida hodisalar ro'yxati va kalit. 360px da to'liq, sahifa 2 barobar qisqa.
- Haqiqiy serverda tekshirildi: kalit bosiladi → Saqlash → sahifa yangilanganda saqlangan.
- Test: `settings/telegram.test.tsx`.


## B37 — Agent: xaritani kattalashtirish va X tugmasi

**Qilindi**
- `packages/ui/src/map/AddressPicker.tsx`: xarita chap-tepasida kattalashtirish tugmasi; bosilganda xarita butun ekran (safe-area hisobga olingan). Tepa-chapda mayda (36px, bosish maydoni 48px) dumaloq ko'k gradientli X — xaritani kichraytiradi. Pastda "Shu yerni tanlash" — manzilni aniqlab, oddiy ko'rinishga qaytadi. Esc ham yopadi, magazin formasi (Sheet) esa ochiq qoladi.
- Xarita yuklanmasa (kalit yo'q / tarmoq) tugmalar ko'rinmaydi.
- i18n: uz / ru / uz-Cyrl. Test: `AddressPicker.test.tsx` (kattalashtirish → X → Esc).

**Qoldi**: haqiqiy Yandex xaritasi bilan skrinshot lokal muhitda olinmadi (kalit yo'q) — serverda tekshiriladi.

## B38 — Ombor: "Tayyor" dan keyin kuryerga yuborish

**Qilindi**
- `apps/ombor/src/queue/PickPage.tsx`: "Tayyor" bosilgach sahifa navbatga qaytmaydi — buyurtma yangilanib READY bo'lishi bilan kuryer tanlash oynasi (`CourierSheet`) o'zi ochiladi (yangi versiya bilan, If-Match to'qnashuvi yo'q). Kuryer tanlansa → navbatga qaytadi. Oyna yopilsa — sahifada "Kuryerga berish" tugmasi turadi.
- Omborchida READY → ASSIGNED ruxsati bo'lmasa oyna ochilmaydi (ruxsat serverdan, `allowedTransitions`).
- Test: `ombor.test.tsx` (Tayyor → kuryer → ASSIGNED, If-Match 4 → navbat).

## B39 — Yetkazish dalili (rasm + imzo) admin va agentda

**Qilindi**
- `packages/shared/src/orders.ts`: `deliveryProofSchema`, `OrderDetail.deliveryProof` (ixtiyoriy — eski oflayn keshlar buzilmaydi).
- `apps/api/src/modules/orders/service.ts`: `deliveryProofOf` — oxirgi DELIVERED hodisasining `proofPhoto` / `signature` / `receivedBy` qiymatlaridan URL'lar.
- `GET /files/proofs/:name`, `GET /files/signatures/:name` — endi AGENT ham (fayl nomi ULID, taxmin qilib bo'lmaydi). Xavfsizlik matritsasi yangilandi.
- `packages/core/src/orders/DeliveryProofCard.tsx`: "Yetkazish dalili" kartasi — yuk rasmi, imzo (oq fonda, qorong'i rejimda ham o'qiladi), "Qabul qildi". Bosilsa — to'liq o'lchamda ochiladi. Admin buyurtma sahifasida va agent buyurtma sahifasida (Bosqichlar ustida).
- Testlar: `courier.integration.test.ts` (admin + agent ko'radi, fayl 200), `core/src/orders/proof.test.tsx`.

## B40 — Agent buyurtmasida qisman to'lov

**Qilindi**
- `packages/shared/src/orders.ts`: `PREPAY_METHODS` (CASH, CARD), `prepaidInputSchema`, `restToPay`; `orderCreateSchema.prepaid`; `OrderDetail.paidAmount`.
- `apps/api/src/modules/orders/service.ts`: yaratishda `prepaid` → jurnal yozuvi (naqd — PAYMENT_CASH, karta — PAYMENT_TRANSFER), buyurtmaga taqsimot (`payment_allocations`), `paid_amount` / `payment_status`, magazin balansi. Olingan summa buyurtmadan ko'p bo'lsa — 400. Qarz limiti va "kutilayotgan nasiya" endi faqat to'lanmagan qismni hisoblaydi.
- Kuryer: o'zgarish shart emas — u `jami − to'langan` ni oladi (mavjud `cashToCollect`). To'liq to'langan bo'lsa kuryer pul olmaydi.
- Diler "Rasmiylashtirish" → To'lov: "Hozir olindi" (Yo'q / Naqd / Karta), summa (To'liq / Yarmi tugmalari), "Qolgani: …" (Kuryerga / Qarzga / O'tkazma). Tahrirda (NEW) oldindan to'lov o'zgarmaydi.
- Admin va agent buyurtma sahifasida "To'langan: X · qolgani: Y".
- Testlar: `orders.integration.test.ts` (yarmi naqd + qarz, karta to'liq, ortiqcha 400), e2e `diler-order.spec.ts` (Naqd → Yarmi → Qarzga). Skrinshot: `docs/screens/b40-qisman-tolov.png`.

**Ochiq savol**: agent olgan naqd pul kassaga qanday topshiriladi (SAVOLLAR #175).

## B41 — Agent ilovasi namuna bo'yicha (docs/design-refs/06, 07)

**Qilindi**
- Mavzu: agent ilovasi ham binafsha (`apps/diler/index.html` → `data-accent="violet"`). Yangi tokenlar: `--plan-card*` (yorug'da shaftoli, qorong'ida binafsha), `--tile-violet|orange|green`.
- `apps/diler/src/home/HomePage.tsx` qayta yozildi: sarlavha (logo, planshetda "Mijoz yoki buyurtma qidirish..." → Mijozlar, qo'ng'iroqcha, avatar + strelka → Profil); "Bugungi reja" slayderi (bugungi savdo + kechaga nisbatan %, "Kecha: …"; haftalik savdo; faol buyurtmalar) va sharbat rasmi; 4 ta plitka — Sotuv hajmi, Yangi mijozlar, Bajarilgan buyurtmalar, O'rtacha buyurtma (planshetda kichik grafiklar); "So'nggi buyurtmalar" + "Barchasi"; planshetda "Savdo dinamikasi" (7 kun, eng yuqori kun belgisi). Grafiklar — kutubxonasiz SVG.
- Uzun reklama oynasi ("BARFF bilan biznesingiz yanada rivojlanadi") — talabga ko'ra qo'yilmadi. "Yaqin atrofdagi magazinlar" bloki bosh sahifadan olindi (Mijozlar → xarita/yaqinlik saralashida bor).
- Pastki panel: Bosh sahifa · Statistika · (+) Yangi buyurtma (o'rtada ko'tarilgan dumaloq tugma, `NavItem.primary`) · Mijozlar · Sozlamalar. Planshetda (768–1279px) ham pastki panel — suzuvchi kapsula (`AppShell.tabletTabs`); kompyuterda odatdagi menyu (Buyurtmalar, Profil ham bor). Sarlavhadagi mavzu tugmasi olindi — Sozlamalarda.
- "Yangi buyurtma" katalogni ochadi; katalog tepasida "Buyurtma qaysi magazin uchun — Magazin tanlang / O'zgartirish" (`catalog/ShopBar.tsx`) — "Magazindan boshlash" oqimi saqlandi.
- API: `/agent/home` → `yesterday`, `days` (7 kun: savdo, buyurtmalar, yangi mijozlar, yetkazilganlar).
- Testlar: `home/format.test.ts`, `App.test.tsx` (yangi menyu), integratsiya (`days`, `yesterday`), e2e diler oqimlari yangilandi. Skrinshotlar: `docs/screens/b41-agent-*.png`.

**Farq (namunadan)**: telefon namunasidagi "Qolgan maqsad 7 500 000 so'm 63%" plitkasi uchun tizimda kunlik reja (maqsad) summasi yo'q — o'rniga planshet namunasidagi "O'rtacha buyurtma" (SAVOLLAR #177). Logo — BARFF'ning haqiqiy logosi (namunadagi barg-logo emas).

## B42 — Agent pastki menyusi: Mahsulotlar

**Qilindi**
- Pastki panel: Bosh sahifa · **Mahsulotlar** (`/products`, katalog) · (+) Yangi buyurtma · Mijozlar · Sozlamalar.
- Statistika — Sozlamalar → "Statistika → Mening statistikam" (`apps/diler/src/settings/AgentSettings.tsx`, `settingsExtra`). Kompyuter menyusida ham bor.
- Testlar: `App.test.tsx` (menyu, Sozlamalar → /stats), e2e perf tab almashish.

## B43 — Agent buyurtma cheki

**Qilindi**
- Cheklar standart yoqiq: `V2_SETTING_DEFAULTS.receipt_enabled_agent|courier = true`, migratsiya `0018_b43_receipts_on.sql` (serverdagi `false` qiymatlarini `true` qiladi). Admin Sozlamalar → Cheklar'da o'chira oladi.
- Agent buyurtma yuborgach "Chek berish" (muvaffaqiyat ekrani va buyurtma sahifasi): mahsulotlar, blok/dona, summa, to'lov, **"Yetkazish kuni: 09.12.2026, chorshanba"** va **"Vaqti: 09:00–12:00"**. Rasm (Telegram/WhatsApp), havola/QR, Bluetooth printer (Android), PDF/chop etish.
- Chekdagi kichik "SMY" belgisi olib tashlandi (17-qoida; B35 dan qolib ketgan edi).

## B44 — Nakladnoy kuryer ilovasida

**Qilindi**
- API: `GET /orders/:id/invoice.pdf` — COURIER (faqat o'ziga biriktirilgan) va AGENT (faqat o'z buyurtmasi) ham; boshqalarniki 404. Xavfsizlik matritsasi yangilandi.
- `packages/core/src/receipt/InvoiceSheet.tsx`: nakladnoy oynasi — A4 ko'rinishi (pdf.js bilan rasmga), **Printerdan chiqarish** (tizim chop etish oynasi, PWA'da ham), **Rasm sifatida** (ulashish yoki yuklab olish), **PDF**.
- Ombor: navbat kartasidagi va yig'ish sahifasidagi "Nakladnoy" shu oynani ochadi; endi ASSIGNED (kuryerga berilgan) holatda ham — qog'oz nakladnoy kuryerga beriladi.
- Kuryer: buyurtma sahifasida "Hujjatlar" bloki → Nakladnoy.
- pdf.js faqat bosilganda yuklanadi (boshlang'ich JS o'zgarmadi); worker `.js` qilib chiqariladi (`?worker&url`) — hostingdagi MIME muammosisiz. `.htaccess` ga `.mjs` turi ham qo'shildi.
- Skrinshot: `docs/screens/b44-kuryer-nakladnoy.png`.

## B45 — Hujjatlar arxivi

**Qilindi**
- `packages/core/src/orders/OrderDocuments.tsx` ("Hujjatlar"): nakladnoy + shu buyurtma bo'yicha berilgan barcha cheklar (buyurtma cheki, yetkazish (sotuv) cheki — vaqti bilan). Hammasi serverda saqlanadi, istalgan vaqt qayta ochiladi: PDF, printer, rasm. Kuryer, agent va admin buyurtma sahifalarida. 4 holat: yuklanmoqda, bo'sh ("Cheklar hali berilmagan"), xato (qayta urinish), ma'lumot.
- Chek berilgach ro'yxat o'zi yangilanadi. Chek rasmini ulashib bo'lmaydigan qurilmada (kompyuter) — rasm yuklab olinadi.
- Tezlik: menyu o'tishlari tezlashtirildi — sahifa avval skeleton bilan, keyin keyingi renderda (`lazyPage`, `useDeferredValue`); "Magazin tanlang" oynasi `startTransition` bilan. Diler CPU×4: o'tish ~200 ms → ~80 ms, picker ~310 ms → ~30 ms.
- Testlar: `kuryer.test.tsx` (Hujjatlar: xato → qayta urinish → chek), integratsiya (kuryer/agent nakladnoy ruxsati), to'liq oqim e2e (kuryer: yetkazish cheki Hujjatlarda, nakladnoy rasmi chiziladi).

## B46 — Ilova ikonkalari (mijoz rasmi)

**Qilindi**
- Mijoz bergan 4 ta ikonka (2026-12-14) — `assets/brand/app-icons-source.jpg`: AGENT → `apps/diler`, ADMIN → `apps/admin`, KURIER → `apps/kuryer`, OMBOR → `apps/ombor`. SMY ikonkasi o'zgarmadi.
- `scripts/app-icons-from-art.py`: rasmdan har plitka kesiladi (yumaloq burchak va soyadan ichkarida — to'liq kvadrat, iOS/Android burchakni o'zi yumaloqlaydi) → `icon-192.png`, `icon-512.png`, `apple-touch-icon-180.png`, `maskable-512.png` (Android: rasm xavfsiz zonada, fon — rasmning xiralashgan nusxasi), `boot.webp`, `favicon.svg`. Keyin `node scripts/gen-splash.mjs` — iOS ishga tushish ekranlari yangi ikonka bilan.
- Ko'rinish: `docs/screens/b46-ilova-ikonkalari.png` (yuqorida oddiy, pastda maskable).

**Eslatma**: manba rasm ~262 px — 512 px ga kattalashtirildi (biroz yumshoqroq). Kattaroq (1024 px) asl fayllar bo'lsa, skript qayta ishga tushiriladi (SAVOLLAR #178).

## B47 — Yetkazish rasmi va imzo ko'rinmasligi (401)

**Xato**: admin/agent "Yetkazish dalili" kartasida rasm va imzo chiqmasdi, bosilsa `UNAUTHORIZED`. Sabab — `<img src>` va havola Bearer tokenni yubormaydi, `/files/proofs|signatures` esa himoyalangan.
**Tuzatildi**: `packages/core/src/files/useAuthImage.ts` + `AuthImage` — fayl sessiya bilan yuklanadi (Blob URL, keshlanadi). Bosilganda rasm ilova ichida katta ko'rinishda ochiladi (iPhone PWA'da ham). Admin Moliya → xarajat cheki rasmi ham shu usulda (xuddi shu xato bor edi). Fayllar ommaviy qilinmadi.
Test: `core/src/orders/proof.test.tsx`.

## B48 — Agent bosh sahifasi: yuqori qism va rasm

- Bosh sahifada standart sarlavha yo'q edi — iPhone'da logo/avatar soat (status bar) ostida qolardi. Endi `pt-[max(var(--safe-top),16px)]`.
- "Bugungi reja" rasmi `public/hero` dan (`no-cache` emas, lekin SW keshlamagan) — har qaytishda tarmoqdan qayta tekshirilib 1–2 s kech chiqardi. Endi Vite importi (`assets/…-[hash].webp`, 1 yil `immutable` kesh), birinchi slayd `fetchPriority=high`, `decoding=sync`.

## B49 — Avtomobil raqami O'zbekiston raqami ko'rinishida

- `packages/shared/src/plate.ts`: hudud kodi (2 raqam) + asosiy qism; jismoniy shaxs "A 123 EA", yuridik "123 ABC". Terilgan matn avtomatik formatlanadi, noto'g'ri belgi tashlanadi. Saqlanishi: `"01 A 123 EA"`.
- `packages/ui` `PlateInput`: oq raqam, qora qalin ramka, chapda hudud kodi | o'rtada raqam | o'ngda O'zbekiston bayrog'i (SVG) va "UZ". Bo'sh joylar kulrang namuna, terilgani qora qalin. 2 raqam terilgach kursor o'zi raqamga o'tadi. `PlateBadge` — ro'yxatlar uchun kichik raqam.
- Admin → Xodimlar: kuryer qo'shish/tahrirlash formasi, xodimlar ro'yxati va "Kuryerlar" sahifasi. Raqam to'liq bo'lmasa — xato; eski erkin yozuv (masalan "Damas …") o'zgartirilmasa saqlanadi va izohda ko'rsatiladi.
- Yangi tokenlar: `--plate-*`, `--flag-uz-*`.
- Rasm: `docs/screens/b49-avto-raqam.png`.
- Tekshiruv: lint, typecheck, test, build yashil; size 178.32/177.41/175/177.25/175.34 KB; e2e 56 passed.

## B50 — "Ilova haqida" matni faqat SMY dan

- Matn serverda (`settings.app_about`): `GET /about` — hamma o'qiydi, `PUT /vendor/about` — faqat VENDOR (SMY ilovasi). Boshqa rollar — 403 (xavfsizlik matritsasi va integratsiya testi). Har o'zgarish auditga yoziladi.
- SMY → Boshqaruv: "Ilova haqida matni" kartasi — sarlavha, matn, Telegram nomi (`@` bilan ham bo'ladi), jonli ko'rinishi. Bo'sh maydon — standart matn.
- Barcha ilovalar Sozlamalar → "Ilova haqida": serverdagi matn; javob kelmaguncha yoki xato bo'lsa — standart matn va yaratuvchi Telegrami (bo'lim bo'sh qolmaydi).
- Tekshiruv: lint, typecheck, test (API ham), build yashil; size ≤ 178.33 KB; e2e 56 passed.

## B51 — Ombor: yuborilganlar tarixi, kuryer holati va dalillar

- API: `GET /warehouse/sent?tab=active|delivered|problem` (AMWO) — kuryerga berilgan buyurtmalar: kuryer (ism, telefon, mashina raqami, rasmi), berilgan / yo'lga chiqqan / yetkazilgan vaqt, rasm yoki imzo bormi.
- Omborchi doirasi (`WAREHOUSE_VISIBLE_STATUSES`) ga ACCEPTED, ON_THE_WAY, DELIVERED, REJECTED qo'shildi — buyurtma tafsiloti, cheklar ro'yxati va nakladnoy ochiladi. O'tishlar order-machine bo'yicha (omborchi uchun bo'sh).
- Omborchiga `GET /orders/:id/tracking` (kuryer qayerda) va `/files/proofs`, `/files/signatures` ochildi. Xavfsizlik matritsasi yangilandi.
- `GET /orders/:id` → `courier.vehicle`, `courier.avatarUrl`.
- Ombor ilovasi: yangi "Yuborilganlar" bo'limi — Kuryerda / Yetkazildi / Muammoli (20 s da yangilanadi). Tafsilotda kuryer kartasi, jonli xarita (yo'lda bo'lsa), yetkazish dalili (rasm/imzo), hujjatlar (nakladnoy, cheklar) va holatlar tarixi.
- `LiveTracking` diler ilovasidan `packages/core` ga ko'chirildi (`LazyLiveTracking`, lazy chunk).
- Rasm: `docs/screens/b51-ombor-yuborilganlar.png`.
- Tekshiruv: lint, typecheck, test (API ham), build yashil; size ≤ 178.35 KB; e2e 56 passed.

## B52 — Ombor kamomad xabari adminga

- Yangi jadval `shortage_reports` (migratsiya 0019): mahsulotlar (nomi bilan snapshot, blok), izoh, holat NEW/SEEN, kim ko'rdi.
- API: `POST /warehouse/shortage-reports` (omborchi, admin, menejer) — mahsulot yoki izoh majburiy, takror mahsulot — 400; `GET /warehouse/shortage-reports` (+ `unseen`); `POST /warehouse/shortage-reports/:id/seen` (admin, menejer).
- Yuborilganda admin va menejerga bildirishnoma (`SHORTAGE_REPORT`, Telegram ulangan bo'lsa u yerga ham).
- Qoldiq ekrani (ombor ilovasi va Admin → Ombor): "Kamomad" tugmasi → varaq: xabarlar ro'yxati; omborchi — mahsulot qidirib, blok sonini va izohni yozib yuboradi; admin — tugmada yangi xabarlar soni, "Ko'rildi deb belgilash".
- Tekshiruv: lint, typecheck, test (API ham), build yashil; size ≤ 178.36 KB; e2e 56 + fullstack 2 passed.

## B53 — Xodimlar surati barcha ilovalarda

- API: `GET /staff/directory` (VENDOR dan tashqari barcha rollar) — faol xodimlar: rasm, ism, rol, telefon, kuryer mashina raqami. VENDOR va bloklanganlar ko'rinmaydi.
- Barcha ilovalarda Sozlamalar → "Xodimlar" → "Hamkasblar": suratlar qatori; bosilganda rol bo'yicha guruhlangan ro'yxat (katta rasm, ism, lavozim, raqam, qo'ng'iroq), ism/telefon bo'yicha qidiruv. SMY ilovasida ko'rsatilmaydi.
- Ombor → kuryer tanlash: kuryer surati va raqami (`warehouseCourier.avatarUrl`). Agent → buyurtma: kuryer surati.
- B54 (chat) qabul qiluvchini shu ro'yxatdan tanlaydi.
- Tekshiruv: lint, typecheck, test (API ham), build yashil; size ≤ 178.39 KB; e2e 56 passed.

## B54 — Ichki chat

- Yangi jadvallar `chat_messages`, `chat_reads` (migratsiya 0020). Suhbat kaliti: `all` (barchaga), `role:<ROL>` (guruh), `dm:<idA>:<idB>` (ikki kishi) — `packages/shared/src/chat.ts`.
- API (VENDOR dan tashqari barcha rollar, obuna ortida): `GET /chat/threads` (oxirgi xabar + o'qilmaganlar), `GET /chat/messages?thread=&before=&after=`, `POST /chat/messages` (201, daqiqasiga 60 ta), `POST /chat/read` (faqat oldinga siljiydi). Ruxsat: barchaga — hamma; guruh — shu rol va unga yozganlar (begona rol suhbatni ochsa — bo'sh, lekin yoza oladi); shaxsiy — faqat ikki kishi (boshqasi 403).
- Sarlavha: chat belgisi (qizil raqam — o'qilmaganlar). Kuryer — «Ish/Dam» va rasm orasida; Ombor — chat → qo'ng'iroqcha → rasm (mavzu tugmasi Sozlamalarga o'tdi); Admin/Agent — qo'ng'iroqcha oldida. SMY — yo'q.
- Yangi xabar — har sahifada ekran tepasidan tushadigan oyna (rasm, ism, matn, ovoz), 6 soniyada yoki X bilan yopiladi, bosilsa suhbat ochiladi; yopilgach raqam belgida qoladi. Belgi 15 s da, ochiq suhbat 5 s da yangilanadi.
- `/chat` sahifasi: suhbatlar ro'yxati; «Yozish» → Barchaga / guruhlar / xodimlar (qidiruv); yozishma — pufakchalar, kun ajratgichi, guruhda yuboruvchi ismi va roli; Enter — yuborish.
- Sozlamalar → Hamkasblar ro'yxatida har xodim yonida «yozish» tugmasi.
- Admin → Xodimlar: telefonda «Xodim qo'shish» — faqat ikonka (sarlavhaga chat sig'ishi uchun).
- Rasm: `docs/screens/b54-chat.png`.
- Tekshiruv: lint, typecheck, test (API ham), build yashil; size ≤ 178.63 KB; e2e 56 + fullstack 2 passed.

## B55 — Kuryer: telefon yonga burilsa ham ilova tik qoladi

- `packages/core/src/pwa/portrait.ts` → `lockPortrait()` (kuryer `main.tsx`): Android o'rnatilgan ilovada `screen.orientation.lock('portrait')`; iPhone Safari lock'ni qo'llamaydi — telefon yotiq bo'lsa (`landscape`, balandlik ≤ 540px, barmoq) `html[data-force-portrait=left|right]`: `body` 90° ga teskari aylantiriladi, safe-area (notch) to'g'ri tomondan olinadi. Pastki menyu, oynalar (Sheet), bildirishnomalar ham aylanadi.
- `MQ_PHONE` (ui): yotiq telefon ham "telefon" (oynalar pastdan chiqadi); "faqat telefon uchun" eslatmasi yashirinadi.
- e2e: 844×390 da `body` ichki o'lchami 390×844, pastki menyu ekranda. Rasm: `docs/screens/b55-kuryer-yotiq.png` (telefon qo'lda ushlangandek).
- Tekshiruv: lint, typecheck, test (API ham), build yashil; size ≤ 178.69 KB; e2e 57 passed.

## B56 — Kuryer xaritasi: men → manzil chizig'i to'liq ko'rinadi

- Avval masshtab masofadan taxminan hisoblanardi (`zoomFor`) — kichik xaritada (≈350×208 px) chiziq va nuqtalar chetdan chiqib ketardi.
- `MapView` ga `fit` prop: berilgan nuqtalar xarita chegarasiga sig'diriladi (`setLocation({bounds})`), chekka joy (`margin`: tepada — masofa yorlig'i va pin, o'ng pastda — navigator tugmasi). Nuqtalar (GPS) o'zgarsa qayta sig'diriladi. Juda yaqin nuqtalarda haddan tashqari kattalashmaydi (`paddedBounds`, kamida ~300 m).
- Haqiqiy Yandex xaritasi (kalit bilan) telefonda tekshirilishi kerak — test muhitida xarita kaliti yo'q.
- Tekshiruv: lint, typecheck, test, build yashil; e2e 57 passed.


## B57 — Qarzlar bo'limi (Admin, Ombor, Agent)

- Qarz = yetkazilgan, to'liq to'lanmagan buyurtma qoldig'i (mavjud moliya modeli: `shops.balance`, `ledger_entries`, `payment_allocations`). To'lov muddati: yetkazilgan kun + `creditTermDays` (standart 14), uzaytirilsa — `orders.debt_due_on`.
- Yangi: `debt_events` jadvali (muddat uzaytirish tarixi), `orders.debt_due_on`, faoliyat turi `DEBT_EXTENDED` (migratsiya `0021_b57_debts`).
- API: `GET /debts`, `GET /debts/:shopId`, `POST /debts/:shopId/pay`, `POST /debts/:shopId/extend` (docs/04). Ko'rish: admin, menejer, buxgalter, direktor, omborchi, agent; o'zgartirish — direktordan tashqari. Agent — `agent_can_see_all_shops` sozlamasiga qarab.
- To'lov: summa qarzdan oshmaydi; avval tanlangan buyurtmaga, bo'lmasa eng eski qarzdan (FIFO); qolgani qarz bo'lib qoladi. Admin/menejer/buxgalter — kassa tanlaydi (kassaga kiradi); omborchi/agent — "xodim qo'lida" (jurnalga yoziladi, admin va menejerga `DEBT_COLLECTED` bildirishnomasi). Agentga `PAYMENT_RECEIVED`.
- Tarix: qarzga berildi (buyurtma), to'lov (kim, rol, usul, kassa yoki qo'lida, qaysi buyurtma), bekor qilish, tuzatish, muddat uzaytirish (eski → yangi sana, izoh).
- UI (`packages/core/src/debts`, lazy): ro'yxat (jami / muddati o'tgan, qidiruv, filtr), magazin sahifasi (qo'ng'iroq, ochiq qarzlar, "Pul qabul qilish" — To'liq/Yarmi, "Qoladi: …"; "Muddatni uzaytirish" — +3/+7/+14 kun yoki sana; tarix).
- Ombor: menyu Navbat · Yuborilganlar · **Qarzlar** · Qoldiq · Sozlamalar. Admin: Boshqaruv · Buyurtmalar · **Qarzlar** · Yetkazish · Ko'proq (yon menyuda — Asosiy guruhida). Agent: bosh sahifada "Qarzlar" kartasi (jami qarz, qarzdorlar soni) → /debts; "Yangi mijozlar" (bugun, 7 kunda) — Mijozlar bo'limi tepasida.
- Rasmlar: `docs/screens/b57-qarzlar-royxat.png`, `b57-qarzlar-magazin.png`. e2e: `e2e/tests/debts.spec.ts` (390 va 1024 px).

## B58 — AI va bot himoyasi (SMY AI GUARD)

- Mijoz matni tahlil qilindi: ko'p talablar allaqachon bajarilgan (B04/B20, docs/07): login va server tomonda rol tekshiruvi (har endpoint × rol test), Zod, so'rovlar cheklovi, helmet (CSP, HSTS), productionda xato tafsiloti yo'q, `.env`/`.map`/`.sql` yopiq, papka ro'yxati yopiq, source map serverga chiqmaydi. Qayta yozilmadi.
- Qo'shildi (`apps/portal/public`):
  - `robots.txt` — `Disallow: /` (ichki ilova, qidiruvda ko'rinmaydi); `ai.txt` va `ai-policy.json` — faqat ilova nomi, vazifasi, dasturchi (SMY TECHNOLOGY); texnik tahlil, kod olish, ma'lumot yig'ish, AI o'qitish taqiqlangan.
  - `/.well-known/ai-policy.json` — `.htaccess` qayta yo'naltiradi (serverdagi `.well-known` papkasiga, AutoSSL'ga tegilmaydi; deploy uni o'zgartirmaydi).
  - `.htaccess`: AI kraulerlar (GPTBot, ChatGPT-User, OAI-SearchBot, ClaudeBot, Claude-User, CCBot, Bytespider, Meta-ExternalAgent, Amazonbot, cohere-ai, PerplexityBot va b.) va SEO yig'uvchilar (AhrefsBot, SemrushBot, MJ12bot …) → 403. Har toifa alohida blok — `#` bilan o'chirsa bo'ladi. Siyosat fayllari va `/api` ochiq (API baribir login so'raydi, Telegram webhook). TelegramBot, facebookexternalhit, WhatsApp (chek havolalari ko'rinishi) to'silmaydi.
  - `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet, noai, noimageai` — barcha sahifalarda; API javoblarida `noindex, nofollow, noarchive`.
  - Maxfiy fayllar: `.bak`, `.zip`, `.tar.gz`, `.sqlite`, `.db`, `.ini`, `.conf`, `.sh`, `~` va h.k. ham yopiq (`.well-known` bundan mustasno).
- Tekshiruv: `apps/portal/src/ai-guard.test.ts` (qoidalar JS bilan); qo'shimcha ravishda lokal **haqiqiy Apache 2.4** da sinaldi: 5 ilova, chek, manifest, sw.js — 200; GPTBot/ClaudeBot/CCBot/Bytespider/AhrefsBot — 403; TelegramBot, facebookexternalhit — 200; robots.txt, ai.txt, ai-policy.json, acme-challenge — 200; `.env`, `.git`, `.zip`, `.sql`, `.bak`, `.map`, `.htaccess` — 403. Apache sinovi `.well-known` ning maxfiy fayl qoidasiga tushib qolishini topdi — tuzatildi.
- Cheklovlar (halol): User-Agent'ni soxtalashtirish mumkin; `robots.txt`/`ai.txt` — iltimos, majburlash emas; brauzerga yuklanadigan JS fayllarni hech bir sayt yashira olmaydi (ular siqilgan, izohsiz). Haqiqiy himoya — login va server tomondagi ruxsatlar. Bot urinishlari cPanel'ning Apache access log'ida ko'rinadi (bazaga alohida jurnal yozilmadi — ortiqcha shaxsiy ma'lumot).

## B59 — Android ilovalari (TWA)

**Birinchi yig'ish (2026-12-15):** imzo kaliti yaratildi (`android/keystore.p12.enc`), `assetlinks.json` to'ldirildi
(SHA-256 `C8:5D:DA:F5:…:E5:83:FC`). `setup-android` ning standart `tools` paketi endi yo'q — paketlar aniq ko'rsatildi.
5 ta APK (2,2–3,6 MB) `android` release'ida va saytda `/apk/barff-<id>.apk`; Release health `0.0.0+897753c` ✓.

**Tuzatish:** birinchi APK'lar telefonda ochilmadi (ikonka bosilsa hech narsa bo'lmasdi). Sabab: `enableSiteSettingsShortcut: false`
— android-browser-helper baribir `ManageDataLauncherActivity` ni yoqmoqchi bo'ladi va yiqiladi. `true` qilindi.
Diagnostika uchun `android-test.yml` (qo'lda): release APK'larini emulyatorda ochib, logcat va skrinshot oladi.
Emulyatorda endi ilova Chrome'ni ochadi, yiqilish yo'q (`0.0.0+3d8eee3`).

- Yondashuv: **TWA** (Bubblewrap, Google) — ilova ichida sayt ochiladi, shuning uchun sayt yangilansa ilova o'zi yangilanadi, APK qayta o'rnatilmaydi. Native qayta yozish yoki WebView emas: push, GPS, kamera, chop etish Chrome orqali ishlaydi.
- `android/apps.json` (5 ilova: `uz.barff.agent|admin|ombor|kuryer|smy`), `android/build.mjs` (Bubblewrap core → Gradle → zipalign → apksigner; ikonkalar repodan), `.github/workflows/android.yml`.
- Imzo kaliti: GitHub serverida yaratiladi (`init_keystore`), repoga faqat AES-256 (PBKDF2 600 000) bilan shifrlangan `android/keystore.p12.enc` va ochiq barmoq izi (`assetlinks.json`) yoziladi. Parol — faqat GitHub secret `ANDROID_KEYSTORE_PASSWORD` (≥ 16 belgi). Ochiq `keystore.p12` `.gitignore` da.
- Sayt: `/.well-known/assetlinks.json` → `/assetlinks.json` (`.htaccess`; AI bot to'sig'idan mustasno), `.apk` MIME va `Content-Disposition: attachment`; Release APK'larni "android" release'idan `web/apk/` ga qo'yadi. O'rnatish sahifasida (Android bo'limi) "Android ilovasini yuklab olish (APK)" — server APK bersa ko'rinadi.
- Tekshiruv: Gradle loyihalari lokal yaratildi (5 ta, Bubblewrap 1.28.1, compileSdk 36, minSdk 24, Kuryer/Agent — portrait + locationDelegation). APK'ni lokal yig'ib bo'lmaydi (Android SDK serveri bu muhitdan yopiq) — yig'ish GitHub Actions'da. Testlar: `apps/portal/src/android.test.ts`, `packages/core/src/pwa/install.test.tsx`.
- **Kutilmoqda (mijoz):** `ANDROID_KEYSTORE_PASSWORD` secret'ini qo'shish va bir marta "Imzo kalitini yaratish" bilan ishga tushirish (docs/ANDROID.md). Shundan keyin APK telefonda tekshiriladi.

## B60 — Kirish, yuklanish ekrani, surilish va xarita tuzatishlari

**Qilindi:**
- **Boshqa ilova paroli:** `POST /auth/login` ga ixtiyoriy `app` (Zod). Rol shu ilovaga tegishli
  bo'lmasa — noto'g'ri parol bilan aynan bir xil 401 (cookie berilmaydi, throttle hisoblanadi).
  `/wrong-app` sahifasi olib tashlandi (eski havola → `/login`); boshqa rol sessiyasi bilan ochilsa
  — kirish oynasi.
- **Yuklanish ekrani (splash):** `packages/core/vite/splash-screen.ts` — har ilovaga o'z rang
  (design/tokens.css `--splash-*`) va animatsiyali SVG: Agent — do'kon, Kuryer — mashina, Ombor —
  qutilar, Admin — grafik, SMY — qalqon. HTML'ga build paytida yoziladi (JS bundle'ga kirmaydi),
  `hideSplash()` (kamida 0,9 s) / `showSplash()` — login'dan keyin ilova ochilguncha (kamida 1,4 s).
  12 s xavfsizlik taymeri. iOS splash rasmlari shu dizaynda qayta yaratildi (JPEG, mavzudan qat'i
  nazar bitta — 36 o'rniga 18+ fayl, hajm ~2 barobar kichik). Manifest va APK fon rangi — splash rangi.
- **Kirish oynasi:** karta va qismlari navbat bilan chiqadi, fonda suzuvchi nurlar va kollaj,
  xato xabari silkinadi (`prefers-reduced-motion` da yo'q).
- **Yonga surilish:** Sozlamalar/Profil/Ombor yuborilgan sahifalari `grid` min-content kengayishi
  tuzatildi (`grid-cols-[minmax(0,1fr)]`); "Ko'proq" paneli ichi faqat tik aylanadi; `body`
  `overflow-x: clip` — umumiy himoya.
- **Xarita sensori:** bosh sahifa mini-xaritalari (kuryer, admin) barmoqni ushlamaydi — ustidan
  surilganda ham sahifa suriladi (`pointer-events: none`, marker bosish kerak bo'lmasa).
- **Kuryer chizig'i:** `MapLine.road` — Yandex marshruti (keshlanadi, ~100 m), bo'lmasa egri yoy.
- Testlar: login `app` (API), splash, egri chiziq, ilova testlari; e2e 59 + fullstack 2 yashil.
  Hajm: 179.32 / 178.09 / 177.3 / 178.26 / 176.24 KB.

**Ochiq:** SAVOLLAR #188 (Yandex marshrut ruxsati), #189 (Android tizim ikonkasi).

## B61 — Admin profili: pochta va parolni pochta orqali tiklash

**Qilindi:**
- **Profil:** ism, telefon, parol (B25 da bor edi) + **elektron pochta** (faqat ADMIN; band — 409;
  bo'sh qoldirsa olib tashlanadi). Profil sahifasida pochta ko'rinadi.
- **Baza:** `users.email` (unique), `password_resets` (token SHA-256 xeshi, 30 daqiqa, bir marta,
  IP). Migratsiya `0022_b61_password_reset`.
- **API:** `POST /auth/password/forgot` (javob doim bir xil; IP/pochta cheklovi; eski havolalar
  bekor), `POST /auth/password/reset` (bir marta — atomik belgilash; barcha sessiyalar yopiladi;
  audit `user.password_reset`). `GET/PUT/DELETE /admin/mail`, `POST /admin/mail/test` (ADMIN).
- **Pochta:** `nodemailer` (sof JS, bog'liqliksiz). SMTP paroli `settings` jadvalida AES-256-GCM
  bilan (Telegram tokeni kabi), qaytarilmaydi. Xat o'zbek/rus tilida (foydalanuvchi tiliga qarab).
- **Ilovalar:** Admin kirish oynasida "Parolni unutdingizmi?" → `/forgot-password` →
  "Pochtangizni tekshiring"; xatdagi havola → `/reset-password` (yangi parol / "Havola eskirgan").
  Admin → Tizim sozlamalari → **Elektron pochta**: Sayt pochtasi (cPanel) / Gmail / Boshqa,
  saqlash, sinov xati, o'chirish. 3 tilda.
- Testlar: API (7 ta: pochta, 409, SMTP shifrlash va RBAC, tiklash oqimi, bir martalik, muddat,
  oshkor qilmaslik), core (6 ta), admin (1 ta); xavfsizlik jadvali yangilandi. e2e 59 + fullstack 2
  yashil. Hajm: 179.76 / 178.55 / 177.71 / 178.68 / 176.7 KB.

- **B60 tezlik tuzatishi (CI Lighthouse qizil edi: kirish sahifalari 0.87–0.89 < 0.9):** B60 da
  HTML'dagi `boot.webp` o'rniga inline SVG splash qo'yilgach, sahifaning eng katta elementi (LCP)
  JS'dan keyin chiziladigan kollaj rasmi bo'lib qoldi. Endi splash rasmi `<img>` (data URI SVG,
  ranglar tokens.css'dan, animatsiyalar ichida) — HTML bilan darhol chiziladi; splash va kirish
  kartasi animatsiyalari shaffof (opacity 0) holatdan boshlanmaydi; kollaj telefonda 4 ustun va
  butun qatlam bilan suzadi. Mahalliy Lighthouse (admin/login): 0.71 → 0.94–0.96.
**Ochiq:** SAVOLLAR #190 (qaysi pochtadan yuboriladi), #191 (faqat admin uchun).

## B62 — Bir qurilmada kirish boshqasini chiqarib yubormasin

**Sabab:** refresh token har yangilanishda almashadi (rotation). Telefon/kompyuter yangi tokenni
olmay qolsa (internet uzildi, iPhone ilovani fonda to'xtatdi, javob yo'lda qoldi), keyingi safar
eski token yuboriladi. Server buni o'g'irlik deb `revokeAllUserTokens` bilan foydalanuvchining
**barcha qurilmalaridagi** sessiyalarni o'chirardi — shuning uchun bir qurilmada ishlansa,
ikkinchisi chiqib ketardi.

**Qilindi:**
- `refresh_tokens.family_id` (bitta kirishdan boshlangan zanjir) va `parent_id` (migratsiya
  `0023_b62_refresh_family`).
- Eski token kelganda: undan keyin berilgan token hali ishlatilmagan bo'lsa — bu yetib bormagan
  javob: o'sha token bekor qilinib, zanjir davom etadi (foydalanuvchi chiqmaydi).
- Haqiqiy o'g'irlik gumoni (keyingi token ham ishlatilgan) — faqat shu zanjir (shu qurilma)
  yopiladi, boshqa qurilmalar ishlayveradi. Eski (zanjirsiz) yozuvlarda — faqat o'sha token.
- Parol almashtirish/tiklash, bloklash — avvalgidek barcha sessiyalarni yopadi (xavfsizlik).
- Testlar: yetib bormagan javob, o'g'irlik faqat bitta qurilmani yopishi, ko'p qurilmadan kirish.

## B63 — Hujjatlarni kompyuterda saqlash (avtomatik + ixtiyoriy papka)

**Qilindi:**
- Server: `GET /documents/manifest?since&after&limit` — rol doirasidagi buyurtmalar
  (`scopedOrders`): nakladnoy yo'li (omborchiga faqat ko'ra oladigan holatlarda), yuk rasmi,
  yetkazish rasmi, imzo, cheklar. "O'zgargan vaqt" = buyurtma yoki oxirgi chek vaqti; kursor
  (`since` + `after`) bilan sahifalanadi, kursorsiz — oxirgi 90 kun. Obuna middleware orqasida.
- Ilova (`packages/core/src/archive`): fonda sinxron — kirgandan keyin, har 10 daqiqada,
  internet qaytganda. Fayllar Cache Storage'ga (`barff-docs-v1`), buyurtma/cheklar IndexedDB'ga.
  Fayl bir marta yuklanadi; buyurtma o'zgarsa — nakladnoy qayta. Boshqa xodim kirsa — avvalgi
  arxiv tozalanadi. `navigator.storage.persist()` so'raladi.
- Ixtiyoriy papka (File System Access API, kompyuterdagi Chrome/Edge): foydalanuvchi papka
  tanlaydi → `BARFF hujjatlar/2026-12/2026-12-15 <raqam> <magazin>/nakladnoy.pdf, yuk-rasmi,
  yetkazish-rasmi, imzo.png, chek-*.png`. Brauzer qayta ochilganda ruxsat so'rasa — "Ruxsat
  berish" tugmasi.
- Oflayn: `session.download` tarmoq xatosida arxivdan (avval brauzer xotirasi, keyin papka) —
  nakladnoy, rasmlar, imzo; buyurtma cheklari ham arxivdan.
- Sozlamalar → "Hujjatlarni qurilmada saqlash": avtomatik saqlash tugmasi, holat (buyurtma va
  fayl soni, oxirgi yangilash), "Hozir yangilash", papka tanlash/ruxsat/uzish, arxivni tozalash.
  Standart: kompyuterda yoqilgan, telefonda o'chiq. Hammasi lazy (asosiy bundle o'smaydi).
- Testlar: API manifest (rol doirasi, kursor, nakladnoy/rasm/imzo/chek), xavfsizlik xaritasi,
  core arxiv (yuklash, qayta yuklamaslik, nakladnoy yangilanishi, oflayn o'qish, tozalash, papka nomlari).

- **Kuryer Kassa tuzatishi (2026-12-15, foydalanuvchi skrinshoti):** tepadagi ikki kartadagi
  summalar ("Jami olingan", "Adminga topshirilmagan") telefonda kartadan chiqib, kesilib qolardi.
  Endi raqam alohida, "so'm" kichik yozuv bilan; joy yetmasa keyingi qatorga o'tadi; 360px da
  shrift biroz kichikroq. E2E: 360/390px da 11 144 000 so'm kartaga sig'adi.

**Ochiq:** SAVOLLAR #192 (telefonda standart o'chiq), #193 (Safari/Firefox — papka yo'q).

## B64 — SMY: admin «Obuna» tugmasi; Kassa: xodimlar qo'lidagi naqd va kamomad qarzi

**Qilindi:**
- **«Obuna» tugmasi SMY boshqaruvida:** `PUT /vendor/subscription/nav {hidden}` (faqat VENDOR,
  audit `subscription.nav_hide`/`nav_show`). Qiymat `settings` jadvalida
  (`subscription_nav_hidden`); `GET /license/status` va `GET /vendor/subscription` da
  `subscriptionNavHidden`. Admin ilovasida tugma (`hideWhen`) va `/subscription` sahifasi
  (bosh sahifaga qaytaradi) yashiriladi. Obuna hisobi, muddat, ogohlantirish banneri va
  to'xtatish ekrani o'zgarmaydi. SMY → Boshqaruv: "Admin ilovasida ko'rsatish" tugmasi.
- **Xodimlar qo'lidagi naqd (admin Moliya → Kassa):** sarlavha "Xodimlar qo'lidagi naqd",
  pastda Kuryer · jami / Agent · jami tugmalari. Kuryer — avvalgidek reyslar bo'yicha. Agent —
  `GET /admin/staff-cash`: kuryer bo'lmagan xodimlar (agent, omborchi) buyurtma yoki qarzdan
  olgan, kassaga hali qabul qilinmagan naqd (`ledger_entries.handover_id` bo'sh).
  `POST /admin/staff-cash/:userId/handover {counted?, accountId?, note?}` — naqd kassaga kiradi,
  yozuvlar `staff_handovers` ga bog'lanadi.
- **Kamomad → qarz:** reys yoki agent naqdi qabul qilinganda berilgan summa kam bo'lsa, izoh
  majburiy; farq `staff_debts` ga xodim hisobiga qarz bo'lib yoziladi (izoh: "kutilgan X,
  berildi Y · izoh"). Kassa oynasida "Xodimlar qarzi" ro'yxati va "Qarzni qabul qilish"
  (`GET /admin/staff-debts`, `POST /admin/staff-debts/:userId/pay` — eskisidan boshlab yopiladi,
  pul kassaga "tuzatish" bo'lib kiradi). Faoliyat jurnaliga yoziladi.
- Migratsiya `0024_b64_staff_cash` (2 jadval + 1 ustun). Testlar: API (agent naqdi, kamomad
  qarzi, qarzni to'lash, kuryer reysida kamomad qarzi, SMY tugmasi), xavfsizlik xaritasi, admin
  (yashirilgan obuna sahifasi), SMY (tugma `PUT` yuboradi).

**Ochiq:** SAVOLLAR #194 (agent tugmasida omborchi ham), #195 (ortiqcha berilsa).

## B65 — To'liq tozalash: faqat xodimlar va mahsulotlar qoladi

**Qilindi:**
- `GET /admin/data-reset` (sonlar) va `POST /admin/data-reset {confirm: "NOLDAN"}` — faqat ADMIN.
  Avval baza zaxirasi; keyin bitta tranzaksiyada: buyurtmalar, yetkazish/reyslar, to'lovlar,
  kassa harakatlari, xarajatlar, qarz uzaytirishlar, xodim qarzlari/topshirishlar, cheklar,
  bildirishnomalar, faoliyat jurnali, GPS, kamomad xabarlari, ichki chat va **barcha
  magazinlar** (manzillari bilan) o'chadi; kassa balanslari va **ombor qoldig'i 0**.
  Qoladi: xodimlar (parollari bilan), mahsulotlar, kategoriyalar, narx ro'yxatlari, sozlamalar,
  Telegram, obuna, audit jurnali (tozalash yozuvi bilan).
- Admin → Tizim sozlamalari → Ma'lumotlar: "Hammasini noldan boshlash" kartasi (sonlar,
  nima qolishi, NOLDAN deb yozib tasdiqlash).
- Topilgan xato tuzatildi: "Sinov ma'lumotlarini tozalash" qarz muddati uzaytirilgan
  (`debt_events`, B57) buyurtma bo'lsa to'xtab qolardi — endi u ham tozalanadi.
- Testlar: API (rol, tasdiq so'zi, sonlar 0, xodim/mahsulot qoladi, qoldiq 0, FK yetim yo'q),
  xavfsizlik xaritasi, admin UI.

**Ochiq:** yo'q. Tozalashni admin o'zi bosadi (serverdagi haqiqiy ma'lumot).

## B66 — To'liq xavfsizlik tekshiruvi

**Tekshirildi (kod + jonli sayt):** kirish (JWT HS256 qat'iy, 15 daq; refresh httpOnly/Secure/
SameSite=Strict, rotatsiya; bcrypt; foydalanuvchi bloklansa/rol o'zgarsa token darhol yaroqsiz),
parolni tiklash (256-bit token, xesh, muddat, bir martalik, pochta borligi oshkor emas), RBAC
(xavfsizlik testi HAR BIR endpoint × rolni tekshiradi), ma'lumot doirasi (agent/kuryer/ombor —
`scopedOrders`, `visibleWhere`), xodim boshqaruvi (admin ADMIN/VENDOR yarata yoki o'zgartira
olmaydi), SQL (faqat parametrlangan Drizzle), fayllar (faqat rasm, imzo baytlari bo'yicha, SVG
yo'q, ULID nom — 80-bit, yo'l chetlash yo'q), XSS (`dangerouslySetInnerHTML` yo'q; chek va
Telegram matnlari ekranlanadi), Excel eksport (formula ishlamaydi), webhook/cron kalitlari
(vaqtga chidamli taqqoslash), maxfiy kalitlar (repoda yo'q; productionda kalitsiz ishga
tushmaydi), kutubxonalar (`pnpm audit --prod` — zaiflik yo'q), jonli saytda `.env`, `.git`,
`.htaccess` — 403, API hujjatlari yopiq (production rejimi tasdiqlandi).

**Topildi va tuzatildi:**
- **Jiddiy — login cheklovini aylanib o'tish.** Jonli saytda tasdiqlandi: 5 xato paroldan keyin
  429, lekin `X-Forwarded-For` sarlavhasini o'zgartirib yana urinish mumkin edi (cheksiz parol
  tanlash). Sabab: `trustProxy: true` — sarlavhaning mijoz yozgan BOSHIDAGI qiymatiga ishonilardi.
  Endi: faqat eng yaqin proksi (oxirgi qiymat), to'g'ridan-to'g'ri ulanishda sarlavhalarga
  ishonilmaydi (`clientIp`). Qo'shimcha: **hisob bo'yicha** cheklov (IP'dan qat'i nazar): 15 daqiqada
  10 xato → shu hisobga 15 daqiqa kirish yopiq (ko'p IP'dan hujumga qarshi). Rate limit va
  maxfiy kod cheklovi ham shu IP'dan foydalanadi.
- **Jiddiy — urinishlar hisobi xotirada edi.** Jonli saytda: 15+ xato paroldan keyin ham blok yo'q.
  Sabab: hosting (Passenger) API jarayonini tez-tez qayta ishga tushiradi (`uptime` 2–20 s) va bir
  nechta jarayon ochadi — xotiradagi hisoblagich yo'qoladi. Endi hisoblagichlar bazada
  (`auth_throttle`, kalit — SHA-256 xesh): login (IP+hisob, hisob), maxfiy kod (IP), parolni
  tiklash, parolni almashtirish. Migratsiya `0025_b66_auth_throttle`. Test: server qayta ishga
  tushgandan keyin ham blok saqlanadi.
- Statik sahifalarda (ilovalar) HSTS va CSP yo'q edi: `.htaccess` ga HSTS (1 yil), CSP
  (`object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`), COOP.
- Testlar: `clientIp` (soxta sarlavha), login (soxta XFF bilan aylanib bo'lmaydi; 10 IP dan 10 xato →
  hisob yopiladi), portal `.htaccess` sarlavhalari.

**Ochiq:** SAVOLLAR #196 (ilovalar uchun to'liq `script-src` CSP — Yandex xaritasi bilan jonli
sinovdan keyin), #197 (dev-vositalardagi 8 ta o'rtacha zaiflik — faqat build, serverga tushmaydi).

## B67 — Rasmiylashtirish: magazin ro'yxati, yaqin magazinlar, egasining rasmi, admin o'chirish

**Sabab tekshirildi:** rasmiylashtirishda magazin "o'zi tanlanib" chiqishi — bitta magazin
borligidan emas: katalog tepasidagi magazin paneli (ShopBar) tanlangan magazinni savatda eslab
qoladi va rasmiylashtirish shu magazinni ko'rsatadi. Bu to'g'ri xulq — o'zgartirilmadi.

**Qilindi:**
- Diler → Rasmiylashtirish → "Magazin" bloki: xarita va mayda "Boshqa magazin" olib tashlandi.
  Magazin tanlanmagan bo'lsa — shu yerning o'zida chiroyli ro'yxat: qidiruv, "Yangi magazin",
  **"Yaqin atrofdagi magazinlar"** (GPS bo'yicha 5 km ichidagi eng yaqin 3 tasi, masofa bilan,
  ko'k chegara), keyin "Barcha magazinlar". Har qatorda: egasining dumaloq surati (yo'q bo'lsa —
  magazin rasmi yoki ismining bosh harflari), magazin nomi, egasining ismi, manzil, masofa, qarz.
  Tanlangan bo'lsa — katta karta (surat, nom, egasi, manzil, qo'ng'iroq, qarz/limit) va katta
  "Boshqa magazin tanlash" tugmasi (shu ro'yxat oynada, tanlangani belgilangan).
- Katalogdagi "Magazin tanlang" oynasi ham shu yangi ro'yxatdan foydalanadi.
- Magazinga **egasining rasmi**: `shops.owner_photo_key` (migratsiya `0026_b67_owner_photo`),
  `ownerPhotoKey`/`ownerPhotoUrl`; diler magazin formasida "Egasining rasmi" maydoni (qo'shish va
  tahrirlash; boshqa dilerning magazinida — admin so'rovi orqali, "Egasining rasmi" yorlig'i).
- Admin → Magazin profili: magazin va egasining rasmlari; **"Magazinni o'chirish"** (ADMIN,
  MANAGER; tasdiqlash oynasi). `DELETE /admin/shops/:id` — yumshoq o'chirish; faol buyurtmasi
  yoki qarzi/oldindan to'lovi bor magazin o'chirilmaydi (409, sababi bilan). Eski buyurtmalar
  va hisobotlar saqlanadi; agent ilovalarida magazin sinxronlashda yo'qoladi. Audit:
  `shop.admin_delete`.
- Testlar: API (o'chirish: 409 faol buyurtma, 409 qarz, 403 direktor/agent, 204, ro'yxatda
  yo'q, audit; egasining rasmi — saqlash va noto'g'ri kalit 400), xavfsizlik xaritasi, diler
  (rasmiylashtirish: yaqin magazinlar bo'limi, egasining surati/ismi, tanlash → "Boshqa magazin
  tanlash"), admin (o'chirish oqimi; direktorda tugma yo'q).

**Ochiq:** SAVOLLAR #200 (yaqinlik radiusi 5 km va 3 ta tavsiya).

## B68 — Rasmiylashtirish eski ko'rinishda, xarita oynasi, to'lov plitkalari, surish tugmasi

**Qilindi:**
- Rasmiylashtirish → "Magazin" bloki B67 dan oldingi ko'rinishiga qaytdi (nom, egasi, manzil,
  qo'ng'iroq, mini-xarita, qarz/limit). Mini-xaritada endi **belgi** bor (markazda — magazin joyi,
  `MapView.centerPin`). "Boshqa magazin" — kichik matn o'rniga to'liq kenglikdagi ko'k chegarali
  tugma (ikonka bilan). Chap tomonda egasining surati. Magazin tanlanmagan bo'lsa — avvalgidek
  "Magazinni tanlang" tugmasi; oynada B67 ro'yxati (yaqin magazinlar tavsiyasi) qoladi.
- Egasining surati (barcha joyda): ilova foni bilan qo'shilib ketmasligi uchun atrofida ingichka
  halqa (`ring-primary-ring` + oraliq).
- Mijozlar → Xarita: har bir belgi ustida **egasining ismi** (`MapMarkerData.caption`). Belgi
  bosilganda oyna xarita **o'rtasida** chiqadi va bosilgan belgidan kattalashib "o'sib" chiqadi
  (Web Animations, `prefers-reduced-motion` da animatsiyasiz). Oynada: surat, nom, egasi, manzil,
  qarz, qo'ng'iroq, "Ochish".
- To'lov ("Hozir olindi", "To'lov"/"Qolgani"): `SegmentedControl` (gorizontal surilardi, ichida
  tepaga-pastga ham qimirlardi) o'rniga plitkalar — hammasi bir qatorda, surilmaydi; ikonka +
  yozuv, tanlangani ko'k fonda oq yozuv va belgi, bosilganda "bosilish" animatsiyasi. Radio
  semantikasi va strelkalar bilan boshqarish saqlandi. `SegmentedControl` ning o'zida ham
  vertikal qimirlash yopildi (`overflow-y-hidden`).
- Surib tasdiqlash (`SwipeToConfirm`, "Omborga yuborish" va kuryer tugmalari): tugmacha ichidagi
  strelka "chaqirib" turadi; surilgan sari orqasidan yashil iz kengayib, trek rangi o'zgaradi;
  tugmacha biroz kattalashadi.
- Testlar: diler (magazin tanlash oynasi, "Boshqa magazin tanlash", to'lov plitkalari radio).

**Ochiq:** yo'q.

## B70 — Qarz limiti: agent mijoz sahifasida, yangi magazinda standart 2 mln

**Qilindi:**
- Yangi magazinning qarz limiti standart **2 000 000 so'm** (`DEFAULT_CREDIT_LIMIT`,
  `packages/shared`). Migratsiya `0027_b70_default_credit_limit`: limiti 0 bo'lgan (va admin qarzini
  bloklamagan) mavjud magazinlarga ham 2 000 000 qo'yildi.
- Diler → Mijozlar → magazin → "Qarz va hisob-kitob": **"Limitni o'zgartirish"** tugmasi
  (oyna, summa maydoni). O'z magazini — darhol saqlanadi (audit `shop.credit_limit`); boshqa
  agentning magazini — admin tasdig'iga so'rov ("Qarz limiti" yorlig'i bilan).
- Diler → yangi magazin / tahrirlash formasi: **"Qarz limiti"** maydoni (standart 2 000 000).
- Admin → Magazin profili → Boshqaruv: "Qarz limiti" maydoni (`PATCH /admin/shops/:id`).
- Testlar: API (standart limit, berilgan limit, o'z magazini — darhol + audit, boshqa agent —
  so'rov, manfiy — 400), diler (yangi magazin 2 000 000 yuboradi, "Limitni o'zgartirish" oqimi).

**Ochiq:** SAVOLLAR #201.

## B71 — Daftardagi eski savdolarni kiritish

**Qilindi:**
- Diler → Sozlamalar → "Daftar" → **"Daftardan kiritish"** (yoqish/o'chirish, shu qurilmada).
  Yoqilganda: savatda minimal summa talab qilinmaydi; rasmiylashtirishda tepada sariq ogohlantirish
  ("O'chirish" tugmasi bilan), "Yetkazish" o'rniga **"Sotilgan sana"** (kun/oy/yil, bugundan keyin
  emas), to'lov — "Naqd to'langan", "Qarzga", "O'tkazma"; "Qarzga" da "O'sha kuni olingan"
  summa (qisman) va usuli (naqd/karta). Tugma — **"Bazaga saqlash"**.
- `POST /orders/ledger` (faqat AGENT): buyurtma oddiydek yoziladi (tarkib, joriy prays narxi,
  qarz jurnali, to'lov taqsimoti), lekin darhol `DELIVERED`, `orders.source = 'LEDGER'`
  (migratsiya `0028_b71_ledger_source`). Raqam (BRF-YYMMDD-…) va barcha vaqtlar — qog'ozdagi sana.
  Holat yo'li `order-machine.ts` → `ledgerImportSteps()` (NEW → DELIVERED), `order_events` ga
  yoziladi. Qoldiq, ombor navbati, kuryer, kassa, xodim qo'lidagi naqd, qarz limiti — ta'sir
  qilmaydi. Audit `order.ledger_import`.
- "Daftardan" belgisi: admin buyurtma kartasi va sahifasi, ombor → Yuborilganlar → Yetkazilgan,
  agent buyurtma sahifasi. Kuryer ilovasida chiqmaydi.
- Diler sozlamalar qo'shimchasi endi kechiktirib yuklanadi (bosh JS 179.94 → 179.56 KB).
- Testlar: API (qarz + qisman, naqd, rad: kelajak sana / naqdda prepaid / admin va omborchi 403,
  qoldiq va xodim naqdi o'zgarmaydi, takror yuborish), xavfsizlik xaritasi, diler (daftar rejimi
  oqimi → `/orders/ledger`).

**Ochiq:** SAVOLLAR #202–#204.

## B72 — Yangilanish oynasi

**Qilindi:**
- Barcha ilovalarda yangi versiya chiqqanda kichik toast o'rniga **ekran o'rtasida oyna**
  (`packages/core/src/pwa/UpdateDialog.tsx`, alohida chunk — bosh JS o'zgarmadi): rangli
  (sharbat palitrasi + ilova rangi) plitkada katta va kichik shesterna, sarlavha, matn,
  "Yangilash" va "Keyinroq".
- "Yangilash": ikkala shesterna qarama-qarshi aylanadi, rangli chiziq **3 soniyada** to'ladi →
  yashil **OK** belgisi "sakrab" chiqadi ("Tayyor!") → oyna xiralashib, ~80 ta rangli zarrachaga
  bo'linib sochiladi → yangi versiya yuklanadi (`updateSW(true)`).
- "Keyinroq" (yoki Esc): oyna yopiladi, pastda doimiy eslatma qoladi — undan oyna qayta ochiladi.
  Avtomatik qayta yuklash yo'q (docs/08 §5).
- `prefers-reduced-motion`: aylanish va zarrachalarsiz, oddiy so'nish. `alertdialog`, fokus
  "Yangilash" da.
- Testlar: core (3 s chiziq → OK → yangilash; "Keyinroq" yangilamaydi).

**Ochiq:** yo'q.

## B73 — Daftar rejimi: tahrirlash holati va akkaunt sozlamasi

**Sabab (videodan):** savat eski buyurtmani **tahrirlash** holatida qolgan ("BRF-261217-0001
tahrirlanmoqda") — daftar rejimi faqat yangi savdoda ishlaydi, shuning uchun oddiy tahrir oynasi
chiqqan. Qo'shimcha: B71 da sozlama faqat shu telefonda saqlanardi.

**Qilindi:**
- Daftar rejimi yoqiq va savat tahrirlashda bo'lsa — rasmiylashtirish va savatda ogohlantirish +
  **"Yangi daftar savdosi qilish"** (tahrir uziladi, mahsulotlar va magazin qoladi, yangi kalit).
- Sozlama endi **akkauntga** bog'liq: `users.prefs` (JSON, migratsiya `0029_b73_user_prefs`),
  `PATCH /auth/me {prefs}` (qisman birlashtiriladi), `user.prefs` barcha login javoblarida. Bir login
  bilan qaysi telefondan kirsa ham bir xil. B71 dagi qurilma belgisi server qiymati bo'lmasa
  hisobga olinadi.
- Testlar: API (prefs saqlanadi, yangi loginda qaytadi, til o'zgarganda yo'qolmaydi), diler
  (tahrirlash → "Yangi daftar savdosi qilish" → sana chiqadi; Sozlamalar → PATCH /auth/me).

**Ochiq:** yo'q.


## B74 — Sozlamalarda "Ilovani yangilash" + APK bo'limi bezagi

**Qilindi:**
- `packages/core/src/pwa/update.ts`: kutilayotgan yangilanish (`apply`) va SW registratsiyasi eslab
  qolinadi; `checkForUpdateNow()` — serverdan so'raydi (`reg.update()`), yangi SW o'rnatilayotgan
  bo'lsa tayyor bo'lishini kutadi (≤20 s): `ready | latest | offline`. `main.tsx` lar o'zgarmadi.
- Barcha ilovalar Sozlamalarida (core `SettingsPage`) **"Ilovani yangilash"** qatori: yangilanish
  kutib turgan bo'lsa qizil nuqta va B72 oynasi qayta ochiladi; bo'lmasa tekshiradi — yangi versiya
  topilsa oyna, topilmasa **"Ilova oxirgi versiyada"** oynasi (sakrab chiquvchi belgi, to'lqin
  halqalar, uchqunlar, versiya raqami; 3 s da o'zi yopiladi). Internet bo'lmasa — xabar.
- `/install` Android bo'limi: ilovaga xos rangli karta (diler — ko'k, kuryer — apelsin/qizil, ombor —
  yashil, admin — olcha/ko'k, smy — qizil/pushti), ilova ikonkasi + Android belgisi, 3 ta afzallik
  belgisi, katta oq "APK yuklab olish" tugmasi; Chrome orqali o'rnatish pastda qoldi.
- Yangi maxsus ikonka: `design/icons/android.svg` → `Icon.Android`.
- 3 tilda matnlar; testlar: `update-check.test.tsx`, `install.test.tsx` yangilandi.

**Qo'shimcha:** mijoz BARFF zavodining nakladnoy shablonini yubordi —
`docs/mijoz-materiallari/2026-12-17-barff-nakladnoy-namuna.{xlsx,md}` (B77 uchun).

**Ochiq:** yo'q.

## B75 — Bonus: N blokka M blok

**Qilindi:**
- `packages/shared/src/bonus.ts`: `bonusRuleSchema {enabled, everyPacks, bonusPacks}`, `bonusPacksFor`,
  `computeBonus`, `parseBonusRule` (standart: o'chiq, 10 → 1). `agentConfig.bonus`, `applyBonus`
  (yaratish/tahrir), `user.prefs.bonusMode`, `isBonus` (buyurtma, ombor, kuryer qatorlari).
- API: `order_items.is_bonus` (migratsiya `0030_b75_order_bonus`). Bonus qatorlarini faqat server
  qo'shadi: narxi 0, summa o'zgarmaydi, qoldiq band qilinadi. Agent tahririda qayta hisoblanadi,
  admin tahririda avvalgidek saqlanadi. Yig'ish/qisman topshirish bonusga tegmaydi. Chek va
  nakladnoyda "(bonus)". `GET/PUT /admin/settings/bonus` (o'qish: admin/menejer/direktor,
  saqlash: faqat ADMIN, auditga). Xavfsizlik xaritasiga qo'shildi.
- Admin → Tizim sozlamalari → **Bonus** kartasi: ruxsat kaliti, "har necha blokka", "necha blok",
  jonli misol.
- Agent → Sozlamalar → **Bonus** (faqat admin ruxsat bergan bo'lsa, akkauntga saqlanadi).
- Rasmiylashtirish: yashil **Bonus** kartasi — mahsulotlar bo'yicha "+N blok · Bepul", jami,
  "Bu magazinga bonus berish" tugmasi (o'chirilsa bonus yuborilmaydi).
- Buyurtma sahifalari (agent, admin), ombor yig'ish (alohida yashil "Bonus · Bepul" ro'yxati),
  kuryer vazifasi — `BonusTag` belgisi.
- Testlar: API (qoida, ruxsat, hisoblash, tahrirda qayta hisob, o'chirish), diler (Sozlamalar,
  rasmiylashtirish kartasi).

**Ochiq:** SAVOLLAR #205–207.

## B76 — Chegirma: mahsulot foizi va blok soni bo'yicha

**Qilindi:**
- `packages/shared/src/discount.ts`: `discountRuleSchema {enabled, products[{productId,pct}],
  tiers[{minPacks,pct}]}`, `computeDiscount` (avval mahsulot foizi, keyin qolgan summaga eng
  katta mos blok pog'onasi), `scaleDiscount`. `agentConfig.discount`.
- API: buyurtma yaratish/tahrirda `subtotal`, `discount`, `total = subtotal − discount`; oldindan
  to'lov va qarz limiti — `total` bo'yicha, minimal summa — `subtotal` bo'yicha. Tarixga
  chegirma tafsiloti. Yig'ish kamomadi / qisman topshirishda chegirma mutanosib kamayadi.
  Daftardan kiritilgan savdoga chegirma yo'q. `GET/PUT /admin/settings/discount` (o'qish:
  admin/menejer/direktor; saqlash: faqat ADMIN, auditga). Xavfsizlik xaritasi.
- Admin → Tizim sozlamalari → **Chegirma** kartasi: yoqish, har mahsulot foizi, pog'onalar
  (qo'shish/o'chirish).
- Agent rasmiylashtirish: eski summa chizilgan, yashil "Chegirma −X", to'lanadigan summa.
  Buyurtma sahifalarida (agent, admin) chegirma qatori. Nakladnoy/chekda allaqachon bor edi.
- Testlar: shared (hisob), API (ruxsat, hisob, o'chirilganda yo'q).

**Ochiq:** SAVOLLAR #208–209.

## B78 — Sozlamalar ikonkalari: rangli, soyali 3D, maxsus SVG

**Qilindi:**
- `IconTile3D` (`packages/ui`, `ListGroup`): 40 px gradient plitka — yuqorida yaltiroq qism, pastki
  ichki soya (hajm), ostida plitka rangidagi soya, oq belgi (o'z soyasi bilan). `ListRow`/
  `ListButtonRow` ikonkasi endi shu plitkada — barcha ilovalar Sozlamalarida.
- Yangi ranglar: `--tile-*` tokenlari (`design/tokens.css`) — ikki mavzuda bir xil, yorqin.
  Ohanglar: primary, info, warning, danger, neutral + success, teal, violet, pink, indigo, sky.
- 17 ta yangi BARFF ikonkasi (`design/icons/set-*.svg`, ikki tonli: ichi yarim shaffof):
  til, mavzu, bildirishnoma, push, Telegram, hamkasblar, yangilash, o'rnatish, arxiv, statistika,
  daftar, bonus, parol, chiqish, ilova haqida, ovoz, kunlik maqsad.
- Har qatorga o'z rangi: Til — havorang, Mavzu — sariq, Bildirishnomalar — pushti, Telegram —
  havorang, Hamkasblar — indigo, Yangilash — yashil, O'rnatish — ko'k, Arxiv — moviy-yashil,
  Statistika — ko'k, Daftar — sariq, Bonus — pushti, Parol — binafsha, Chiqish — qizil,
  Versiya — moviy-yashil. Kuryer (ovoz, kunlik maqsad) va Admin tizim sozlamalari ham.

**Ochiq:** yo'q.

## B79 — Ko'rinish tuzatishlari: qarz summasi, kategoriyalar, mahsulot rasmi

**Qilindi:**
- Agent → magazin → **Qarz va hisob-kitob**: raqam katta, "so'm" kichik; ustunlar `min-w-0`,
  katta shrift/tor ekranda summa ikki qatorga tushadi — kartadan chiqmaydi.
- Mahsulotlar → kategoriya qatori (va Mijozlar filtrlari) endi sahifa chegarasidan chiqmaydi:
  `-mx-4` olib tashlandi, `overscroll-x-contain` — surish sahifani siljitmaydi.
- `ProductArt` → `fit="contain"` (rasm kesilmaydi) va `children`. Katalog kartasida rasm to'liq,
  pastki o'ng burchakda hajm belgisi (`1 L`, `500 ML`).
- 390 px tekshiruvi: gorizontal siljish yo'q (scrollWidth = 390).

## B77 — Nakladnoy raqamlari, qidirish va reestr

**Qilindi:**
- `orders.invoice_no` (unikal) + `doc_counters` (migratsiya `0031_b77_invoice_no`): har yangi
  buyurtma (oddiy va daftardan kiritilgan) tranzaksiya ichida keyingi raqamni oladi — 1, 2, 3 ...;
  tahrirda o'zgarmaydi. Eski buyurtmalar yaratilgan vaqti tartibida raqamlandi.
- Nakladnoy PDF BARFF namunasi bo'yicha: "YUK XATI (NAKLADNOY) № N", "Sana: «17» dekabr 2026-yil",
  Yetkazib beruvchi / Qabul qiluvchi / Manzil, jadval (№ | Tovar nomi | O'lchov birligi | Soni |
  Narxi | Jami summa), JAMI (chegirma bo'lsa — "Chegirma", "To'lanadi"), Topshirdi / Qabul qildi
  (imzo, F.I.Sh.). 11 qatorgacha — bitta A4 da 2 nusxa (kesish chizig'i), ko'p bo'lsa — har nusxa
  alohida varaqda.
- `GET /invoices?q=` — ro'yxat va qidirish (raqam — aniq raqam birinchi; matn — magazin/buyurtma
  raqami). Ko'rish huquqi nakladnoy PDF bilan bir xil (agent — o'zinikini, kuryer — o'ziga
  biriktirilganni, ombor — o'z navbatini).
- `GET /invoices/register?from&to&format=json|xlsx|pdf` — reestr (admin/menejer/hisobchi/direktor):
  nakladnoylar, magazinlar soni, jami blok/summa, mahsulot bo'yicha jami (bonus alohida).
- UI: umumiy **Nakladnoylar** sahifasi (`@barff/core`) — admin menyusida, agent/ombor/kuryer
  ilovalarida Sozlamalar → Nakladnoylar (yangi 3D ikonka). Admin → **Reestr**: davr (bugun/7 kun/
  oy/oraliq), 4 ko'rsatkich, mahsulot jadvali, ro'yxat, PDF va Excel.
- Buyurtma sahifalarida (agent, admin) "Nakladnoy № N" belgisi; nakladnoy oynasi va fayl nomida ham.
- B79 tuzatish: magazin "Qarz" summasi matnida bo'sh joy saqlanadi ("0 so'm").
- Testlar: API (ketma-ketlik, tahrirda o'zgarmaslik, qidirish, ko'rish huquqi, reestr, Excel/PDF,
  xavfsizlik xaritasi), jadvallar soni.

**Ochiq:** SAVOLLAR #210–212.

## B81 — Bonus: barcha mahsulot birga (sozlamada tanlov)

**Qilindi:**
- `bonusRule.scope`: `product` (har mahsulot alohida, avvalgidek) yoki `order` (buyurtmadagi barcha
  mahsulot bloklari birga: 6 Olma + 4 Anor = 10 → +1 blok). Eski saqlangan qoida — `product`.
- `order` usulida bonus bitta qator: agent tanlagan mahsulotdan (`bonusProductId`), bo'lmasa —
  eng ko'p olingan mahsulotdan. Admin tahririda avvalgi bonus mahsuloti saqlanadi.
- Admin → Bonus kartasi: "Barcha mahsulot birga / Har mahsulot alohida" tanlovi, misol matni.
- Agent rasmiylashtirish: jami bonus, "Bonus qaysi mahsulotdan berilsin" chiplari; Sozlamalardagi
  izoh usulga mos.
- Testlar: shared (hisob), API (jami, tanlangan mahsulot, 9 blokda yo'q), diler (matn).

**Ochiq:** SAVOLLAR #213.

## B80 — Analitika (agent + admin)

**Qilindi:**
- API `GET /analytics?period=day|week|month|quarter` (AMXOG): savdo (buyurtma, summa, chegirma,
  o'rtacha chek, blok, bonus blok, magazinlar, oldingi davr), pul (yetkazilgan, to'langan, ochiq qarz,
  bekor), kunlik qatorlar, top-10 mahsulot (rasm), top-10 magazin, top-10 agent (faqat rahbariyat).
  Agent — faqat o'z buyurtmalari (server tekshiradi).
- `@barff/core/analytics` — umumiy sahifa (alohida chunk, faqat diler va admin yuklaydi): rangli
  hero (summa, o'sish %, mini grafik), 4 KPI, Moliya (yig'ilgan pul foizi, qatorlar), kunlik grafik,
  mahsulotlar rasm va o'rin belgisi bilan, magazinlar, agentlar. 4 holat bor.
- Agent: Mahsulotlar → qisqa qidiruv + "Analitika" tugmasi; eski "Mening statistikam" o'rnini
  Analitika oldi (Sozlamalar, profil). Admin: menyuda "Analitika".
- Diler boshlang'ich JS 179.88 KB (avvalgidan kichik).

**Ochiq:** SAVOLLAR #214.

## B82 — Karta rasmi qaytarildi, chegirma belgisi, bonus ikki alohida qoida

**Qilindi:**
- Katalog kartasi: rasm B79 dan oldingi ko'rinishda (maydonni to'liq qoplaydi). Hajm belgisi —
  qorong'i rejimda oq fon + ko'k matn (oq rejimda o'zgarmadi). Pastki chapda qizil "5%" —
  admin chegirmani yoqqan va mahsulotga foiz qo'ygan bo'lsa.
- Bonus qoidasi: `{ product: {enabled, everyPacks, bonusPacks}, order: {...} }` — ikkalasi
  mustaqil yoqiladi va sozlanadi; ikkalasi yoqilsa bonuslar qo'shiladi. Bazadagi eski qoida
  (B75/B81) o'qilganda avtomatik aylantiriladi; eski keshdagi config — standart (o'chiq) gacha.
- Admin Bonus kartasi: ikki bo'lim, har birida o'z tugmasi, sonlari va misoli.
- Agent: Sozlamalardagi izoh yoqilgan qoidalarni ko'rsatadi; rasmiylashtirishda hisob ikkalasi bo'yicha.
- Testlar: shared (birga, eski ko'rinish), API (ikkalasi birga), admin (alohida yoqish va saqlash).

**Ochiq:** SAVOLLAR #215.

## B83 — Qarz hisobi avtomatik + qarz daftari qizil

**Qilindi:**
- Daftar rejimi: to'lov usulini tanlash shart emas — "Olingan summa" (standart: to'liq), "To'liq
  to'landi" / "Olinmadi — hammasi qarz" tugmalari, qanday olingani (naqd/karta). Qolgani avtomatik
  `CREDIT` + `prepaid` bilan qarzga.
- Yangi buyurtma: "Hozir olindi" summasi to'liq bo'lmasa, "Qolgani" avtomatik "Qarzga" (agent
  o'zgartirishi mumkin; summa o'zgarsa yana avtomatik).
- Ikkala rejimda qizil blok: "Olindi: X", "Qarzga yoziladi: Y".
- Server (daftar): `prepaid` berilsa — o'sha summa to'langan, qolgani qarz, `paymentMethod` — CREDIT.
- Qarz daftari: qarz summalari doim qizil; muddati o'tgan — to'q qizil belgi, ≤ 3 kun qolgan —
  qizil ogohlantirish belgisi (uchburchak), karta cheti qizil. Magazin qarz sahifasida ham qizil.
- Testlar: diler (daftar 120 000 − 50 000 = 70 000 qarz; yangi buyurtma 1 200 000 − 500 000 = 700 000).

**Ochiq:** SAVOLLAR #216.

## B84 — Ikkala bonus yoqilsa — faqat kattasi

**Qilindi:** `computeBonus` — "har mahsulot alohida" va "barcha mahsulot birga" natijalaridan jami
bonusi kattasi olinadi (teng bo'lsa — har mahsulot bo'yicha). 10 blok Olma → 1 blok (avval 2).
Agentdagi bonus mahsuloti tanlovi faqat "birga" qoidasi yutganda chiqadi. Admin izohi yangilandi.
SAVOLLAR #215, #216 yopildi (javob: 1 blok; 3 kun).

## B85 — "Olingan summa" maydoni oxirigacha o'chadi

**Qilindi:** yangi buyurtma ("Hozir olindi") va daftar rejimidagi "Olingan summa" — bo'sh maydon endi
bo'sh qoladi (avval to'liq summa qaytib kelardi). Tegilmagan bo'lsa — to'liq summa; bo'sh — 0
(yangi buyurtmada summa yozilmaguncha yuborilmaydi, daftarda — hammasi qarz). Test qo'shildi.

## B86 — Nakladnoy bitta nusxa, "O'zgartirish" tugmasi, surish animatsiyasi

**Qilindi:** `invoice-pdf.ts` — nakladnoy endi bitta nusxa (avval qisqasi bir varaqda 2 ta, uzuni
2 varaqda takror edi); "N-nusxa" yozuvi olib tashlandi; uzun nakladnoy keyingi varaqqa davom etadi.
Katalog `ShopBar` — "O'zgartirish" rangli (gradient) tabletka, soya bilan. `SwipeToConfirm` —
`vivid` rejimi (faqat agentning yangi buyurtmasida): oqib turuvchi gradient fon + yonib turuvchi
soya, surilgan sari iz rangi aylanadi (hue-rotate). Yuborilgach — `sent-burst.ts` (lazy, React'siz)
ekran o'rtasida fonsiz 3D ikonka (yozuvsiz), halqa va zarrachalar.
Harakat kamaytirilgan bo'lsa — animatsiyasiz. Test: nakladnoy PDF 1 varaq.

## B87 — Admin ilovasida barcha ikonkalar 3D

**Qilindi:** mijoz tasdiqlagan 3D namunalar admin ilovasiga ulandi. `scripts/gen-icons3d.mjs` —
admin/core/ui kodidagi barcha lucide importlari (156) va `design/icons` (40) ro'yxati →
`apps/admin/src/icons3d/icons.gen.json` (nom, tur, rang, belgi shakli). `render.tsx` — bitta 3D
qobiq (plitka / plitkasiz bo'rtiq belgi / ixcham doira), ranglar `--tile-*-1/2/3` tokenlari
(`--tile-*-3` qo'shildi), har nusxada `useId` bilan noyob gradient id. `apps/admin/vite.config.ts`
`icons3d` plagini faqat admin build'ida `lucide-react` va `@barff/ui` Icon.* ni har ikonka alohida
virtual modul (moduleSideEffects: false) qilib almashtiradi — sahifa bo'laklariga bo'linadi, admin
boshlang'ich JS 179.2 → 178.6 KB. `icons3d.css` — 3D ikonka atrofidagi eski plitka foni olib
tashlanadi (plitka ichida plitka bo'lmaydi), plitkali ikonka eng kami 22 px. `IconTile` ga
`data-icon-tile` atributi. Testlarda (vitest) plagin o'chiq — CI sekinlashmasin; `render.test.tsx` 3D qobiqni tekshiradi. Boshqa 4 ilova o'zgarmadi.
**Eslatma:** yangi lucide ikonka ishlatilsa — `node scripts/gen-icons3d.mjs` qayta ishga tushiriladi
(aks holda adminda oddiy lucide ikonka chiqadi).

## B88 — B87 bekor qilindi

**Qilindi:** mijoz talabi bilan B87 (admin 3D ikonkalari) to'liq qaytarildi (`git revert`): admin
yana oddiy lucide va BARFF ikonkalarida; `icons3d` plagini, generator, `--tile-*-3` tokenlari va
`IconTile` atributi olib tashlandi. Boshqa ilovalar o'zgarmadi.

## B89 — Bonuslar bo'limi

**Qilindi:**
- Agent: rasmiylashtirishda "Bonus berish" kaliti + "Qaysi mahsulotdan" tanlovi (Avtomatik yoki
  buyurtmadagi mahsulotlardan biri) — har ikkala bonus usulida. Tanlansa butun bonus shu mahsulotdan
  (`computeBonus` — `pick`).
- Asosiy nakladnoyda bonus qatorlari yo'q. Har buyurtmaga alohida "BONUS NAKLADNOY"
  (`/orders/:id/bonus-invoice.pdf`, bepul, izoh bilan).
- Admin → "Bonuslar" (yangi menyu): davr (standart — shu oy) bo'yicha jami bonus blok, buyurtmalar,
  magazinlar; mahsulot bo'yicha; berilgan bonuslar ro'yxati — bosilsa bonus nakladnoy (ko'rish,
  printer, rasm, PDF). Reestr PDF va Excel.
- Agent bosh ekrani slayderida "Haftalik savdo" dan keyin "Bonuslar" kartasi: shu oy jami blok,
  buyurtmalar soni, bugungi bonus.
- Testlar: `discount.test.ts` (tanlangan mahsulot), `orders.integration.test.ts` (bonus nakladnoy,
  reestr, agent kartasi), xavfsizlik xaritasi.

## B90 — Ish vaqti sozlamasi

**Qilindi:** Admin → Tizim sozlamalari → "Ish vaqti" kartasi: yetkazish kunlari (Du…Ya, belgilanmagan
kun — dam olish), "Bugun" uchun qabul tugash soati, yetkazish vaqt oraliqlari (qo'shish/o'chirish).
Faqat ADMIN saqlaydi (menejer, direktor ko'radi), auditga yoziladi. API `GET/PUT
/admin/settings/schedule`; agent ilovasi `GET /agent/config` orqali darhol yangi kunlarni ko'radi.
Ilgari `working_days` standart [1..6] edi (yakshanba yopiq) va o'zgartirish joyi yo'q edi.

## B91 — Agent bonuslari: qiymat va alohida oyna

**Qilindi:**
- Bonus qiymati: bonus blok × shu buyurtmadagi o'sha mahsulotning bir blok narxi (bonus qatorida narx
  0 saqlanadi, shuning uchun pullik qatordan olinadi).
- Agent bosh ekranidagi "Bonuslar" kartasi: shu oy blok, "Qiymati: … so'm", bugungi bonus,
  "Batafsil"; butun karta bosiladi → to'liq "Bonuslar" oynasi (pastdan ochiladi, alohida lazy
  bo'lak — boshlang'ich JS oshmaydi; alohida marshrut 180 KB chegarasidan oshirardi).
- Agent "Bonuslar" oynasi: davr (Bugun / 7 kun / Shu oy / O'tgan oy), jami blok va qiymati,
  buyurtma va magazinlar soni, mahsulot bo'yicha, berilgan bonuslar ro'yxati — bosilsa bonus
  nakladnoy (ko'rish, printer, rasm, PDF); PDF hisobot va Excel (ulashish yoki saqlash).
- Admin "Bonuslar" reestri va bonus nakladnoyda ham qiymat ("To'lanadi: 0").
- `/bonuses` — agent faqat o'z bonuslarini ko'radi (xavfsizlik xaritasi, integratsion test).
- e2e `diler-bonus.spec.ts`. Admin `board.test.tsx` — sekin CI uchun birinchi kutish 10 s
  (B90 CI shu testda vaqtdan o'tib qolgan edi).

## B111 — Hosting RAM chegarasi (`HOSTING_RAM_LIMIT_MB`)

SMY'da disk/RAM butun server bo'yicha chiqardi (499 GB / 108 GB) — shared hosting hisob
chegarasini (cgroup, quota) ko'rsatmaydi. Endi `.env` dagi tarif qiymatlari ishlatiladi:
`HOSTING_DISK_LIMIT_MB` (avvaldan bor) va yangi `HOSTING_RAM_LIMIT_MB`. RAM ishlatilishi —
shu hisob (uid) jarayonlarining jami RSS'i (`/proc/*/status`), yozuv "hisob chegarasi".
Protsessor yuklamasi (load) — server bo'yicha (hosting hisob CPU chegarasini bermaydi).

## B110 — Eski SMY ilovasi BARFF'dan olib tashlandi (S3)

SMY Control endi butunlay alohida tizim (`unutilmastam/SMY-control`, https://smy.itcode.uz);
BARFF unga faqat ulagich (B109) orqali bog'lanadi.

- `apps/smy` o'chirildi; `APP_IDS` — 4 ta ilova. `appForRole('VENDOR')` → `null`.
- API: barcha `/vendor/*` boshqaruv yo'llari (obuna, to'lovlar, statistika, hudud, "Ilova haqida",
  tozalash menyulari, USB kalit, disk/RAM) va Face ID (passkey) yo'llari olib tashlandi.
  Qoldi: `GET /vendor/payments/:id/receipt.pdf` — faqat ADMIN (admin ilovasidagi kvitansiya).
- VENDOR hisobi BARFF'ga kira olmaydi (403, "SMY Control endi alohida"), eski sessiyalar yaroqsiz.
- Server: `/smy/*` → 301 https://smy.itcode.uz/; telefonga o'rnatilgan eski PWA uchun
  `/smy/sw.js` o'z keshini tozalab o'zini o'chiradi va oynani yangi manzilga yuboradi.
- Deploy/CI/Android/Lighthouse/splash/size-limit ro'yxatlaridan `smy` olib tashlandi;
  `scripts/gen-app-icons.mjs` (faqat SMY ikonkasini yasardi) o'chirildi. Eski `public_html/diler/smy`
  papkasi keyingi deployda `rsync --delete` bilan o'zi o'chadi.
- Testlar yangi tartibga moslandi: obuna/hudud/tozalash sozlamalari endi SMY litsenziyasi
  (`applyRemote`, `region.apply`, `saveControls`) orqali tekshiriladi; xavfsizlik jadvalida V roli yo'q.

Qoldi: `passkeys` jadvali bazada qoldi (bo'sh, zarari yo'q) — keyinroq migratsiya bilan olinishi mumkin.

## B109 — SMY Control ulagichi (markaziy boshqaruvga ulanish)

SMY Control alohida tizimga (o'z ombori `unutilmastam/SMY-control`, hosting `smy.itcode.uz`)
ko'chirildi. BARFF endi unga **ulagich** orqali bog'lanadi (protokol: SMY omborida
`docs/PROTOKOL.md`; sxema: `packages/shared/src/connect.ts` — ikki omborda bir xil).

- `apps/api/src/modules/smy/connector.ts`: har ~5 daqiqada (server taymeri + `/cron/tick`, tizim
  to'xtagan bo'lsa ham) SMY'ga HMAC imzoli hisobot (salomatlik, foydalanish, disk/RAM, bloklangan
  urinishlar) yuboradi; javobdagi Ed25519 litsenziyani `SMY_PUBLIC_KEY` bilan tekshiradi.
- Litsenziya mahalliy obuna qatoriga qo'llanadi va mahalliy `LICENSE_SECRET` bilan qayta
  imzolanadi (`LicenseService.applyRemote`) — 402 himoyasi, eslatmalar, buzilish nazorati
  o'zgarishsiz. SMY'dagi to'lovlar admin ilovasida ko'rinishi uchun mahalliy ro'yxatga yoziladi.
- SMY sozlamalari (Obuna tugmasi, hudud, "Ilova haqida", tozalash menyulari, USB kalit izi)
  `settings` ga yoziladi (faqat versiya o'zgarganda).
- Birinchi ulanishda hozirgi obuna holati, to'lovlar tarixi va sozlamalar SMY'ga bir marta
  ko'chiriladi (`import`); SMY `imported: true` qaytargach yuborilmaydi.
- Ulangan tizimda eski `/vendor/*` tahrirlash yo'llari 409 `SMY_MANAGED` (o'qish ishlaydi);
  eski SMY ilovasi (`apps/smy`) S3 bosqichida olib tashlanadi.
- `.env`: `SMY_URL`, `SMY_PROJECT`, `SMY_PUBLIC_KEY`, `SMY_CONNECT_KEY` (to'rttasi birga).
  Chala yoki noto'g'ri bo'lsa ulagich o'chadi, server to'xtamaydi (jurnalda ogohlantirish).
- SMY javob bermasa — oxirgi qo'llangan holat bilan ishlaydi (`settings.smy.state.lastError`).
- Test: `modules/smy/connector.integration.test.ts` (soxta SMY: imzo, ko'chirish, blok/ochish,
  to'lovlar bir marta, SMY ishlamasa, soxta litsenziya, 409).

Qoldi: S3 — `apps/smy` va eski `/vendor/*` yo'llarini BARFF'dan olib tashlash.

## B108 — SMY Control: Premium Corporate dizayn (oq + qizil, qora yon menyu), yangi S logo

Mijoz talabi (2026-12-23, namunalar + "SMY CONTROL — MASTER DEVELOPMENT PROMPT"): faqat `apps/smy`
ko'rinishi to'liq yangilandi, funksiyalar o'zgarmadi. Eski grafit/qahrabo konsol uslubidan
(panjara fon, mono shrift, `[ OK ]` jurnali) hech narsa qolmadi.

- **Ranglar** (`design/tokens.css`, `data-accent="smy"`): fon #F4F6FA, oq kartalar, matn #151923,
  qizil #E91E36 (hover #C9152C), sidebar #10121B; yashil/ko'k/binafsha/to'q sariq — ikonka va
  holatlar. Doim yorug' (`color-scheme: light`). Splash — qora fon + qizil nur.
- **Logo**: `apps/smy/src/brand/SmyLogo.tsx` — olti burchak ichida geometrik "S" (inline SVG,
  `useId`). Ikonkalar (`scripts/gen-app-icons.mjs`), favicon, `boot.webp`, iOS splash
  (`splash-screen.ts`: SMY uchun "SMY / CONTROL" so'zi va S belgisi) qayta yaratildi.
- **Core**: `AppDefinition.sidebarBrand` / `sidebarNote` — kompyuter yon menyusida ilovaning o'z
  brendi (logo + "SMY CONTROL") va pastda "Premium" paneli. Boshqa ilovalar o'zgarmadi.
- **Bosh sahifa**: salom ("Assalomu alaykum, <ism>"), 4 ko'rsatkich (ilovalar, oylik obuna,
  xavfsizlik, ruxsat etilgan davlatlar), "Daromad dinamikasi" — haqiqiy `/vendor/payments`
  bo'yicha o'sib boruvchi jami (7/30/90 kun, yil; kutubxonasiz SVG, kursor ostida sana+summa),
  so'nggi faoliyat, qora banner, ilovalar, obuna, tezkor amallar, server resurslari, tizim holati
  qatori (onlayn, oxirgi tekshiruv, versiya). Soxta raqam yo'q.
- **Kirish**: kompyuterda chapda qora brend paneli, o'ngda oq forma; telefonda logo + forma.
  **Face ID / qulf ekrani**: qora fon, qizil skaner, tekshiruv bosqichlari ro'yxati.
- Ilova tafsiloti, Boshqaruv, Obuna, Statistika, To'lovlar, Sozlamalar — yangi tokenlar bilan.
- Testlar: `revenue.test.ts` (bo'laklar, Toshkent kuni chegarasi), `App.test` (B108 bosh sahifa,
  kirish oynasi).

## B107 — Agent "Naqd" kartasi: Kecha va istalgan sana

- `GET /agent/cash`: `period` ga `yesterday` va `date` (+ `date=YYYY-MM-DD`, Toshkent kuni)
  qo'shildi; oraliq `[kun boshi, keyingi kun boshi)`.
- `CashTile`: "Kecha" chipi va "Yoki sanani tanlang" (sana maydoni, kelajak sanasi yo'q); kartada
  tanlangan sana `20.12.2026` ko'rinishida. Tanlangan sana saqlanmaydi (keyingi safar — oxirgi tez
  tanlov).
- Testlar: API (kecha bugungini qo'shmaydi, sana = bugun, noto'g'ri sana 400), diler `App.test`.

## B106 — Yangi magazin: GPS aniqlanmasa ham pin joyi + qo'lda manzil bilan saqlash

- Avval xarita ostidagi "Shu manzilni tanlash" bosilmaguncha "Saqlash" o'chiq edi — agent GPS
  ishlamaganda qolib ketardi.
- `AddressPicker` — yangi `onDraft` (pin + yozilgan manzil, har o'zgarishda). `ShopFormSheet`
  "Saqlash" ni doim yoqiq qiladi va "Tanlash" bosilmagan bo'lsa shu qoralamani saqlaydi
  (`geoPrecision: manual`). Xato matni: "Xaritada pinni qo'ying va manzilni yozing".
- Test: `shops.test.tsx` (manzil topilmadi → qo'lda yozildi → to'g'ridan-to'g'ri saqlandi).

## B105 — Xarita: Android'da "Joylashuvga ruxsat yo'q" (ba'zan)

**Sabab:** Android'da ilovaga "Taxminiy joylashuv" ruxsati berilgan bo'lsa (yoki APK — TWA joylashuv
delegatsiyasi), aniq (GPS, `enableHighAccuracy`) so'rov `PERMISSION_DENIED` qaytaradi — B103 da bu
darhol "ruxsat yo'q" deb ko'rsatilardi.

**Qilindi:**
- `packages/ui/src/map/locate.ts`: aniq so'rov rad etilsa ham oddiy (Wi-Fi/minora) usul sinab
  ko'riladi; faqat ikkalasi ham rad etsa — "ruxsat yo'q".
- Xabar matni (3 tilda): GPS yoqilganini tekshirish, Android (Ilovalar → BARFF Agent / Chrome →
  Joylashuv → Ruxsat + Aniq joylashuv) va iPhone yo'llari.
- Test: `locate.test.ts` (+1, rad etish sinovi yangilandi).

## B104 — Tezlik: server qayta yonishi, zaxiralar kuniga bir va 2 kun

**Talab (2026-12-22):** mijoz ilova qotib ishlayotganidan shikoyat qildi — tez, qotmasdan
ishlasin. Zaxira fayllari ko'p chiqib serverda joy egallayapti — kuniga bir marta, eskilari
2 kunda o'chsin.

**Tekshiruv:** `/health` da `uptime` har 35–60 s da 0 ga tushardi (server jarayoni qayta
yonardi, har safar 3–5 s qotish). Kodda topilgan xavflar: kunlik zaxira har daqiqalik cron
so'rovi ichida, ish vaqtida ham, eng og'ir siqish (gzip 9) bilan ishlardi; uzilib qolsa keyingi
daqiqada yana boshlanardi va chala `.part` fayllar qolardi; catch'siz promise xatosi butun
Node jarayonini o'chirardi.

**Asosiy sabab (qora quti bilan topildi):** `/health` ga `rssMb` va `prev` (oldingi jarayon qancha
yashadi, xotirasi, qanday to'xtadi) qo'shildi. Natija: `{"lived":39,"rssMb":141,"end":"exit 0"}` —
jarayonni hosting o'ldirmagan, xotira me'yorda; Node o'zi chiqib ketgan. LiteSpeed (lsnode)
ulanishni o'zi boshqaradi, barcha taymerlar `unref` — so'rovlar orasida tinchlikda Node'da faol
ish qolmaydi va jarayon `exit 0` bilan yopiladi; keyingi so'rov 3–5 s sovuq start kutadi.
Doimiy taymer yetmadi — qora quti `process.exit` chaqiruvchisini ham yozadigan qilindi:
`Socket.shutdown (/usr/share/passenger/helper-scripts/node-loader.js:400)` — jarayonni
**Passenger o'zi yopadi** (13–50 s, so'rov ko'p bo'lsa tezroq — hosting "N so'rovdan keyin qayta
yoqish" cheklovi). `.htaccess` dagi `PassengerMaxRequests/MinInstances` sinab ko'rildi — hosting
(CloudLinux) ularni e'tiborsiz qoldiradi, olib tashlandi. Shuning uchun **har bir qayta yonishni
tezlashtirdik**: (1) `auth/service.ts` dagi `bcrypt.hashSync` (har yonishda ~135 ms lokal, hostingda
~1 s) — tayyor xesh konstantasi; (2) `app.cjs` — Node 22+ kompilyatsiya keshi
(`module.enableCompileCache`). Lokal sovuq start 655 → ~430 ms. Hostingning o'zidagi cheklovni
(Passenger jarayon umri) faqat hosting sozlamasi o'zgartiradi — SAVOLLAR #231.

**Qilindi**
- Server jarayoni doim tirik (asosiy tuzatish); `/health` — qora quti (diagnostika).
- Avtomatik zaxira: faqat tunda (Toshkent 01:00–06:59), kuniga bir; uzilgan urinishdan keyin
  3 soat kutiladi; cron so'rovi zaxirani kutmaydi (fonda).
- Saqlash: 2 kundan eski zaxiralar va chala `.part` fayllar o'zi o'chadi (eng yangisi qoladi);
  `BACKUP_KEEP` standart 14 → 2. Admin "Zaxira" sahifasi matni va keyingi vaqt — tunda.
- Zaxira yengilroq: gzip 6, rasmlar asinxron o'qiladi, sahifalar orasida boshqa so'rovlarga
  navbat beriladi.
- `unhandledRejection` — server o'chmaydi, xato jurnalga yoziladi.
- Pastki menyu kapsulasi faqat bo'lim almashganda o'lchanadi (har renderda emas).
- Testlar: backup integratsiya (tun oynasi, qayta urinish oralig'i, 2 kunlik tozalash, `.part`).

**Ochiq savollar:** SAVOLLAR #230.

## B103 — Xaritada joylashuv: "ruxsat berilmadi" noto'g'ri chiqishi

**Talab (2026-12-22):** "Yangi magazin" xaritasida Android'da ham, iPhone'da ham ba'zan ishlaydi,
ba'zan "Joylashuvga ruxsat berilmadi" chiqadi.

**Sabab:** har qanday xato (GPS 15 s da topilmadi, signal kuchsiz — bino ichida) "ruxsat
berilmadi" deb ko'rsatilardi; faqat aniq GPS bilan bir marta urinilardi.

**Qilindi**
- `locateDevice()` (`packages/ui/src/map/locate.ts`): avval aniq GPS 10 s; topilmasa oddiy usul
  (Wi-Fi/minora) 15 s, 10 daqiqagacha eski joy ham qabul. Faqat haqiqiy rad etish — "ruxsat yo'q".
- Xarita oynasi: "Ruxsat yo'q — telefon sozlamalarida brauzerga ruxsat bering" yoki "Joylashuv
  aniqlanmadi (signal kuchsiz)" — ikkalasida ham "Qayta urinish" tugmasi. 3 tilda.
- Testlar: `locate.test.ts` (5), `AddressPicker.test.tsx` (+2).

## B102 — Agent "Naqd" kartasi (davr tanlash), Android'da iPhone'dagidek ko'rinish, silliq pastki menyu

**Talab (2026-12-22):** agent bosh sahifasidagi "Sotuv hajmi" o'rniga — barcha sotuvlardan olingan
naqd pul (xuddi "Qarzlar" kabi); bosilsa davr tanlash: 1 kun, 1 hafta, 1 oy, hammasi. Android APK
da kartochkalar katta va kesilgan — iPhone'dagidek joy-joyida bo'lsin. Agent va kuryer pastki
menyusi tugmadan tugmaga silliq animatsiya bilan o'tsin.

**Qilindi**
- `GET /agent/cash?period=day|week|month|all` (faqat AGENT, obuna ortida) — agent buyurtmalariga
  va o'zi olgan qarz to'lovlariga kelgan pul: `cash` (naqd), `transfer` (o'tkazma/onlayn),
  `count`. Storno qilingan to'lovlar (bekor qilingan buyurtma avansi) kirmaydi. Davr — Toshkent
  kuni boshidan: bugun, 7 kun, 30 kun, hammasi. Xavfsizlik xaritasi + integratsion test.
- Agent bosh sahifasi: "Sotuv hajmi" o'rnida yashil "Naqd" kartasi (summa + davr belgisi);
  bosilsa pastdan oyna — Bugun / 1 hafta / 1 oy / Hammasi, naqd va o'tkazma alohida. Tanlov
  telefonda eslab qolinadi.
- Android: telefon shrifti kattalashtirilganda Chrome sahifani ~300px kenglikda chizadi —
  kartochkalar siqilib kesilardi. Endi ekran 360px dan tor bo'lsa ilova 390px (iPhone)
  kenglikda chiziladi va ekranga sig'diriladi. Skript har 5 ilovaning `index.html` boshida
  (bundle hajmiga kirmaydi, birinchi chizishdan oldin ishlaydi). APK qayta o'rnatilmaydi.
- Pastki menyu (`BottomTabBar`): faol kapsula bitta — bosilgan tugmaga silliq "suzib" o'tadi
  (420 ms, yengil prujina); `prefers-reduced-motion` da animatsiyasiz. Agent va kuryerda.
- Hajm: bildirishnoma ovozi moduli alohida bo'lakka (fonda darhol yuklanadi) — diler 179.8 KB.

**Ochiq savollar:** SAVOLLAR #229.

## B101 — Avans ogohlantirishi; qayta yuborishdan keyin ombor "Tayyor" bosadi

**Talab (2026-12-22):** oldindan avans olingan buyurtma bekor qilinganda ogohlantirish chiqsin;
yetkazilmagan buyurtma omborga qaytadi, lekin ombor uni "Tayyor" qilishidan oldin admin yoki agent
qayta yuborishi kerak — keyin ombor "Tayyor" bosadi.

**Qilindi**
- Qayta yuborish alohida qadam: `POST /orders/:id/reschedule` (admin, menejer, o'z buyurtmasi —
  agent). Holat `FAILED` qoladi, tarixga "Qayta yuborildi" (`FAILED → FAILED`, `rescheduledTo`).
- Holat mashinasi: `FAILED → READY` — faqat OMBOR va faqat qayta yuborilgandan keyin (server 409);
  `allowedTransitions` da ham ko'rinmaydi.
- Ombor "Tayyor" bo'limida: qayta yuborilmagan — "Admin yoki agent qayta yuborishini kuting",
  yuborilgan — "Tayyor (23.12 ga)" tugmasi.
- Admin/agent kartasi: "Qayta yuborildi: sana — kim belgiladi", "Kunni o'zgartirish";
  "Yetkazilmaganlar" ro'yxatida "Hali qayta yuborilmagan" / "Qayta yuborildi: sana".
- Avans ogohlantirishi: admin "Bekor qilish" va "Rad etish", agent "Bekor qilish" oynalarida —
  oldindan olingan summa va pul qaytishi (kassadan yoki agentdan) sariq ogohlantirishda.
- "Qayta yuborildi" hodisasi kuryer/faoliyat/hisobot "yetkazilmadi" sonlariga kirmaydi.
- Testlar: courier integratsiya (ombor erta "Tayyor" — 409, ombor qayta yubora olmaydi — 403,
  ro'yxatda belgi, navbatda "Tayyor"), admin/agent/ombor UI.

## B100 — Yetkazilmagan buyurtmalar: aniq sabab, ro'yxat, qayta yuborish, faqat admin bekor qiladi

**Talab (2026-12-22):** "Yetkazilmadi" buyurtmaning aniq sababi ko'rinsin; buyurtma omborga
qaytib "yetkazilmaganlar" ro'yxatida tursin (agent va admin ilovasida); agent va admin muddatini
uzaytirib (masalan, ertaga) qayta yubora olsin; bekor qilishni faqat admin qilsin — mahsulotlar
qoldiqqa qaytsin, hisob-kitobga yozilmasin, bir tiyin ham yo'qolmasin.

**Qilindi**
- Holat mashinasi: `FAILED → READY` — ADMIN, MANAGER, WAREHOUSE, **AGENT** (o'z buyurtmasi);
  `FAILED → CANCELLED` — **faqat ADMIN**.
- Qayta yuborish: `deliveryDate` (bugun…30 kun; agentga majburiy), kuryer/reys bo'shatiladi,
  ombor "Tayyor" ro'yxatida qayta ko'radi; tarixda `rescheduledTo`.
- Sabab: kuryer tanlagan sabab (`meta.failReason`) va izoh `failure` maydonida — admin va agent
  buyurtma sahifasida katta "Yetkazilmadi" kartasi, tarixda ham sabab matni.
- `GET /orders/failed` + "Yetkazilmaganlar" paneli: admin Buyurtmalar, agent Bosh sahifa va
  Buyurtmalarim tepasida (Kanban'da FAILED ustuni yo'q edi — buyurtmalar "yo'qolib" qolardi).
- Moliya: yetkazilmagan buyurtma qarz/savdo/hisobotlarga yozilmaydi (faqat DELIVERED hisoblanadi —
  avvaldan shunday). Bekor/rad qilinganda qoldiq bo'shaydi va **oldindan olingan to'lov storno**
  qilinadi (`REVERSAL`): kassaga tushgan bo'lsa — kassadan, agent qo'lida bo'lsa — agent qo'lidagi
  summadan, magazin balansi ham to'g'rilanadi (avval bekor qilinganda bu pul "osilib" qolardi).
- Admin "Bekor qilish" oynasida nima bo'lishi yoziladi; oynadagi "Bekor qilish/Bekor qilish" ikki
  tugma chalkashligi — "Orqaga".
- Testlar: courier integratsiya (sabab, ro'yxat, agent sanasiz/o'tgan sana — 400, agent bekor —
  409, admin bekor — qoldiq, `paid_amount`, balans, storno), xavfsizlik xaritasi, holat mashinasi,
  admin va agent UI.

**Qoldi / ochiq:** SAVOLLAR #227.

## B99 — SMY Control: operatsion konsol, avto Face ID qulfi, hosting disk/RAM, ovozlar

**Talab (2026-12-21):** tasdiqlangan konsept (grafit + qahrabo) bo'yicha yanada chiroyli va
professional; hostingda qancha joy qolgani va RAM real ko'rsatilsin; ilova ochilganda Face ID
avtomatik so'ralsin, o'tgandan keyin ilova ochilsin — "o'ta maxfiy tizimga kirish" ko'rinishida;
yuz tekshirilayotganda "xakkerlarcha" ovozlar.

**Qilindi**
- API: `GET /vendor/system` (faqat VENDOR, obuna/hudud middleware'idan tashqari, 30 s kesh):
  disk (hosting `quota` → `HOSTING_DISK_LIMIT_MB` + papka hajmi → fayl tizimi), RAM (cgroup v2/v1
  → tizim), Node jarayoni RSS, protsessor yuklamasi, baza/rasmlar/zaxira hajmi. Pul ma'lumoti yo'q.
- Dizayn: `design/tokens.css` SMY bloki — grafit `#0A0C0F`, qahrabo `#F5B342`, moviy `#56C2F0`,
  mono shrift; neon/yashil bezaklar olib tashlandi.
- Kirish: `SecureAccess` — terminal jurnali ([ OK ] satrlar), Face ID skaner halqasi, 3 bosqich
  (Skanerlash → Tekshirish → Ochildi), "RUXSAT BERILDI"/"Ruxsat berilmadi". Face ID yoqilgan
  qurilmada skaner ochilishi bilan avtomatik ishga tushadi; Safari tegishsiz rad etsa —
  "Skanerlash uchun teging".
- Qulf: `LockGate` (layoutExtra) — ilova ochilganda va 3 daqiqadan ortiq fonda turib qaytganda
  Face ID qulfi; parol bilan kirish — sessiyadan chiqib kirish oynasiga.
- Ovozlar: Web Audio bilan sintez (fayl yo'q): yuklanish, skaner g'uvillashi va tiqillash,
  tekshirish, ruxsat akkordi (+tebranish), rad. Sozlamalar → Face ID'da "Ovozli effektlar" o'chirgichi.
- Bosh sahifa: holat qatori, ishlash vaqti, javob vaqti (+grafik), faol foydalanuvchilar,
  xatolar; **Server resurslari** (disk, RAM, protsessor, saqlash tarkibi); ilovalar ro'yxati;
  obuna; hodisalar jurnali; buyruqlar. Ilova tafsiloti konsol uslubida.
- Testlar: `system.test.ts` (quota tahlili), license integratsiya (`/vendor/system` 403/200 +
  sxema), xavfsizlik xaritasi; SMY: avto Face ID, "teging" zaxirasi, qulf, resurslar kartasi.

**Qoldi / ochiq:** SAVOLLAR #226.

## B98 — SMY Control qayta dizayn: qora + yashil neon, o'z kirish oynasi, Face ID

**Qilindi**
- Mijoz namunasi ("SMY Control — Smart Management System") bo'yicha SMY to'liq qayta bezaldi:
  `<html data-accent="smy">` — qora fon + yashil neon tokenlar (`design/tokens.css`, `--smy-*`),
  yorug'/qorong'i tanlovidan qat'i nazar bir xil; animatsiyalar `apps/smy/src/smy.css`
  (`prefers-reduced-motion` hisobga olingan).
- Tuzilma: Bosh sahifa (tizim holati + server tokchasi, ko'rsatkichlar: magazin, agent, faol
  foydalanuvchi, ishlash vaqti — zavod daromadi yo'q; loyiha/obuna kartasi; "Ilovalar" — Admin,
  Agent, Ombor, Kuryer, "Faol" belgisi va xodimlar soni; tezkor amallar) → `/apps/$id` ilova
  tafsiloti (holat, ko'rsatkichlar, amallar, manzil/versiya/migratsiya). Pastki panel: Bosh sahifa,
  Obuna, (o'rtada) Boshqaruv, Statistika, Sozlamalar; To'lovlar — tezkor amallar va menyuda.
- O'z kirish oynasi (`AppDefinition.loginPage`, core): neon panjara, SMY belgisi, telefon/login +
  parol, "Face ID bilan kirish". BARFF kirish oynasi SMY'da ishlatilmaydi.
- Face ID — WebAuthn passkey (`@simplewebauthn/server` + `/browser`, sof JS, lazy): serverda
  `passkeys` jadvali, imzolangan bir martalik chipta, faqat VENDOR. Animatsiya (video bo'yicha):
  skaner (yuz chizig'i, burchaklar, to'r, nur) → tekshiruv halqasi → "Ochildi" → logotip ilovaga.
  Sessiya animatsiyadan keyin qo'llanadi (`AuthSession.apply` ochiq qilindi).
- Parol bilan kirgandan keyin bosh sahifada "Face ID yoqilsinmi?" kartasi; Sozlamalar → Face ID:
  qurilmalar ro'yxati, qo'shish, o'chirish.
- Testlar: API `passkey.integration.test.ts` (oqim, bir martalik chipta, VENDOR emas — rad),
  xavfsizlik xaritasi (6 endpoint), SMY 17 test (kirish, Face ID, bekor qilish, bosh sahifa,
  tafsilot, sozlamalar).

**Qoldi / eslatma**
- Face ID har bir telefonda bir marta yoqiladi (parol bilan kirib → "Yoqish"). Faqat HTTPS'da.


### B98 tuzatish (CI Lighthouse)

- CI Lighthouse `/smy/login` performance 0.8 (≥0.9 talab). Sabab: neon sarlavhaning `text-shadow` porlashi LCP maydonini splash rasmidan kattalashtirgan → LCP 5 s.
- Porlash matn ortidagi radial-gradient halo (`.smy-halo`) bilan berildi (gradient LCP nomzodi emas); `overflow-x-clip` (360px siljish yo'q).
- Core: `loginPage` endi marshrutga to'g'ridan-to'g'ri ulanadi (umumiy LoginPage chunki SMY'da yuklanmaydi). Fon to'ri animatsiyasi olib tashlandi (doimiy repaint).
- Natija (lokal Lighthouse): smy/login 0.99, admin/login 0.97.

## B97 — Tozalash menyulari SMY'dan, "Noldan boshlash" USB fleshka kaliti bilan

**Qilindi:**
- **SMY Control → Boshqaruv → "Tozalash menyulari"**: "Sinov ma'lumotlarini tozalash" va
  "Hammasini noldan boshlash" kalitlari. O'chirilgani admin ilovasida ko'rinmaydi, server ham
  bajarmaydi (403). Standart — ikkalasi yoqiq.
- **USB fleshka kaliti**: SMY'da "Kalit faylini yaratish" → `BARFF-NOLDAN-KALIT.key` yuklanadi
  (faqat bir marta). Bazada kalitning o'zi emas, faqat SHA-256 izi saqlanadi; yangi kalit —
  eskisi bekor. Tozalashda kalit o'chmaydi.
- **Admin → Ma'lumotlar → Hammasini noldan boshlash**: "Fleshkadan kalitni tanlash" — fayl
  tanlanmasa, oyna yopilsa, fayl noto'g'ri yoki SMY'da kalit yaratilmagan bo'lsa: "USB fleshkada
  noldan boshlash tizimi o'rnatilmagan yoki ilova fleshkani ko'rmayapti. Iltimos, ilova
  yaratuvchisi SMY TECHNOLOGY ga murojaat qiling" (telefon, Telegram). Kalitsiz tugma faol emas;
  server ham tekshiradi (`usbKey`, 403 `details.usbKey`).
- Testlar: `setup.integration.test.ts` (B97), xavfsizlik xaritasi, admin `data-reset.test.tsx`,
  SMY testi.

**Cheklov:** brauzer (PWA) telefonga ulangan fleshkani o'zi aniqlay olmaydi — foydalanuvchi
fayl tanlash oynasida fleshkani ochib, kalit faylini tanlaydi (iPhone "Fayllar", Android
"Fayl menejeri"). Rufus shart emas — fayl oddiy nusxalanadi (SAVOLLAR #224).

## B96 — Bonus daftardan kiritishda ham

**Qilindi:** Agent "Daftardan kiritish" rejimida rasmiylashtirishda bonus bloki endi chiqadi
(admin bonusni yoqqan va agent sozlamasida yoqiq bo'lsa) — "berilsin/berilmasin" va mahsulot
tanlovi oddiy buyurtmadagidek. Server `POST /orders/ledger` ham `applyBonus`, `bonusProductId`
qabul qiladi, bonus qatorlarini (narxi 0) qoida bo'yicha o'zi hisoblaydi; summa o'zgarmaydi.
Test: `orders.integration.test.ts` (B96).

**Qoldi:** yo'q. Daftar buyurtmasi qoldiqqa ta'sir qilmaydi — bonus bloklari ham qoldiqdan
chiqmaydi (B71 qoidasi).

## B95 — Davlat va domen cheklovi (SMY Control)

**Qilindi:**
- **SMY Control → Boshqaruv → "Davlat va domen cheklovi"** kartasi: siz hozir qaysi davlat/IP/
  domendan kirganingiz; kalitlar — IP bo'yicha davlat tekshiruvi, ruxsat etilgan davlatlar
  (O'zbekiston, Tojikiston, Rossiya, "Boshqa davlatlar va VPN"), "Faqat barff.uz domenida",
  "Xarita va magazinlar faqat O'zbekistonda"; bloklangan urinishlar ro'yxati (oxirgi 50).
  Sozlamalar siz turgan joyni bloklasa — ogohlantirish (SMY baribir ishlaydi).
- **Server** (`plugins/region.ts`): har API so'rovida IP davlati (ipverse/rir-ip, CC0 —
  `scripts/geo-update.mjs` bilan yangilanadi) va domen tekshiriladi. Bloklansa — `402
  SUBSCRIPTION_EXPIRED` (`details.region`), ilova holatni qayta so'raydi; `/license/status` →
  `state: SUSPENDED, reason: REGION, region: {blocked, country}`. **VENDOR (SMY Control)
  hech qachon bloklanmaydi**; kirish (`/auth/*`), `/health`, `/license/status` — ochiq.
- **Bloklangan ekran** (barcha rollar, barcha ilovalar): "Bu hududda foydalanishga ruxsat
  berilmagan … ilova yaratuvchisiga murojaat qiling" (domen uchun alohida matn), telefon va
  Telegram tugmalari, "Qayta tekshirish", "Chiqish" — 3 tilda.
- **Xarita**: magazin manzili tanlashda xarita O'zbekiston chegarasida; server yangi/tahrirlangan
  magazin nuqtasini O'zbekiston chegarasi (Natural Earth, anklavlar bilan) bo'yicha tekshiradi —
  tashqarida bo'lsa 400.
- **Telefon raqamlari** — avvaldan faqat +998 (o'zgarmadi).
- Diler boshlang'ich JS o'zgarmadi (179.94 KB): tafsilot faqat kerakli ekranlarda o'qiladi.
- Testlar: `geo.test.ts`, `region.integration.test.ts` (domen, Rossiya bloki, VENDOR Rossiyadan
  ishlaydi, magazin Dushanbeda — 400), xavfsizlik xaritasi, SMY va License testlari.

**Qoldi / cheklov:** IP tekshiruvi standartda o'chiq — SMY'da "Davlat: O'zbekiston" ko'rinishini
tekshirib, keyin yoqiladi (SAVOLLAR #222). VPN bilan O'zbekiston IP'si orqali kirishni texnik
to'liq to'xtatib bo'lmaydi — domen qulfi va shartnoma asosiy himoya.

## B94 — Zaxira nusxalar: avtomatik, tiklash, kompyuter papkasi

**Qilindi:**
- **Server o'zi har kuni zaxira oladi** (cPanel cron sozlash shart emas): API jarayoni soatiga
  tekshiradi, `/api/v1/cron/tick` ham; eng yangi zaxira 23 soatdan eski bo'lsa — yangisi.
  Eng yangi `BACKUP_KEEP` (14) tasi saqlanadi. Papka `public_html` dan tashqarida, `600`.
- **To'liq zaxira**: baza + barcha yuklangan rasmlar (mahsulot, magazin, xodim, yetkazish rasmi,
  imzo, xarajat cheki) bitta `barff-YYYYMMDD-HHMMSS.sql.gz` faylida (`-- fayl <yo'l> <base64>`
  qatorlari "-- tugadi" dan oldin — chala fayl baribir aniqlanadi). Eski CLI tiklash ham o'qiydi.
- **Admin → Tizim sozlamalari → Zaxira nusxalar**: ro'yxat (vaqt, hajm), "Hozir zaxira olish",
  "Yuklab olish", "Tiklash", "Kompyuterdagi zaxiradan qaytarish" (fayl yuklanadi va tekshiriladi).
- **Tiklash ehtiyot choralari**: faqat ADMIN; `TIKLASH` so'zi + admin paroli; fayl avval to'liq
  tekshiriladi (bazaga tegmasdan); tiklashdan oldin joriy holat alohida zaxiraga olinadi; tiklash
  paytida API boshqa so'rovlarga 503 beradi; bir vaqtda bitta ish; tiklangach migratsiyalar
  (eski versiya zaxirasi); fayl nomi qat'iy naqsh — papkadan chiqib bo'lmaydi; audit yoziladi.
- **Kompyuter papkasiga har kuni**: kompyuterdagi Chrome/Edge'da bir marta papka tanlanadi; admin
  ilovasi ochiq bo'lgan har kuni eng yangi zaxira `BARFF zaxira/` ga o'zi yoziladi (hajmi
  tekshiriladi, papkadan hech narsa o'chirilmaydi).
- Tozalash (B93) oldidan olinadigan zaxiraga ham rasmlar kiradi.
- Testlar: `backup.integration.test.ts` (rol, olish, yuklab olish, buzib tiklash — baza va rasm,
  parol/tasdiq, begona/chala fayl, kunlik avtomatik), xavfsizlik xaritasi, `backup.test.tsx`.

**Qoldi / cheklov:** papkaga avtomatik yozish faqat kompyuter brauzerida va admin ilovasi ochiq
bo'lganda ishlaydi (brauzer yopiq bo'lsa yozib bo'lmaydi — keyingi ochilishda yoziladi). Telefonda
"Yuklab olish" tugmasi.

## B93 — To'liq tozalash: barcha ish izlari

**Qilindi:** "Hammasini noldan boshlash" endi ish izini to'liq o'chiradi: buyurtmalar, cheklar,
nakladnoylar (bonus nakladnoylari ham), yetkazish rasmlari, imzolar, yuk va xarajat rasmlari
(`uploads/packed|proofs|signatures|expenses` papkalari), nakladnoy raqami hisoblagichi (`doc_counters`
— raqamlar yana 1 dan), kirish urinishlari, parol tiklash so'rovlari va faoliyat (audit) jurnali —
faqat tozalash yozuvining o'zi qoladi. O'chgan magazin/mahsulot/xodim rasmlari ham diskdan o'chadi
(yo'l tekshiruvi bilan). Magazinlar qoldirilsa — hisobi 0, qarz bloki olinadi, oxirgi buyurtma
sanasi tozalanadi. Telefonlardagi hujjat arxivi (B63): server `settings.setup.reset_at` belgisini
manifestda (`resetAt`) beradi — o'zgarsa qurilma arxivi o'zi tozalanadi. Admin matni 3 tilda
yangilandi. Testlar: `setup.integration.test.ts` (fayl, hisoblagich, audit, blok, manifest),
`archive.test.ts` (qurilma arxivi tozalanishi).

**Qoldi:** yo'q.

## B92 — Tanlab tozalash

**Qilindi:** Admin → Tizim sozlamalari → Ma'lumotlar → "Hammasini noldan boshlash": endi har bir
bo'lim uchun "qoladi / o'chadi" tugmasi — Xodimlar, Mahsulotlar, Magazinlar (mijozlar), Ombor
qoldig'i, Ichki chat (standart: xodimlar va mahsulotlar qoladi). Har bir bo'limda nechta yozuv borligi
ko'rinadi; tasdiq oynasida aynan nima o'chishi ro'yxati. Buyurtma, to'lov, kassa, qarz tarixi har
doim o'chadi; tozalayotgan admin, SMY, sozlamalar, narx ro'yxatlari, obuna, audit har doim qoladi.
Avval zaxira nusxa olinadi. Mahsulot o'chsa — kategoriya va qoldiq ham o'chadi; magazinlar qolsa —
qarzi 0, biriktirilgan agent (o'chgan bo'lsa) olib tashlanadi. Xodimlar yumshoq o'chiriladi
(audit tarixi saqlanadi). Testlar: `setup.integration.test.ts` (2 holat + FK yetim tekshiruvi),
`data-reset.test.tsx`.

## B112 — Kuryer ilovasida ikkinchi dizayn: "Yumshoq" (neumorfizm)

**Qilindi**
- SMY Control (S4/S5) dagi "Yumshoq" dizayn BARFF'ga ko'chirildi: `packages/ui/src/theme/design.ts`, `DesignToggle`, `styles/soft.css`, umumiy komponentlarga `ui-*` ilgak klasslar (ko'rinishga ta'sir qilmaydi).
- `design/tokens.css`: `:root[data-accent="violet"][data-design="soft"]` — yorug' va qorong'i bloklar (fon #ECEEF3 / #1C1E24, urg'u — SMY Control klassik qizili #E91E36, ikki tomonlama soyalar), kuryer maxsus sirtlari (maqsad kartasi, plitkalar, xarita chizig'i).
- Faqat kuryer ilovasi yoqadi: `initDesign()` + `index.html` dagi erta skript (kalit `barff-design`). Sozlamalar → Kuryer sozlamalari → **Dizayn: Klassik / Yumshoq**. Klassik — o'zgarishsiz (standart).
- Kuryer detallari: statistika plitkalari, bildirishnoma belgilari, olinadigan naqd bloki (botiq), o'qilmagan bildirishnoma foni.

**Tekshiruv:** lint, typecheck, test (shared 2606, ui 92, core 112, kuryer 24, diler 53, admin 53, ombor 15, portal 16, api 67), build — yashil. Size: kuryer 179.25 kB / 180 kB.

**Qoldi:** yo'q (mijoz tasdiqladi, serverga chiqarildi).

## B113 — "Yumshoq" dizayn barcha ilovalarda + SMY Control'dan yoqish/o'chirish

**Qilindi**
- `design/tokens.css`: yumshoq bloklar endi `:root[data-design="soft"]` — admin, agent (diler), ombor, kuryer uchun bir xil (SMY klassik qizili). Qolib ketgan binafsha detallar (fokus halqasi, tugma soyasi, maqsad chizig'i, chegara) qizilga o'tkazildi. Kompyuter menyusida tanlangan bo'lim — qizil fon, oq yozuv.
- Sozlamalar → Ko'rinish → **Dizayn: Klassik / Yumshoq** — barcha ilovalarning umumiy Sozlamalar sahifasida (kuryer bo'limidan ko'chirildi). Alohida bo'lak (`DesignRow`, lazy).
- Har ilovaning `index.html` da erta skript: tanlangan dizayn + SMY ruxsati birinchi chizishdan oldin.
- Detallar: KPI kartalari (`StatCard`) ikonka doirasi — yumshoq bo'rtiq, rangli belgi; ombor navbati plitkalari (Yig'ish/Tayyor/Kuryerda) — bo'rtiq, tanlangani botiq.
- SMY boshqaruvi: `ProjectConfig.designs` (`packages/shared/src/design-policy.ts`, SMY bilan bir xil fayl) — har ilova uchun `classic`/`soft` (kamida bittasi). Sync → `settings.design_policy` → `/license/status.designs` → ilova ruxsatni qurilmada saqlaydi (`barff-design-access`) va qo'llaydi (lazy `router/design-policy.ts`). Bittasi yoqilgan — shu dizayn majburiy, tanlov qatori yashiriladi; foydalanuvchi tanlovi o'chmaydi. Eski SMY `designs` yubormasa — hammasi yoqilgan.

**Tekshiruv:** lint, typecheck, test (shared 2606, ui 95, core 112, kuryer 24, diler 53, admin 53, ombor 15, portal 16, api 67 + `connector.integration` bazali 6), build — yashil. Size: diler 179.99, admin 179.41, ombor 178.25, kuryer 179.59 kB / 180 kB.

**Qoldi / ochiq:** diler boshlang'ich JS chegaraga juda yaqin (10 B qoldi) — keyingi ishlarda lazy-yuklashni ko'paytirish kerak.

## B114 — Agent: uchinchi dizayn "Klassik silliq"

**Qilindi**
- `data-design="soft-classic"`: yumshoq dizayn shakli (bo'rtiq/botiq sirtlar, ikki tomonlama soya, katta radius), lekin Agent ilovasining hozirgi klassik ranglari to'liq saqlanadi (binafsha urg'u, fon, "Bugungi reja" kartasi, rangli plitkalar). Tokenlar: `design/tokens.css` (B114 bloki, soyalar `color-mix` bilan fon rangidan); `soft.css` — shakl qoidalari ikkala yumshoq dizaynga, rang qoidalari faqat "Yumshoq"ga.
- Sozlamalar → Dizayn: Agentda uch variant (Klassik / Yumshoq / Klassik silliq), faqat SMY yoqqanlari ko'rinadi.
- Tanlov va SMY ruxsati endi ilova bo'yicha alohida saqlanadi (`barff-design:diler`, `barff-design-access:diler`) — bitta domendagi ilovalar bir-biriga ta'sir qilmaydi; eski `barff-design` kaliti o'qiladi.
- SMY: `designs.diler.softClassic` (standart — yoqilgan; boshqa ilovalarda — yo'q, `SOFT_CLASSIC_APPS`).

**Tekshiruv:** lint, typecheck, test (ui 98, core 112, ...), build — yashil. Size: diler 179.54, admin 178.95, ombor 177.77, kuryer 179.22 kB / 180 kB (yon menyu `Sidebar` endi lazy va faqat ≥ 768px da yuklanadi; dizayn ruxsati obuna bo'lagida qo'llanadi).

**Qoldi / ochiq:** diler boshlang'ich JS chegarada — keyingi ishlardan oldin lazy-yuklashni ko'paytirish kerak.

## B115 — Admin (telefon): "Ko'proq" o'rniga o'ng menyu paneli

**Qilindi**
- Pastki panel: Boshqaruv paneli, Buyurtmalar, Qarzlar, Yetkazish, **Analitika** (`definition.tabs`); "Ko'proq" olib tashlandi.
- Sarlavhada bildirishnomadan keyin uch chiziqcha tugmasi (turli uzunlikdagi chiziqlar, o'rtasi — asosiy rangda; faqat telefonda).
- `packages/core/src/router/MenuDrawer.tsx` (lazy): o'ng tomonda suzuvchi shisha panel, yuqori-o'ng burchakdan "oqib" ochiladi (clip-path + scale, qatorlar navbat bilan kiradi; `prefers-reduced-motion` da harakatsiz). Ichida: logo va ilova nomi, bo'lim qidiruvi, yig'iladigan guruhlar (Asosiy, Katalog, Odamlar, Moliya, Tizim), har bo'lim o'z rangli 3D ikonkasi bilan, hozirgi bo'lim belgisi, tungi rejim kaliti, profil kartasi (Sozlamalarga). Esc, fon yoki X bilan yopiladi; fokus panelga o'tadi.
- AppDefinition: `menuDrawer` bayrog'i. Matnlar `menu.*` (3 tilda).

**Tekshiruv:** lint, typecheck, test (admin 54 — yangi B115 testi), build — yashil. Size: diler 179.81, admin 179.24, ombor 178.11, kuryer 179.52 kB.

**Qoldi:** mijoz rasmlarni tasdiqlagach serverga chiqariladi.

## B116 — Yangi yil bezagi (SMY Control yoqadi)

**Qilindi**
- `setupControls.newYear` (`packages/shared/src/reset-key.ts`, standart — o'chiq): SMY Control sinxronlashda yuboradi, `/license/status` → `newYear`.
- `packages/core/src/festive/newYear.ts` — alohida bo'lak (faqat yoqilganda yuklanadi): qor yog'ishi (canvas, past zichlik, `prefers-reduced-motion` da yo'q, fon yorlig'ida to'xtaydi), logo ustida qor qalpog'i va yulduzchalar, tepadagi dumaloq tugmalar ustida qor, sarlavha pastida chiroqli gulchambar (sarlavha bo'lmasa — ekran tepasida), kuniga bir marta "Yangi 2027-yil muborak!" yorlig'i (uz/ўз/ru).
- Ilova DOM'iga tegmaydi: alohida `fixed` qatlam (`pointer-events: none`, z-45 — dialoglar ostida), har kadrda nishon o'lchamiga qarab joylashadi; ranglar `design/tokens.css` dagi `--ny-*` dan. Logo'ga `data-ny="logo"`.
- Xuddi shu fayldan Unutilmas Ta'm sahifalari uchun ham IIFE yig'iladi.

**Tekshiruv:** lint, typecheck, test (api'dagi `system.test.ts` RAM testi yuklama ostida bir marta yiqildi, alohida — yashil), build — yashil. Size: diler 179.91, admin 179.37, ombor 178.22, kuryer 179.64 kB.

## B117 — SMY Control o'zgarishlari tez yetib keladi

**Qilindi:** SMY bilan sinxronlash oralig'i 5 daqiqadan 1 daqiqaga (`SMY_SYNC_INTERVAL_MS`). Ilovalar obuna holatini (yangi yil bezagi, dizaynlar, menyu) har daqiqada va ilovaga qaytilganda tekshiradi (`LICENSE_POLL_MS`, `refetchOnWindowFocus`). Natija: SMY'dagi tugma ~1–2 daqiqada barcha ilovalarda ishlaydi (oldin 10 daqiqagacha).

**Eslatma:** Yangi yil bezagi SMY'da har loyiha uchun alohida — BARFF loyihasini tanlab yoqish kerak.

**Tekshiruv:** lint, typecheck, test (MySQL integratsiya bilan) — yashil.

## B118 — Admin ilovasida Konkurs bo'limi (SMY Control ruxsati bilan)
**Qilindi:**
- SMY Control → Konkurs → "Admin ilovasiga chiqarish" almashtirgichi (SMY S22) `setupControls.konkurs` ni yoqadi; BARFF uni sinxronlashda oladi (≈1 daqiqa).
- API: `GET /konkurs/status|participants|draws|photos/:id` — ADMIN/MANAGER/OWNER, obuna middleware orqasida. So'rov SMY'ga imzolangan (`POST /api/v1/connect/konkurs`, connect kaliti bilan HMAC), SMY esa konkurs serveriga faqat o'qish yo'llarini uzatadi. Ruxsat yo'q bo'lsa — 404 `KONKURS_OFF`. Javob Zod bilan tekshiriladi (Telegram ID kabi ortiqcha maydonlar tashlanadi); rasm faqat `image/*`.
- `license/status` ga `konkurs` (faqat ko'ra oladigan rollar uchun) — admin menyusida "Konkurs" shu bilan ko'rinadi/yashirinadi.
- Admin ilovasi: `Konkurs` sahifasi (lazy): holat kartalari, ishtirokchilar (qidiruv, holat filtri, sahifalar), rasm (Sheet, sessiya bilan), g'oliblar. 4 holat: skeleton, bo'sh, xato, ma'lumot.

**Qoldi / savol:** sahifa matnlari hozircha faqat o'zbek (lotin); rus/kirill tarjimasi keyingi bosqichda. Boshqaruv (to'xtatish, o'chirish, g'olib aniqlash) — faqat SMY Control'da.

**Tekshiruv:** lint, typecheck, test (MySQL integratsiya bilan), build, size — yashil.

## B119 — Konkurs sovg'alari (rasm qo'yish), g'olib aniqlash olib tashlandi

**Qilindi**
- `packages/shared/src/konkurs.ts`: `konkursPrize*` sxemalari, `KONKURS_EDIT_ROLES` (ADMIN, OWNER); draws sxemasi olib tashlandi.
- Connector `konkurs(path, actor, method, body)` — SMY orqali imzolangan POST/PUT/DELETE (SMY S23 faqat `/prizes` yo'llarini o'tkazadi).
- API: `GET /konkurs/prizes`, `GET /konkurs/prizes/:id/image` (AMO); `POST /konkurs/prizes`, `PUT|DELETE /konkurs/prizes/:id` (AO, bodyLimit 3 MB). `/konkurs/draws` olib tashlandi.
- Admin: `konkurs/Prizes.tsx` — sovg'alar kartasi (rasm, nom, izoh; qo'shish/tahrir/o'chirish, rasm brauzerda siqiladi). G'oliblar kartasi olib tashlandi.
- Konkurs serveri (K14): sovg'alar botda /start va «Sovg'alar» tugmasida rasm bilan ko'rinadi; Mini App'da "Tekshirish" animatsiyasi.

**Qoldi**
- Konkurs bazasidagi eski `draws` jadvali o'chirilmadi (ma'lumot saqlanadi, kod ishlatmaydi).

**Tekshiruv**
- lint, typecheck, test (connector + xavfsizlik matritsasi), build, size — yashil.

## B120 — SMY sozlamalari yangi versiyada qayta qo'llanadi (Konkurs menyusi chiqmasligi tuzatildi)

**Qilindi**
- Sabab: SMY'da "Admin ilovasiga chiqarish" B118 chiqishidan oldin yoqilgan; eski API `konkurs` maydonini tanimay tashlab yuborgan, `configVersion` esa saqlangan — yangi versiya sozlamani qayta olmagan.
- `smy.state.configAppliedBy` — sozlamalar qaysi ilova versiyasida qo'llangani. Versiya o'zgarsa (yangi deploy), SMY sozlamalari bir marta qayta qo'llanadi.
- Regression test: `connector.integration.test.ts` (B120).

**Qoldi** — yo'q.

**Tekshiruv** — lint, typecheck, test, build, size yashil.

## B121 — Admin ilovasida konkursni to'liq boshqarish

**Qilindi**
- API (ADMIN, OWNER; SMY S24 orqali imzolangan): `POST /konkurs/participants/:id/status` (tasdiqlash/shubhali/rad + sabab + botda xabar), `DELETE /konkurs/participants/:id?notify=1`, `GET|POST /konkurs/broadcasts`, `POST /konkurs/broadcasts/:id/stop`, `GET|PUT /konkurs/settings` (faqat nom, sanalar, bot matnlari, to'xtatish). Xavfsizlik matritsasi yangilandi.
- Admin: Konkurs sahifasi bo'limlarga ajratildi — Ishtirokchilar (rasm oynasida boshqaruv tugmalari), Sovg'alar, E'lon, Boshqaruv. E'lon va Boshqaruv — lazy bo'laklar.
- Bot tokeni, AI kaliti, saqlash kanali — faqat SMY Control'da (maxfiy).

**Qoldi** — ijtimoiy tarmoq obuna shartlari (K15, S25, B122).

**Tekshiruv** — lint, typecheck, test (connector + matritsa), build, size yashil.

## B122 — Konkurs: «Hammasi» filtrida «Ro'yxat olinmadi» xatosi tuzatildi

**Qilindi**
- Sabab: admin «Hammasi» tanlanganda API konkurs serveriga `status=` (bo'sh) yuborardi; konkurs serveri bo'sh holatni rad etib, ro'yxat ochilmasdi. Faol/Shubhali/Bekor ishlardi.
- `apps/api/src/modules/konkurs/routes.ts`: bo'sh `q` va `status` endi umuman yuborilmaydi.
- Konkurs serveri (K16) ham bo'sh qiymatni «hammasi» deb qabul qiladi — ikki tomonlama himoya.
- Regressiya testi: `connector.integration.test.ts` (B122).

**Qoldi**
- Yo'q.

**Tekshiruv**
- `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm size` — yashil.

## B123 — Konkurs: yumshoq tablar, to'xtatish olib tashlandi

**Qilindi**
- `apps/admin/src/konkurs/KonkursPage.tsx`: gorizontal suriladigan `Tabs` o'rniga teng bo'lakli segment tugmalar (grid, ikonka + yozuv, 56px balandlik) — barmoq bilan surilmaydi, yon/tepaga siljimaydi.
- Konkursni to'xtatish (`paused`, `pausedText`) admin ilovasidan olib tashlandi: UI (`Manage.tsx`) va `konkursAdminSettingsSchema` — API bu kalitlarni endi konkurs serveriga yubormaydi (faqat SMY Control'da qoladi).
- Test: `connector.integration.test.ts` — `paused` yuborilmaydi, yolg'iz `paused` — 400.

**Qoldi**
- Yo'q.

**Tekshiruv**
- `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm size` — yashil.

## B124 — Konkurs: butunlay o'chirish matni

**Qilindi**
- `apps/admin/src/konkurs/ParticipantActions.tsx`: o'chirish oynasi matni — raqam, rasm (Telegram kanaldan ham), ism va telefon o'chadi; odam botdan qaytadan ro'yxatdan o'ta oladi (konkurs serveri K21).

**Qoldi**
- Yo'q.

**Tekshiruv**
- `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm size` — yashil.
