# 01 — Tizim arxitekturasi

## 1. Maqsad

BARFF sok mevali sharbatlar zavodi uchun **dilerlar buyurtma tizimi**: diler ilovadan buyurtma beradi → admin tekshirib tasdiqlaydi → ombor yig'ib "tayyor" deydi → admin kuryerga beradi → kuryer qabul qilib Yandex xarita orqali yetkazadi → diler butun jarayonni real vaqtda kuzatadi.

**5 ta alohida PWA ilova**, bitta umumiy backend va bazaga ulangan (v2 — `docs/00-V2-OZGARISHLAR.md`):

| Ilova | Bosh ekrandagi nomi | Manzil | Kim uchun | Asosiy qurilma |
|---|---|---|---|---|
| **Admin** | BARFF Admin | `diler.barff.uz/admin/` | admin, menejer, buxgalter, direktor — to'liq nazorat | kompyuter, iPad |
| **Diler** ⭐ | BARFF Diler | `diler.barff.uz/diler/` | savdo agentlari — magazinlardan buyurtma oladi | telefon, planshet |
| **Ombor** | BARFF Ombor | `diler.barff.uz/ombor/` | omborchilar — qabul, yig'ish, kuryerga berish | planshet |
| **Kuryer** | BARFF Kuryer | `diler.barff.uz/kuryer/` | kuryerlar | telefon |
| **SMY** | SMY Control | `diler.barff.uz/smy/` | ITcoDe (VENDOR) — oylik to'lov | telefon |

Har birining o'z ikonkasi, nomi, manifesti, service worker'i va kirish sahifasi bor — telefonda alohida ilova bo'lib turadi. Hammasi bitta API orqali real vaqtda bog'langan: diler magazinda buyurtma olsa — bir vaqtda Admin'da va Ombor'da paydo bo'ladi; ombor (admin kutmasdan) yig'ib kuryerga beradi; kuryer harakati — Diler ilovasida va magazin egasining chek havolasida; Admin hammasini ko'radi va xohlasa aralashadi.

Brauzerdan ochiladi va "Bosh ekranga qo'shish" orqali haqiqiy ilova kabi o'rnatiladi; iPhone'dagi talablar — `docs/08-PWA-IPHONE.md`. App Store / Play Market shart emas (keyinchalik Capacitor — B20+).

## 2. Umumiy sxema

```mermaid
flowchart LR
  subgraph Qurilmalar["5 ta PWA ilova"]
    D["BARFF Diler (agent)\n/diler/\niPhone / Android"]
    A["BARFF Admin\n/admin/\nKompyuter / iPad"]
    W["BARFF Ombor\n/ombor/\nPlanshet"]
    K["BARFF Kuryer\n/kuryer/\nTelefon"]
    V["SMY Control\n/smy/\nITcoDe"]
  end

  subgraph Hosting["hostmaster.uz — cPanel"]
    S["4 ta statik PWA\npublic_html/diler\n/mijoz /admin /ombor /kuryer"]
    API["Node.js API\nFastify — /api\n(Passenger)"]
    DB[("MySQL / MariaDB")]
    F["/uploads\nrasm, imzo, PDF"]
    CR["cPanel Cron\nhar daqiqa"]
  end

  subgraph Tashqi["Tashqi xizmatlar"]
    YM["Yandex Maps JS API\n+ Yandex Navigator"]
    WP["Web Push\n(FCM / APNs)"]
    TG["Telegram Bot API"]
    SMS["Eskiz.uz SMS\n(ixtiyoriy)"]
    PAY["Click / Payme\n(B21+)"]
    GPS["Mashina GPS qurilmasi\nESP32 + 4G → HTTPS\n(yoki OsmAnd / Traccar)"]
  end

  D & A & W & K -->|HTTPS| S
  D & A & W & K -->|REST JSON| API
  API --> DB
  API --> F
  CR --> API
  API --> WP
  API --> TG
  API --> SMS
  API <--> PAY
  D & K --> YM
  GPS -->|har 10 s| API
```

## 3. Texnologiya steki

| Qatlam | Tanlov | Nega |
|---|---|---|
| Monorepo | **pnpm workspaces** + Turborepo | frontend va backend bitta sxemadan foydalanadi |
| Frontend | **React 19 + Vite + TypeScript** — 4 ta ilova | tez build, statik fayl → cPanel'ga oddiy yuklanadi |
| Stil | **Tailwind CSS v4** + `design/tokens.css` | tokenlar bitta joyda |
| UI primitivlar | **Radix UI** (shadcn/ui uslubida, o'zimizniki) | kirish imkoniyati tayyor, dizayn to'liq bizniki |
| Animatsiya | **Motion** (framer-motion) | sahifa o'tishlari, holat o'zgarishi animatsiyasi |
| Router | **TanStack Router** | tip-xavfsiz marshrutlar, lazy yuklash |
| Server holati | **TanStack Query** | kesh, polling, optimistik yangilash |
| Lokal holat | **Zustand** (savat, sozlamalar) | yengil |
| Forma | **React Hook Form + Zod** | sxema `packages/shared` dan |
| PWA | **vite-plugin-pwa** (Workbox) | offline, o'rnatish, push |
| Ikonkalar | **lucide-react** + `design/icons/*.svg` (SVGR) | faqat SVG |
| Grafiklar | **Recharts** | admin hisobotlari |
| Xarita | **Yandex Maps JS API v3** (`ymaps3`) + Geocoder HTTP API | O'zbekiston manzillari eng aniq; o'zbekcha manzil formati — docs/13 §7 |
| Til | **i18next** — `uz` (lotin), `uz-Cyrl`, `ru` | |
| PDF | **pdfmake** (brauzerda) | nakladnoy, hisob-faktura |
| Backend | **Node.js 20 + Fastify + TypeScript** | yengil — shared hostingda kam xotira |
| ORM | **Drizzle ORM + mysql2** | native binary yo'q (Prisma engine shared hostingda muammo) |
| Validatsiya | **Zod** (`fastify-type-provider-zod`) | |
| Auth | JWT access (15 daq) + refresh token (httpOnly cookie, 30 kun) + `bcryptjs` | |
| Push | **web-push** (VAPID) | Android + iOS 16.4+ (o'rnatilgan PWA) |
| Bundling | **esbuild** → bitta `server.js` | serverda `npm install` shart emas |
| Test | Vitest, Playwright (E2E) | |
| CI/CD | **GitHub Actions** → `deploy` branchi → cPanel Cron (`server-pull.sh`) | telefondan ishlash uchun — push qilsang, o'zi deploy bo'ladi; SSH kerak emas |

> **Nega AWS/VPS emas:** hosting hostmaster.uz cPanel. Bundan tashqari, O'zbekiston qonuni bo'yicha fuqarolarning shaxsiy ma'lumotlari O'zbekiston hududidagi serverlarda saqlanishi kerak — mahalliy hosting bu talabga mos.
> Agar keyinchalik yuklama oshsa, kod o'zgarmagan holda VPS'ga ko'chiriladi (Docker fayl — B21+).

## 4. Monorepo tuzilishi

```
barff-diler/
├── apps/
│   ├── diler/               # PWA "BARFF Diler" (agent) → /diler/   ⭐ asosiy
│   ├── admin/               # PWA "BARFF Admin"  → /admin/
│   ├── ombor/               # PWA "BARFF Ombor"  → /ombor/
│   ├── kuryer/              # PWA "BARFF Kuryer" → /kuryer/
│   ├── smy/                 # PWA "SMY Control" → /smy/ (faqat VENDOR)
│   │   (har birida: src/routes, src/screens, public/ — o'z ikonkalari va manifesti,
│   │    vite.config.ts — base: '/<ilova>/', vite-plugin-pwa scope: '/<ilova>/')
│   ├── portal/              # diler.barff.uz/ — kichik sahifa: 4 ilovaga havola + /apply ariza
│   └── api/                 # Fastify backend → /api
│       └── src/
│           ├── modules/
│           │   ├── auth/  users/  dealers/  addresses/
│           │   ├── products/  prices/  stock/
│           │   ├── orders/  picking/  delivery/
│           │   ├── payments/  notifications/  reports/
│           │   └── files/  audit/  settings/
│           ├── db/              # drizzle schema, migratsiyalar, seed
│           ├── plugins/         # auth, rbac, rate-limit, error handler
│           └── server.ts
├── packages/
│   ├── shared/              # Zod sxemalar, turlar, order-machine, konstantalar
│   ├── ui/                  # dizayn tizimi: tokens, komponentlar, BARFF SVG ikonkalar, layoutlar
│   └── core/                # api client, auth, realtime (sync), push, i18n, PWA/iOS yordamchilari, Yandex
├── design/                  # tokens.css, icons/, preview.html
├── assets/                  # BARFF logo va mahsulot rasmlari (manba)
├── docs/
└── .github/workflows/       # ci.yml, release.yml (deploy branchi), deploy.yml (ixtiyoriy SSH)
```

**Nega 4 ta alohida ilova:** har bir xodim telefonida faqat o'z ilovasi — o'z ikonkasi va nomi bilan. Kuryer telefoniga admin kodi tushmaydi, yengil va tez. Dizayn, komponentlar va mantiq `packages/` da umumiy — bir marta yoziladi, 4 joyda ishlaydi.
Har bir ilova faqat o'z rollarini kiritadi (masalan Kuryer ilovasiga diler login qilsa — "Bu ilova kuryerlar uchun" va to'g'ri ilovaga havola).

## 5. Domen va marshrutlash

| Manzil | Nima |
|---|---|
| `https://diler.barff.uz/` | portal — 4 ilovaga kirish sahifasi |
| `https://diler.barff.uz/diler/` | Diler (agent) PWA |
| `https://diler.barff.uz/smy/` | SMY Control PWA (portalda ko'rinmaydi) |
| `https://diler.barff.uz/c/<kod>` | ommaviy chek + kuryer kuzatuvi (docs/14) |
| `https://diler.barff.uz/admin/` | Admin PWA |
| `https://diler.barff.uz/ombor/` | Ombor PWA |
| `https://diler.barff.uz/kuryer/` | Kuryer PWA |
| `https://diler.barff.uz/api/*` | Node.js ilova (cPanel "Setup Node.js App", Application URL = `/api`) |
| `https://diler.barff.uz/uploads/*` | himoyalangan fayllar — API orqali beriladi (to'g'ridan-to'g'ri emas) |

Bir xil domen → CORS kerak emas, cookie xavfsiz (`SameSite=Strict`). Har bir ilovaning service worker'i faqat o'z papkasini boshqaradi (scope), bir-biriga xalaqit bermaydi.

## 6. Real vaqt yangilanishi

Shared hostingda (Passenger) WebSocket ishonchsiz. Shuning uchun uch qatlamli yondashuv:

1. **Web Push** — holat o'zgarganda darhol bildirishnoma (ilova yopiq bo'lsa ham).
2. **Aqlli polling** — TanStack Query: faol ekranda 10 s, fonda to'xtaydi; `GET /api/sync?since=<cursor>` faqat o'zgarganlarni qaytaradi (yengil).
3. **Telegram bot** — admin va ombor guruhlariga xabar (zaxira kanal).

`packages/core/src/realtime.ts` da abstraksiya: keyinchalik VPS'ga o'tilsa, faqat shu faylda SSE/WebSocket'ga almashtiriladi.

## 7. Yandex xarita integratsiyasi

| Joy | Nima qiladi |
|---|---|
| Diler — manzil qo'shish | Xaritada pin qo'yish + manzil qidirish (Geocoder), "Mening joylashuvim" tugmasi |
| Admin — buyurtma tekshirish | Manzil xaritada ko'rinadi, dilerning saqlangan nuqtasi bilan solishtiriladi |
| Admin — kuryerga berish | Tayyor buyurtmalar xaritada, kuryerlar ro'yxati yonida |
| Kuryer — qabul qilish | **Qabul qilish bosilishi bilan** Yandex Navigator avtomatik ochiladi |
| Diler — kuzatish | Kuryer yo'lda bo'lsa — jonli xarita, masofa, ETA, "yetib keldi" (docs/11, B15) |
| Admin — jonli kuzatuv | Barcha kuryerlar jonli, iz, tarix pleyeri (docs/11, B15) |

Kuryer navigatsiyasi (`packages/ui/src/map/NavigateButton.tsx`):

```ts
// 1-urinish: Yandex Navigator ilovasi
yandexnavi://build_route_on_map?lat_to=${lat}&lon_to=${lon}
// 2-urinish (1.5 s ichida ilova ochilmasa): Agent/Kuryer — o'rnatish oynasi (B26, R20);
// faqat admin ilovasida — Yandex Maps veb
https://yandex.uz/maps/?rtext=~${lat},${lon}&rtt=auto
```

Ochilish foydalanuvchi bosishi ichida bo'ladi (brauzer bloklamasligi uchun). Sozlamada kuryer "Navigator / Yandex Maps / Google Maps" ni tanlay oladi.

> Yandex Maps JS API kaliti kerak (developer.tech.yandex.ru). Tijorat foydalanish shartlarini BARFF tekshirishi kerak — `SAVOLLAR.md`.

## 8. Bildirishnomalar matritsasi

| Hodisa | Diler | Admin | Ombor | Kuryer |
|---|---|---|---|---|
| Yangi buyurtma | — | Push + TG | — | — |
| Tasdiqlandi / rad etildi | Push | — | — | — |
| Ombor topshirig'i | — | — | Push + TG | — |
| Kamomad (mahsulot yetmaydi) | — | Push + TG | — | — |
| Tayyor | Push | Push | — | — |
| Kuryerga biriktirildi | Push | — | — | Push (ovozli) |
| Yo'lda | Push | — | — | — |
| Yetkazildi | Push | Push | — | — |
| Yetkazilmadi | Push | Push + TG | — | — |
| Qarz limiti oshdi | Push | Push | — | — |

## 9. Kengayish nuqtalari (keyingi bosqichlar)

- Click / Payme onlayn to'lov
- 1C / Didox elektron hisob-faktura eksporti
- Capacitor bilan App Store / Play Market
- Marshrut optimallashtirish (bir kuryerga bir nechta buyurtma)
- Bo'sh tara (yashik) qaytarish hisobi
- Ko'p omborli tizim
