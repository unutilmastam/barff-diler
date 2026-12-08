# 02 — Buyurtma jarayoni va rollar

> **v2:** bu hujjatda "diler/mijoz o'zi buyurtma beradi" deb yozilgan joylar eskirgan. Diler — savdo agenti (`AGENT`), mijoz — magazin (`shops`, login yo'q). Zid kelsa `docs/00-V2-OZGARISHLAR.md` ustun.

## 1. Rollar

| Rol | Kod | Qurilma | Vazifasi |
|---|---|---|---|
| Diler | `DEALER` | telefon, planshet | katalog, savat, buyurtma, kuzatish, balans |
| Admin | `ADMIN` | kompyuter, iPad | tekshirish, tasdiqlash, kuryer biriktirish, hammasi |
| Menejer | `MANAGER` | kompyuter | adminning cheklangan varianti (sozlama, foydalanuvchi boshqaruvisiz) |
| Omborchi | `WAREHOUSE` | planshet | yig'ish ro'yxati, tayyor deb belgilash, qoldiq |
| Kuryer | `COURIER` | telefon | qabul qilish, navigatsiya, yetkazish, to'lov olish |
| Direktor | `OWNER` | har qanday | faqat ko'rish: hisobotlar, dashboard |
| Buxgalter | `ACCOUNTANT` | kompyuter | Moliya bo'limi: to'lovlar, kassa, xarajatlar, akt-sverka (docs/10) |
| Yetkazib beruvchi | `VENDOR` | har qanday | ITcoDe.Uz — faqat oylik obuna boshqaruvi (docs/09) |

Bitta foydalanuvchi — bitta rol. Diler kompaniyasida bir nechta xodim bo'lishi mumkin (`dealer_members`).

## 2. Buyurtma holatlari

| Kod | O'zbekcha | Rang tokeni | Kim o'zgartiradi |
|---|---|---|---|
| `NEW` | Yangi | `--st-new` (ko'k) | diler yaratadi |
| `CONFIRMED` | Tasdiqlandi | `--st-confirmed` (binafsha) | admin |
| `PICKING` | Yig'ilmoqda | `--st-picking` (sariq) | omborchi |
| `PICK_ISSUE` | Kamomad bor | `--st-issue` (to'q sariq) | omborchi |
| `READY` | Tayyor | `--st-ready` (zangori) | omborchi |
| `ASSIGNED` | Kuryerga berildi | `--st-assigned` (indigo) | admin |
| `ACCEPTED` | Kuryer qabul qildi | `--st-accepted` (moviy) | kuryer |
| `ON_THE_WAY` | Yo'lda | `--st-way` (BARFF yashil, pulsatsiya) | kuryer |
| `DELIVERED` | Yetkazildi | `--st-done` (yashil) | kuryer |
| `FAILED` | Yetkazilmadi | `--st-failed` (qizil) | kuryer |
| `REJECTED` | Rad etildi | `--st-rejected` (qizil) | admin |
| `CANCELLED` | Bekor qilindi | `--st-cancelled` (kulrang) | diler (faqat NEW) / admin |

## 3. Holat mashinasi

```mermaid
stateDiagram-v2
  [*] --> NEW: Diler buyurtma beradi
  NEW --> CONFIRMED: Admin tasdiqlaydi
  NEW --> REJECTED: Admin rad etadi (sabab majburiy)
  NEW --> CANCELLED: Diler bekor qiladi
  CONFIRMED --> PICKING: Omborchi "Yig'ishni boshlash"
  PICKING --> PICK_ISSUE: Mahsulot yetmaydi
  PICK_ISSUE --> PICKING: Admin miqdorni o'zgartirdi / diler rozi
  PICK_ISSUE --> CANCELLED: Admin bekor qildi
  PICKING --> READY: Omborchi "Tayyor"
  READY --> ASSIGNED: Admin kuryer tanlaydi
  ASSIGNED --> ASSIGNED: Admin kuryerni almashtiradi
  ASSIGNED --> ACCEPTED: Kuryer "Qabul qilish" → Yandex ochiladi
  ACCEPTED --> ON_THE_WAY: Kuryer yo'lga chiqdi
  ON_THE_WAY --> DELIVERED: Topshirildi + dalil
  ON_THE_WAY --> FAILED: Yetkazib bo'lmadi (sabab)
  FAILED --> READY: Admin qayta rejalashtiradi
  DELIVERED --> [*]
  REJECTED --> [*]
  CANCELLED --> [*]
```

`packages/shared/src/order-machine.ts`:

```ts
export const TRANSITIONS = {
  NEW:        { CONFIRMED: ['ADMIN','MANAGER'], REJECTED: ['ADMIN','MANAGER'], CANCELLED: ['DEALER','ADMIN'] },
  CONFIRMED:  { PICKING: ['WAREHOUSE'], CANCELLED: ['ADMIN'] },
  PICKING:    { READY: ['WAREHOUSE'], PICK_ISSUE: ['WAREHOUSE'] },
  PICK_ISSUE: { PICKING: ['ADMIN','MANAGER'], CANCELLED: ['ADMIN'] },
  READY:      { ASSIGNED: ['ADMIN','MANAGER'] },
  ASSIGNED:   { ASSIGNED: ['ADMIN','MANAGER'], ACCEPTED: ['COURIER'], READY: ['ADMIN','MANAGER'] },
  ACCEPTED:   { ON_THE_WAY: ['COURIER'] },
  ON_THE_WAY: { DELIVERED: ['COURIER'], FAILED: ['COURIER'] },
  FAILED:     { READY: ['ADMIN','MANAGER'] },
} as const;
// canTransition(from, to, role) → boolean
// Server har bir o'tishni shu bilan tekshiradi; frontend tugmalarni shu bilan chizadi.
```

Har bir o'tish **bitta tranzaksiyada**: `orders.status` yangilanadi + `order_events` ga yozuv (kim, qachon, eski → yangi, izoh, geolokatsiya) + bildirishnoma navbatga qo'yiladi.

## 4. Jarayon bosqichma-bosqich

### 4.1 Diler — buyurtma berish
1. Katalog: mahsulotlar kartochkada (rasm, ta'm rangi, hajm, yashikda nechta, **dilerning shaxsiy narxi**, qoldiq holati: "Bor / Kam / Yo'q").
2. Miqdor **yashik** bilan kiritiladi (`−  12  +`), pastda butilka soni avtomatik: `12 yashik = 144 dona`.
3. Savat (pastdan chiqadigan panel): jami summa, minimal buyurtma summasi tekshiruvi.
4. Rasmiylashtirish:
   - **Manzil** — saqlangan manzillardan tanlash yoki xaritada yangi nuqta
   - **Yetkazish sanasi va vaqt oralig'i** — `09:00–12:00`, `12:00–15:00`, `15:00–18:00` (admin sozlaydi)
   - **To'lov usuli** — Naqd (kuryerga) / Bank o'tkazmasi / Qarzga (limit doirasida) / Click-Payme (B21+)
   - Izoh (masalan: "darvoza orqa tomonda")
5. "Buyurtma berish" → `NEW`, raqam: `BRF-261208-0042`. Konfetti emas — nafis ✓ animatsiya.
6. "Qayta buyurtma" — eski buyurtmani bir bosishda savatga.

### 4.2 Admin — tekshirish
Buyurtma kartasida ko'rinadi:
- Diler: kompaniya nomi, mas'ul shaxs, telefon (bosib qo'ng'iroq), INN
- **Manzil xaritada** + matn + diler oldin shu manzilga buyurtma berganmi
- Tarkib, summa, **dilerning joriy qarzi va limiti** (limitdan oshsa qizil ogohlantirish)
- Qoldiq tekshiruvi: har bir qator yonida omborda bormi
- Harakatlar: **Tasdiqlash** / **Tahrirlash** (miqdor, vaqt) / **Rad etish** (sabab majburiy) / Qo'ng'iroq

Tasdiqlanganda mahsulot omborda **band qilinadi** (`stock.reserved += qty`).

### 4.3 Ombor — yig'ish
1. "Yig'ish navbati": tasdiqlangan buyurtmalar, yetkazish vaqti bo'yicha tartiblangan, eng shoshilinchi tepada.
2. "Boshlash" → `PICKING`. Yig'ish varag'i: har bir mahsulot katta shriftda, rasm, ombor joyi (javon), miqdor.
3. Har bir qatorni belgilaydi ✓ (yoki shtrix-kod skaner — B21+).
4. Yetmasa → qatorda "Kamomad" → haqiqiy miqdorni kiritadi → `PICK_ISSUE` → adminga xabar.
5. Hammasi ✓ → **"Tayyor"** → `READY`. Ixtiyoriy: tayyor yukning rasmi.
6. Nakladnoy (PDF) chop etish.

### 4.4 Admin — kuryerga berish
- "Tayyor" ustunida buyurtmalar + xaritada nuqtalar.
- Kuryerlar ro'yxati: holati (bo'sh / yo'lda / dam), bugungi yetkazishlar soni, mashina turi.
- Bir nechta buyurtmani bitta kuryerga biriktirish mumkin (reys).
- → `ASSIGNED`, kuryerga ovozli push.

### 4.5 Kuryer — qabul qilish va yetkazish
Kuryer kartada ko'radi:
- Qancha mahsulot (yashik/dona), hajm (taxminiy og'irlik)
- Manzil + masofa (taxminiy)
- **Yetkazish vaqti** (soat nechida) — kechikayotgan bo'lsa qizil
- **To'lov holati** — katta belgi:
  - 🟩 `TO'LANGAN` — pul olinmaydi
  - 🟧 `NAQD OLINADI: 3 450 000 so'm` — olinadigan summa
  - 🟦 `QARZGA` — imzo yetarli
- Diler telefoni (bir bosishda qo'ng'iroq)

Harakatlar:
1. **"Qabul qilish"** → `ACCEPTED` → **Yandex Navigator avtomatik ochiladi** manzilga.
2. "Yo'lga chiqdim" → `ON_THE_WAY` → dilerga push: "Buyurtmangiz yo'lda".
   (Sozlamada: qabul qilish = darhol yo'lga chiqish, bitta qadam.)
3. Manzilda **"Topshirdim"**:
   - Naqd bo'lsa: olingan summa kiritiladi (farq bo'lsa izoh majburiy)
   - Dalil: rasm (yuk joyida) va/yoki qabul qiluvchi imzosi (ekranda)
   - → `DELIVERED`, ombor bandligi chiqimga aylanadi.
4. Yetkazib bo'lmasa — **"Yetkazilmadi"** + sabab (yopiq, telefon ko'tarmadi, rad etdi, boshqa) → `FAILED`.
5. Kun oxirida: "Kassa" — kuryer qo'lidagi naqd pul jami, adminga topshirish.

### 4.6 Diler — kuzatish
"Buyurtmalarim" → buyurtma sahifasida **vertikal vaqt chizig'i** (timeline): har bir bosqich vaqti bilan, joriy bosqich pulsatsiya qiladi. Kuryer ismi, telefoni, "Yo'lda" bo'lsa taxminiy kelish vaqti.

## 5. Ruxsatlar matritsasi

| Amal | DEALER | ADMIN | MANAGER | WAREHOUSE | COURIER | OWNER |
|---|---|---|---|---|---|---|
| Katalog ko'rish | o'z narxi | ✓ | ✓ | ✓ (narxsiz) | — | ✓ |
| Buyurtma yaratish | ✓ | ✓ (diler nomidan) | ✓ | — | — | — |
| Buyurtmalarni ko'rish | faqat o'ziniki | hammasi | hammasi | CONFIRMED…READY | faqat o'ziga biriktirilgan | hammasi |
| Tasdiqlash / rad etish | — | ✓ | ✓ | — | — | — |
| Yig'ish / Tayyor | — | — | — | ✓ | — | — |
| Kuryer biriktirish | — | ✓ | ✓ | — | — | — |
| Yetkazish holati | — | ✓ (majburiy tuzatish, audit) | — | — | ✓ | — |
| Narx, mahsulot | — | ✓ | ✓ | — | — | — |
| Qoldiq (stock) | — | ✓ | ✓ | ✓ | — | ✓ |
| Foydalanuvchilar | — | ✓ | — | — | — | — |
| To'lov qayd etish | — | ✓ | ✓ | — | naqd olish | — |
| Hisobotlar | o'z hisoboti | ✓ | ✓ | ombor | o'z kassasi | ✓ |
| Sozlamalar, audit | — | ✓ | — | — | — | ko'rish |

## 6. Biznes qoidalari

- Minimal buyurtma summasi (sozlanadi, masalan 1 000 000 so'm).
- **Qarz limiti** (`dealers.credit_limit`): "Qarzga" usuli faqat `qarz + yangi summa ≤ limit` bo'lsa.
- Narx buyurtma paytida **muzlatiladi** (`order_items.unit_price`) — keyin narx o'zgarsa eski buyurtma o'zgarmaydi.
- Buyurtma kunlik qabul vaqti tugagach (masalan 17:00) yetkazish sanasi avtomatik ertangi kunga.
- `NEW` holatda 30 daqiqadan ortiq qolsa — adminga eslatma (cron).
- `ASSIGNED` da kuryer 15 daqiqa qabul qilmasa — adminga eslatma.
- Qoldiq manfiy bo'la olmaydi; band qilish tranzaksiya ichida `SELECT ... FOR UPDATE`.
