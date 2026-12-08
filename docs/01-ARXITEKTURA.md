# 01 — Tizim arxitekturasi

## 1. Maqsad

BARFF sok mevali sharbatlar zavodi uchun **dilerlar buyurtma tizimi**: diler ilovadan buyurtma beradi → admin tekshirib tasdiqlaydi → ombor yig'ib "tayyor" deydi → admin kuryerga beradi → kuryer qabul qilib Yandex xarita orqali yetkazadi → diler butun jarayonni real vaqtda kuzatadi.

Bitta **PWA** (Progressive Web App) — Android, iPhone, iPad va kompyuterda brauzerdan ochiladi va "Bosh ekranga qo'shish" orqali haqiqiy ilova kabi o'rnatiladi. App Store / Play Market shart emas (keyinchalik Capacitor bilan o'rash mumkin — B16).

## 2. Umumiy sxema

```mermaid
flowchart LR
  subgraph Qurilmalar["Qurilmalar (PWA)"]
    D["Diler\nAndroid / iPhone"]
    A["Admin\nKompyuter / iPad"]
    W["Ombor\nPlanshet"]
    K["Kuryer\nTelefon"]
  end

  subgraph Hosting["hostmaster.uz — cPanel"]
    S["Statik SPA\npublic_html\n(diler.barff.uz)"]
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
    PAY["Click / Payme\n(B15)"]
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
```

## 3. Texnologiya steki

| Qatlam | Tanlov | Nega |
|---|---|---|
| Monorepo | **pnpm workspaces** + Turborepo | frontend va backend bitta sxemadan foydalanadi |
| Frontend | **React 19 + Vite + TypeScript** | tez build, statik fayl → cPanel'ga oddiy yuklanadi |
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
| Xarita | **Yandex Maps JS API v3** | O'zbekiston manzillari eng aniq |
| Til | **i18next** — `uz` (lotin), `uz-Cyrl`, `ru` | |
| PDF | **pdfmake** (brauzerda) | nakladnoy, hisob-faktura |
| Backend | **Node.js 20 + Fastify + TypeScript** | yengil — shared hostingda kam xotira |
| ORM | **Drizzle ORM + mysql2** | native binary yo'q (Prisma engine shared hostingda muammo) |
| Validatsiya | **Zod** (`fastify-type-provider-zod`) | |
| Auth | JWT access (15 daq) + refresh token (httpOnly cookie, 30 kun) + `bcryptjs` | |
| Push | **web-push** (VAPID) | Android + iOS 16.4+ (o'rnatilgan PWA) |
| Bundling | **esbuild** → bitta `server.js` | serverda `npm install` shart emas |
| Test | Vitest, Playwright (E2E) | |
| CI/CD | **GitHub Actions** → SSH/rsync → cPanel | telefondan ishlash uchun — push qilsang, o'zi deploy bo'ladi |

> **Nega AWS/VPS emas:** hosting hostmaster.uz cPanel. Bundan tashqari, O'zbekiston qonuni bo'yicha fuqarolarning shaxsiy ma'lumotlari O'zbekiston hududidagi serverlarda saqlanishi kerak — mahalliy hosting bu talabga mos.
> Agar keyinchalik yuklama oshsa, kod o'zgarmagan holda VPS'ga ko'chiriladi (Docker fayl B14 da tayyorlanadi).

## 4. Monorepo tuzilishi

```
barff-diler/
├── apps/
│   ├── web/                 # React PWA — barcha rollar bitta ilovada
│   │   ├── src/
│   │   │   ├── app/         # router, providerlar, layoutlar
│   │   │   ├── roles/
│   │   │   │   ├── dealer/      # diler ekranlari (lazy chunk)
│   │   │   │   ├── admin/       # admin ekranlari (lazy chunk)
│   │   │   │   ├── warehouse/   # ombor ekranlari (lazy chunk)
│   │   │   │   └── courier/     # kuryer ekranlari (lazy chunk)
│   │   │   ├── components/
│   │   │   │   ├── ui/          # Button, Card, Sheet, Dialog, Badge ...
│   │   │   │   ├── order/       # OrderCard, StatusTimeline, StatusBadge
│   │   │   │   ├── map/         # YandexMap, AddressPicker, NavigateButton
│   │   │   │   └── icons/       # BARFF SVG ikonkalar (SVGR)
│   │   │   ├── lib/             # api client, auth, format, push, i18n
│   │   │   └── styles/          # tokens.css importi
│   │   └── public/              # logo, manifest ikonkalari
│   └── api/                 # Fastify backend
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
│   └── shared/              # Zod sxemalar, turlar, order-machine, konstantalar, i18n kalitlari
├── design/                  # tokens.css, icons/, preview.html
├── assets/                  # BARFF logo va mahsulot rasmlari (manba)
├── docs/
└── .github/workflows/       # ci.yml, deploy.yml
```

**Nega bitta ilova:** bitta manzil, bitta o'rnatish, bitta yangilanish. Login qilgach foydalanuvchi o'z roli bo'limiga yo'naltiriladi. Har bir rol kodi alohida lazy chunk — kuryer telefoni admin kodini yuklab olmaydi.

## 5. Domen va marshrutlash

| Manzil | Nima |
|---|---|
| `https://diler.barff.uz/` | SPA (public_html/diler) |
| `https://diler.barff.uz/api/*` | Node.js ilova (cPanel "Setup Node.js App", Application URL = `/api`) |
| `https://diler.barff.uz/uploads/*` | himoyalangan fayllar — API orqali beriladi (to'g'ridan-to'g'ri emas) |

Bir xil domen → CORS kerak emas, cookie xavfsiz (`SameSite=Strict`).

Rol bo'yicha SPA marshrutlari: `/d/*` diler, `/a/*` admin, `/w/*` ombor, `/k/*` kuryer.

## 6. Real vaqt yangilanishi

Shared hostingda (Passenger) WebSocket ishonchsiz. Shuning uchun uch qatlamli yondashuv:

1. **Web Push** — holat o'zgarganda darhol bildirishnoma (ilova yopiq bo'lsa ham).
2. **Aqlli polling** — TanStack Query: faol ekranda 10 s, fonda to'xtaydi; `GET /api/sync?since=<cursor>` faqat o'zgarganlarni qaytaradi (yengil).
3. **Telegram bot** — admin va ombor guruhlariga xabar (zaxira kanal).

`packages/web/src/lib/realtime.ts` da abstraksiya: keyinchalik VPS'ga o'tilsa, faqat shu faylda SSE/WebSocket'ga almashtiriladi.

## 7. Yandex xarita integratsiyasi

| Joy | Nima qiladi |
|---|---|
| Diler — manzil qo'shish | Xaritada pin qo'yish + manzil qidirish (Geocoder), "Mening joylashuvim" tugmasi |
| Admin — buyurtma tekshirish | Manzil xaritada ko'rinadi, dilerning saqlangan nuqtasi bilan solishtiriladi |
| Admin — kuryerga berish | Tayyor buyurtmalar xaritada, kuryerlar ro'yxati yonida |
| Kuryer — qabul qilish | **Qabul qilish bosilishi bilan** Yandex Navigator avtomatik ochiladi |
| Diler — kuzatish | Kuryer yo'lda bo'lsa, oxirgi ma'lum joylashuv (ixtiyoriy, B12) |

Kuryer navigatsiyasi (`components/map/NavigateButton.tsx`):

```ts
// 1-urinish: Yandex Navigator ilovasi
yandexnavi://build_route_on_map?lat_to=${lat}&lon_to=${lon}
// 2-urinish (1.5 s ichida ilova ochilmasa): Yandex Maps ilova/veb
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

- Click / Payme onlayn to'lov (B15)
- 1C / Didox elektron hisob-faktura eksporti
- Capacitor bilan App Store / Play Market (B16)
- Marshrut optimallashtirish (bir kuryerga bir nechta buyurtma)
- Bo'sh tara (yashik) qaytarish hisobi
- Ko'p omborli tizim
