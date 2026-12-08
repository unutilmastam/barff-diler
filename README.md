# BARFF Diler — dilerlar buyurtma tizimi

Sok mevali sharbatlar zavodi **BARFF** uchun B2B buyurtma va yetkazish platformasi.

```
Diler magazinga boradi → mahsulot tanlaydi → magazinni tanlaydi (yoki yangi qo'shib xaritaga saqlaydi) → Omborga yuboradi
→ Ombor (admin kutmasdan) qabul qiladi, yig'adi, kuryerga beradi → Kuryer yetkazadi (+ chek)
                  ↑ Admin hammasini jonli ko'radi va xohlasa aralashadi ↑
```

- **5 ta PWA ilova**, bitta backendga ulangan: **BARFF Admin** · **BARFF Diler** (magazinlardan buyurtma oluvchi — asosiy) · **BARFF Ombor** · **BARFF Kuryer** · **SMY Control** (oylik to'lov boshqaruvi)
- Android, iPhone, iPad, kompyuter — brauzerdan ochiladi, bosh ekranga alohida ilova sifatida o'rnatiladi; iPhone'da to'liq ekran, haqiqiy ilova kabi.
- **Dizayn:** "Fresh Premium" — BARFF yashil + mahsulot ta'mlari ranglari, qatlamli soyalar, SVG ikonkalar, yorug'/qorong'i tema.

## Hujjatlar

| Fayl | Mazmuni |
|---|---|
| [`docs/00-V2-OZGARISHLAR.md`](docs/00-V2-OZGARISHLAR.md) | **v2 — mijoz talabi bo'yicha o'zgarishlar (ustun hujjat)** |
| [`CLAUDE.md`](CLAUDE.md) | Claude Code uchun qat'iy qoidalar |
| [`ROADMAP.md`](ROADMAP.md) | 20 bosqich + har biri uchun tayyor buyruq |
| [`docs/01-ARXITEKTURA.md`](docs/01-ARXITEKTURA.md) | Tizim sxemasi, stek, hosting, real vaqt, Yandex |
| [`docs/02-JARAYON-VA-ROLLAR.md`](docs/02-JARAYON-VA-ROLLAR.md) | Buyurtma holatlari, holat mashinasi, ruxsatlar |
| [`docs/03-MALUMOTLAR-BAZASI.md`](docs/03-MALUMOTLAR-BAZASI.md) | Jadvallar, ER diagramma, tranzaksiyalar |
| [`docs/04-API.md`](docs/04-API.md) | REST endpointlar |
| [`docs/05-DIZAYN-TIZIMI.md`](docs/05-DIZAYN-TIZIMI.md) | Ranglar, soyalar, ikonkalar, komponentlar, moslashuvchanlik |
| [`docs/06-EKRANLAR.md`](docs/06-EKRANLAR.md) | Har bir rol ekranlari |
| [`docs/07-XAVFSIZLIK-DEPLOY.md`](docs/07-XAVFSIZLIK-DEPLOY.md) | Xavfsizlik, cPanel, GitHub Actions |
| [`docs/08-PWA-IPHONE.md`](docs/08-PWA-IPHONE.md) | iPhone/iPad bosh ekranida mukammal ishlash talablari |
| [`docs/09-OBUNA-LITSENZIYA.md`](docs/09-OBUNA-LITSENZIYA.md) | Oylik obuna: muddat tugasa tizim to'xtaydi |
| [`docs/10-MOLIYA-VA-XARITA.md`](docs/10-MOLIYA-VA-XARITA.md) | To'liq Moliya bo'limi va Mijozlar xaritasi |
| [`docs/11-JONLI-KUZATUV-GPS.md`](docs/11-JONLI-KUZATUV-GPS.md) | Kuryerlarni jonli kuzatish: GPS qurilma + telefon |
| [`docs/12-TELEGRAM-BOT.md`](docs/12-TELEGRAM-BOT.md) | Telegram bot: admin ilovasidan token bilan ulanadi |
| [`docs/13-DILER-ILOVASI.md`](docs/13-DILER-ILOVASI.md) | **Diler ilovasi** — magazinlardan buyurtma olish (asosiy) |
| [`docs/14-CHEK.md`](docs/14-CHEK.md) | Cheklar: diler va kuryer |
| [`docs/15-HISOBOT-SMY-TEZLIK.md`](docs/15-HISOBOT-SMY-TEZLIK.md) | Faoliyat hisoboti, SMY belgisi, tezlik |
| [`design/preview.html`](design/preview.html) | **Vizual namuna** — brauzerda oching |
| [`design/tokens.css`](design/tokens.css) | Dizayn tokenlari |
| [`design/icons/`](design/icons) | BARFF maxsus SVG ikonkalari (21 ta) |

## Stek
React 19 · Vite · TypeScript · Tailwind v4 · Radix · Motion · TanStack Router/Query · Fastify · Drizzle ORM · MySQL · Web Push · Telegram Bot · Yandex Maps · GitHub Actions → hostmaster.uz cPanel

## Claude Code bilan ishlash
1. `ROADMAP.md` dan `B01` buyrug'ini nusxalab Claude Code'ga yuboring.
2. GitHub Actions yashil bo'lgach — `B02`, va hokazo.
3. Har bosqich natijasi: `docs/PROGRESS.md`, ochiq savollar: `docs/SAVOLLAR.md`.

Dizayn namunasini yangilash: `python3 design/build-preview.py` (`preview.src.html` → `preview.html`).

---
ITcoDe.Uz · SMY TECHNOLOGY
