# 00 — v2: mijoz talabi bo'yicha qayta tuzilish (2026-12-08)

> **Ustunlik qoidasi:** boshqa hujjatlar shu fayl bilan zid kelsa, **shu fayl to'g'ri**. Eski hujjatlardagi "diler (mijoz) o'zi buyurtma beradi" jarayoni bekor qilindi.

## 1. Nima o'zgardi

| Oldin (v1) | Endi (v2) |
|---|---|
| Diler (do'kon egasi) o'zi ilovaga kirib buyurtma beradi — **Mijoz ilovasi** | Zavod xodimi — **Diler (savdo agenti)** telefon/planshet bilan magazinlarga boradi va buyurtmani o'zi oladi. Mijoz ilovasi **hozircha yo'q** (B21+ ixtiyoriy) |
| Buyurtma faqat admin tasdig'idan keyin omborga o'tadi | Buyurtma **bir vaqtda admin va omborga** keladi. Ombor admin tasdig'ini kutmasdan yig'ishni boshlashi mumkin |
| Kuryerni faqat admin biriktiradi | **Ombor ham** kuryerga bera oladi |
| Admin — jarayonning majburiy bo'g'ini | Admin — **to'liq nazorat**: hamma narsani ko'radi va xohlasa aralashadi. Band bo'lsa yoki ko'rmasa ham Diler → Ombor → Kuryer zanjiri o'zi ishlaydi |
| `dealers` — login qiladigan mijozlar | `shops` — **magazinlar** (login yo'q). Ularni Diler ro'yxatdan o'tkazadi va xaritaga saqlaydi |
| VENDOR — Admin ilovasi ichida bo'lim | **SMY ilovasi** — alohida 5-ilova, oylik to'lovlarni boshqarish uchun |
| — | **Chek** (ixtiyoriy): Diler buyurtma olganda va Kuryer yetkazgandan keyin |
| — | **Faoliyat hisoboti**: bugun kim nima ish bajardi |
| — | **SMY belgisi** har bir ilovada: kichik va xira |

## 2. 5 ta ilova

| # | Ilova | Bosh ekrandagi nomi | Manzil | Rol(lar) | Asosiy qurilma |
|---|---|---|---|---|---|
| 1 | **Admin** | BARFF Admin | `/admin/` | `ADMIN`, `MANAGER`, `ACCOUNTANT`, `OWNER` | kompyuter, iPad |
| 2 | **Diler** ⭐ asosiy | BARFF Diler | `/diler/` | `AGENT` | telefon, planshet |
| 3 | **Ombor** | BARFF Ombor | `/ombor/` | `WAREHOUSE` | planshet |
| 4 | **Kuryer** | BARFF Kuryer | `/kuryer/` | `COURIER` | telefon |
| 5 | **SMY** | SMY Control | `/smy/` | `VENDOR` | telefon |

- `apps/mijoz` → **`apps/diler`** deb qayta nomlanadi (B06).
- `apps/smy` — yangi ilova (B06 skelet, B07 to'liq).
- Portal (`/`) faqat 4 ta ilovani ko'rsatadi. SMY ilovasi portalda yo'q, manzili faqat ITcoDe'ga ma'lum.

## 3. Rollar (v2)

| Kod | Nomi (UI) | Izoh |
|---|---|---|
| `AGENT` | Diler | `DEALER` o'rniga. Magazinlardan buyurtma oladi, magazinlarni ro'yxatdan o'tkazadi |
| `ADMIN` | Admin | to'liq nazorat va hamma amallar |
| `MANAGER` | Menejer | admin, lekin sozlamalar va xodimlarsiz |
| `ACCOUNTANT` | Buxgalter | Moliya (docs/10) |
| `OWNER` | Direktor | faqat ko'rish |
| `WAREHOUSE` | Omborchi | tasdiqlash, yig'ish, tayyor, **kuryerga berish** |
| `COURIER` | Kuryer | yetkazish, chek |
| `VENDOR` | SMY | faqat obuna (docs/09), zavod ma'lumotlarini ko'rmaydi |

## 4. Yangi jarayon

```mermaid
flowchart LR
  D["DILER\nmagazinda: mahsulot tanlash →\nmagazin tanlash yoki yangi →\nOmborga yuborish"] -->|NEW| A["ADMIN\nko'radi, xohlasa\ntasdiqlaydi/tahrirlaydi"]
  D -->|NEW| O["OMBOR\nqabul qiladi va yig'adi\n(admin kutilmaydi)"]
  O -->|READY| O2["OMBOR yoki ADMIN\nkuryerga beradi"]
  O2 -->|ASSIGNED| K["KURYER\nqabul → Yandex → yetkazish\n→ chek (ixtiyoriy)"]
  D -.->|chek| M["Magazin egasi"]
  K -.->|chek| M
```

## 5. Holat mashinasi (v2) — `packages/shared/src/order-machine.ts`

```ts
export const TRANSITIONS = {
  NEW:        { CONFIRMED: ['ADMIN','MANAGER','WAREHOUSE'],
                PICKING:   ['WAREHOUSE'],              // "Qabul qilib yig'ish" — CONFIRMED avtomatik yoziladi
                REJECTED:  ['ADMIN','MANAGER'],
                CANCELLED: ['AGENT','ADMIN','MANAGER'] }, // AGENT — faqat o'z buyurtmasi
  CONFIRMED:  { PICKING: ['WAREHOUSE'], CANCELLED: ['ADMIN','MANAGER'] },
  PICKING:    { READY: ['WAREHOUSE'], PICK_ISSUE: ['WAREHOUSE'] },
  PICK_ISSUE: { PICKING: ['ADMIN','MANAGER','AGENT','WAREHOUSE'], CANCELLED: ['ADMIN','MANAGER'] },
  READY:      { ASSIGNED: ['ADMIN','MANAGER','WAREHOUSE'] },
  ASSIGNED:   { ASSIGNED: ['ADMIN','MANAGER','WAREHOUSE'], ACCEPTED: ['COURIER'], READY: ['ADMIN','MANAGER','WAREHOUSE'] },
  ACCEPTED:   { ON_THE_WAY: ['COURIER'] },
  ON_THE_WAY: { DELIVERED: ['COURIER'], FAILED: ['COURIER'] },
  FAILED:     { READY: ['ADMIN','MANAGER','WAREHOUSE'] },
} as const;
```

- **Sozlama** `require_admin_confirmation` (standart: `false`). `true` bo'lsa, `NEW → PICKING` va `NEW → CONFIRMED` faqat `ADMIN/MANAGER` uchun ochiq bo'ladi.
- `NEW → PICKING` (ombor) bitta tranzaksiyada ikki hodisa yozadi: `CONFIRMED` (actor = omborchi, `meta.auto=true`) va `PICKING`. Qoldiq shu paytda band qilinadi.
- **Admin har doim** istalgan faol buyurtmani tahrirlay oladi va majburiy holat tuzatishini qila oladi (sabab majburiy, audit yoziladi).
- `PICK_ISSUE → PICKING` ni **Diler** ham qila oladi: magazin egasi kamaytirilgan miqdorga rozi bo'lganda.

## 6. Ma'lumotlar bazasi o'zgarishlari (B06 migratsiyasi)

- `dealers` → **`shops`**:
  `id, public_id, name ("Mehrob market"), owner_full_name, owner_phone, extra_phone null, address_text ("Denov, Amir Temur ko'chasi, 11-uy"), address_components json, landmark, lat, lng, geo_precision enum(exact, number, near, range, street, other, manual), region, district, photo_file_id null, inn null, price_list_id, credit_limit, balance, status enum(ACTIVE, BLOCKED), created_by (AGENT), assigned_agent_id null, notes, last_order_at null, deleted_at`
  Indekslar: `(lat, lng)`, `owner_phone`, FULLTEXT `(name, owner_full_name)`.
- `addresses` — magazinning qo'shimcha manzillari uchun qoladi (`shop_id`). Asosiy manzil `shops` jadvalining o'zida.
- `dealer_members`, `dealer_applications` — o'chiriladi (B21+ da mijoz ilovasi bilan qaytishi mumkin).
- `orders`: `dealer_id` → `shop_id`; yangi ustunlar `agent_id`, `source enum(AGENT, ADMIN)`, `created_lat`, `created_lng`, `created_distance_m` (buyurtma magazindan qancha uzoqda rasmiylashtirilgani), `offline_created_at null` (offline olingan bo'lsa haqiqiy vaqt), `receipt_code char(10) unique` (ommaviy chek havolasi).
- `ledger_entries.dealer_id` → `shop_id`.
- `users.role`: `DEALER` → `AGENT`; `VENDOR` va `ACCOUNTANT` qo'shiladi.
- `settings`: `require_admin_confirmation`, `agent_can_see_all_shops` (standart va qaror: `true` — barcha dilerlar barcha magazinlarni ko'radi), `order_far_from_shop_m` (standart 300), `receipt_enabled_agent` / `receipt_enabled_courier`, `receipt_footer_text`.
- Yangi: `activity_log` (docs/15), `receipts` (docs/14).

## 7. Yangi hujjatlar
- `docs/13-DILER-ILOVASI.md` — asosiy ilova, eng batafsil
- `docs/14-CHEK.md` — Diler va Kuryer cheklari
- `docs/15-HISOBOT-SMY-TEZLIK.md` — "Kim nima qildi" hisoboti, SMY belgisi, tezlik talablari
- `docs/09` — VENDOR paneli endi **SMY ilovasida**

## 8. Eski hujjatlarda qanday o'qish kerak
- "Diler / mijoz buyurtma beradi" → **Diler (agent) magazin nomidan beradi**
- `/mijoz/...` → `/diler/...`, `DEALER` → `AGENT`, `dealers` → `shops`, "diler kartasi" (admin) → **magazin kartasi**
- "Mijozlar xaritasi" (docs/10 §B) → **Magazinlar xaritasi** (+ qaysi diler ro'yxatdan o'tkazgani filtri)
- Diler kuzatuvi (docs/11 §5) → buyurtmani olgan **Diler** o'z buyurtmalarida kuryerni jonli ko'radi. Magazin egasiga ommaviy kuzatuv havolasi chekdagi QR orqali beriladi (docs/14 §4).
