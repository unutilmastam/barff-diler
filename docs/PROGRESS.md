# Progress

| Bosqich | Holat | Sana | Izoh |
|---|---|---|---|
| Arxitektura | ✅ tayyor | 2026-12-08 | docs/, design/, ROADMAP.md |
| B01 | ✅ tayyor | 2026-12-08 | monorepo skeleti + CI |
| B02 | ✅ tayyor | 2026-12-08 | dizayn tizimi, UI komponentlar, /admin/dev/ui |
| B03 | ⏳ kutilmoqda | | |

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
- PWA ikonkalari (PNG, `@vite-pwa/assets-generator`) va iOS splash — B16 (hozir manifestda `icons: []`).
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
