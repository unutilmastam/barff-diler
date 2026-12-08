# Progress

| Bosqich | Holat | Sana | Izoh |
|---|---|---|---|
| Arxitektura | ✅ tayyor | 2026-12-08 | docs/, design/, ROADMAP.md |
| B01 | ✅ tayyor | 2026-12-08 | monorepo skeleti + CI |
| B02 | ⏳ kutilmoqda | | |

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

> 2026-12-08: B14 Jonli GPS kuzatuv qo'shildi (docs/11). B14 dan keyingi bosqichlar raqami bittaga surildi (jami 19).
> 2026-12-08: Telegram bot (docs/12) B15 ichiga qo'shildi — token Admin ilovasidan ulanadi. Bosqich raqamlari o'zgarmadi.
