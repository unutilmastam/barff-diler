# 05 — Dizayn tizimi: "Fresh Premium"

Vizual namuna: **`design/preview.html`** (brauzerda oching, yorug'/qorong'i almashadi).
Tokenlar: **`design/tokens.css`** — yagona manba. Kodga rang/soya qiymati qattiq yozilmaydi.

## 1. G'oya

Sok mevali sharbat zavodi → **tazelik, tabiiylik, ishonch**.
- **Asos:** BARFF yashil (`#2EB66A`, logotip rangi) — barg, yangi meva, "tayyor / ruxsat".
- **Urg'u:** mahsulot ta'mlari ranglari — anor qizil, apelsin, olcha, shaftoli, olma yashil, multifrukt sariq. Faqat mahsulot kartasi, kategoriya chipi, grafik seriyalarida. Tugma va holatlarda emas.
- **Neytral:** biroz yashilga moyil iliq kulrang (`#F5F7F3`) — sovuq "ofis kulrangi" emas.
- **Qorong'i tema:** chuqur o'rmon-qora (`#070F0A`) — premium his, kechki ish uchun.

Ilhom manbalari: Uzum Market / Yandex Lavka ilovalarining tezligi + Linear / Stripe dashboard'larining nafisligi.

## 2. "Qimmat ilova" ko'rinishining qoidalari

1. **Qatlamli soyalar** — bitta qora soya emas, 2–3 qatlam, yashil tus bilan (`--shadow-md/lg/xl`). Asosiy tugmada rangli soya (`--shadow-primary`).
2. **Katta radius** — karta 20px, tugma 14px, telefon pastki panel 20px. Hammasi bir tizimda.
3. **Havo** — 4px panjara, kartalar ichida ≥ 16px, bo'limlar orasida 24–32px.
4. **Tipografiya kontrasti** — sarlavha `Manrope 800` qisiq harf oralig'i (`-0.02em`), matn `Inter 400/500`. Raqamlar `tabular-nums`.
5. **Mesh gradient fon** — `--grad-mesh`: yashil + apelsin + anor rangidagi juda och dog'lar. Sahifa "tirik" ko'rinadi.
6. **Shisha effekti** — pastki tab bar, yopishqoq sarlavha: `backdrop-filter: blur(18px)` + `--grad-glass`.
7. **Mikro-animatsiya** (Motion): tugma bosilganda `scale(0.97)`, karta paydo bo'lishida `y: 8 → 0, opacity`, holat o'zgarganda badge rangi silliq o'tadi, "Yo'lda" nuqtasi pulsatsiya qiladi. Davomiylik 120–360ms, `--ease-out`.
8. **Skeleton** — yuklanayotganda kulrang "porlovchi" bloklar (shimmer), hech qachon bo'sh oq ekran yoki aylanuvchi spinner yolg'iz emas.
9. **Bo'sh holat** — har birida maxsus SVG ikonka (64px, `--primary-soft` doira ichida) + bitta jumla + harakat tugmasi.
10. **Haptic** — Android'da muhim harakatlarda `navigator.vibrate(10)` (qabul qilish, tayyor).

## 3. Ikonkalar

- **Faqat SVG.** Uslub: 24×24, `stroke-width: 1.75`, `round` uchlar, `currentColor`.
- Umumiy: **lucide-react** (shu uslubda).
- BARFF maxsus to'plami — `design/icons/` (21 ta): `juice-bottle`, `juice-crate`, `delivery-truck`, `warehouse`, `pick-list`, `order-new`, `order-ready`, `order-timeline`, `route-navigate`, `map-pin-store`, `cash-collect`, `payment-paid`, `credit-debt`, `signature`, `proof-photo`, `time-slot`, `dealer-shop`, `stock-level`, `factory`, `courier`, `failed-delivery`.
- B02 da SVGR orqali `packages/ui/src/icons` ga React komponent sifatida aylantiriladi: `<Icon.JuiceCrate size={20} />`.
- O'lchamlar: 16 (matn ichida), 20 (tugma), 24 (tab bar), 28–32 (KPI), 48–64 (bo'sh holat).
- PWA ikonkalari — **har bir ilovaga alohida**: BARFF logo + ilova belgisi (Diler — butilka, Admin — doska, Ombor — yashik, Kuryer — yuk mashinasi) yashil gradient fonda. O'lchamlar: 192, 512, maskable 512, Apple 180, iPhone splash ekranlari (`docs/08`).

## 4. Komponentlar ro'yxati (`packages/ui` — 4 ilovada umumiy)

| Komponent | Variantlar / izoh |
|---|---|
| `Button` | primary, secondary, ghost, danger, success; sm 36 / md 44 / lg 56; `loading`, `iconLeft/Right` |
| `IconButton` | 44×44, `aria-label` majburiy |
| `Input`, `Textarea`, `PhoneInput` (+998 maska), `MoneyInput` (bo'sh joy bilan ajratish) | xato holati, yordamchi matn |
| `Select`, `Combobox` (diler qidirish) | Radix |
| `Stepper` | yashik miqdori, uzoq bosish → tez o'zgarish |
| `Chip`, `SegmentedControl` | filtr, vaqt oralig'i |
| `Card`, `StatCard` (KPI) | |
| `StatusBadge` | 12 holat, `packages/shared` dagi xaritadan |
| `PaymentBadge` | PAID / CASH / CREDIT |
| `Sheet` | telefonda pastdan chiqadi (drag bilan yopiladi), planshet/kompyuterda o'ngdan |
| `Dialog`, `ConfirmDialog` | xavfli amal tasdiqlash |
| `Toast` | Sonner uslubida, pastda (telefon) / yuqori o'ngda (kompyuter) |
| `Tabs`, `BottomTabBar`, `Sidebar` | |
| `DataTable` | TanStack Table: saralash, filtr, ustun tanlash; telefonda kartalarga aylanadi |
| `Timeline` | buyurtma bosqichlari |
| `EmptyState`, `ErrorState`, `Skeleton` | |
| `SwipeToConfirm` | kuryer "Qabul qilish", "Topshirdim" — tasodifiy bosishdan himoya |
| `SignaturePad` | canvas, SVG/PNG eksport |
| `PhotoCapture` | kamera, brauzerda siqish |
| `MapView`, `AddressPicker`, `NavigateButton` | Yandex |
| `Money` | `1 250 000 so'm`, qisqa: `84,6 mln` |

## 5. Moslashuvchan layout

| Qurilma | Kenglik | Navigatsiya | Joylashuv |
|---|---|---|---|
| Telefon | < 640 | pastki tab bar (4–5 ta) | bitta ustun, Sheet pastdan |
| Planshet portret | 640–1023 | chap ixcham rail (76px, faqat ikonka) | 2 ustun |
| Planshet albom / iPad | 1024–1279 | yig'iladigan sidebar | ro'yxat + tafsilot yonma-yon (master-detail) |
| Kompyuter | ≥ 1280 | to'liq sidebar 264px | Kanban, jadval, 3 ustun; `max-width: 1440px` |

- Diler va kuryer — **telefon birinchi**. Admin — **kompyuter birinchi**, lekin telefondan ham to'liq ishlaydi (Kanban → holat bo'yicha tablar).
- Ombor — **planshet birinchi**, katta shrift (16–26px), katta tugmalar (56px).
- iPhone: `viewport-fit=cover`, `env(safe-area-inset-*)`, `apple-mobile-web-app-capable`, status bar rangi.
- Android: `theme-color` tema bo'yicha o'zgaradi.

## 6. Shriftlar
`Inter` (400, 500, 600, 700) va `Manrope` (600, 700, 800) — **o'z serverimizda** (`@fontsource`), lotin + kirill. Google Fonts'ga bog'liq emas.

## 7. Grafiklar (admin hisobotlari)
Recharts. Seriyalar ranglari: mahsulot bo'yicha — ta'm rangi; boshqa hollarda `--brf-500, --juice-apelsin, --juice-granat, --info, --st-confirmed`. Grid chiziqlari `--border`, tooltip — `Card` uslubida.
