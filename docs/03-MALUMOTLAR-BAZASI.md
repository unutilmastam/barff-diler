# 03 — Ma'lumotlar bazasi (MySQL 8 / MariaDB 10.6+, Drizzle ORM)

> **v2:** bu hujjatda "diler/mijoz o'zi buyurtma beradi" deb yozilgan joylar eskirgan. Diler — savdo agenti (`AGENT`), mijoz — magazin (`shops`, login yo'q). Zid kelsa `docs/00-V2-OZGARISHLAR.md` ustun.

Umumiy qoidalar:
- Kalit: `id BIGINT UNSIGNED AUTO_INCREMENT`; tashqariga ko'rinadigan joyda `public_id CHAR(26)` (ULID).
- Har bir jadvalda `created_at`, `updated_at` (UTC, `DATETIME(3)`).
- Pul: `BIGINT` (so'm). Miqdor: `INT`.
- O'chirish — "yumshoq" (`deleted_at`) — buyurtma, mahsulot, diler uchun.
- Kodlash: `utf8mb4_unicode_ci`.

## ER diagramma

```mermaid
erDiagram
  users ||--o| dealer_members : "diler xodimi"
  dealers ||--|{ dealer_members : ""
  dealers ||--|{ addresses : ""
  dealers ||--o{ orders : ""
  dealers }o--|| price_lists : "narx turi"
  price_lists ||--|{ price_list_items : ""
  products ||--|{ price_list_items : ""
  categories ||--|{ products : ""
  products ||--|| stock : ""
  products ||--o{ stock_movements : ""
  orders ||--|{ order_items : ""
  products ||--o{ order_items : ""
  orders ||--|{ order_events : ""
  orders ||--o{ order_files : ""
  orders }o--o| delivery_trips : ""
  users ||--o{ delivery_trips : "kuryer"
  dealers ||--o{ ledger_entries : ""
  orders ||--o{ ledger_entries : ""
  users ||--o{ push_subscriptions : ""
  users ||--o{ audit_logs : ""
```

## Jadvallar

### users
| ustun | tur | izoh |
|---|---|---|
| id | bigint PK | |
| public_id | char(26) unique | |
| phone | varchar(16) unique | `+998901234567` — login |
| password_hash | varchar(72) | bcryptjs, cost 11 |
| full_name | varchar(120) | |
| role | enum(`DEALER`,`ADMIN`,`MANAGER`,`WAREHOUSE`,`COURIER`,`OWNER`) | |
| avatar_url | varchar(255) null | |
| locale | enum(`uz`,`uz-Cyrl`,`ru`) default `uz` | |
| telegram_chat_id | bigint null | |
| is_active | bool | |
| must_change_password | bool default false | admin parolni tiklasa — birinchi kirishda almashtirish majburiy (docs/07), B04 |
| last_seen_at | datetime null | |
| vehicle | varchar(60) null | kuryer: "Damas 01 A 123 BC" |
| courier_status | enum(`FREE`,`BUSY`,`OFF`) null | |

### refresh_tokens
`id, user_id, token_hash (sha256), user_agent, ip, expires_at, revoked_at`

### dealers
| ustun | tur | izoh |
|---|---|---|
| id, public_id | | |
| company_name | varchar(160) | "Denov Savdo MChJ" |
| inn | varchar(14) null | STIR |
| contact_name, contact_phone | | |
| region, district | varchar | viloyat / tuman |
| price_list_id | FK | narx turi |
| credit_limit | bigint default 0 | qarz limiti |
| balance | bigint default 0 | `ledger_entries` dan hisoblanadi, kesh; manfiy = qarz |
| min_order_amount | bigint null | null → umumiy sozlama |
| status | enum(`PENDING`,`ACTIVE`,`BLOCKED`) | ariza → admin tasdiqlaydi |
| notes | text null | ichki izoh (diler ko'rmaydi) |

### dealer_members
`dealer_id, user_id (unique), is_owner`

### addresses
| ustun | tur |
|---|---|
| id, dealer_id | |
| label | varchar(60) — "Asosiy do'kon" |
| address_text | varchar(255) |
| landmark | varchar(160) null — mo'ljal |
| lat, lng | decimal(9,6) |
| contact_name, contact_phone | null |
| is_default | bool |

### categories
`id, slug, name_uz, name_ru, sort, icon (svg nomi)`

### products
| ustun | tur | izoh |
|---|---|---|
| id, public_id, slug | | `granat-1l` |
| category_id | FK | |
| name_uz, name_uz_cyrl, name_ru | | |
| flavor | varchar(40) | `granat`, `apelsin` ... → rang tokeni |
| volume_ml | int | 350, 1000 |
| pack_size | int | yashikda nechta (masalan 12) |
| pack_weight_g | int null | logistika uchun |
| sku, barcode | varchar null | |
| image_url | varchar | |
| shelf_life_days | int null | |
| is_active | bool | |
| sort | int | |
| is_mock | bool | seed ma'lumot belgisi |

### price_lists / price_list_items
`price_lists: id, name ("Ulgurji", "VIP", "Chakana"), is_default`
`price_list_items: price_list_id, product_id, pack_price (bigint) — 1 yashik narxi` — unique(price_list_id, product_id)

### stock
`product_id (PK), on_hand INT (yashik), reserved INT, min_level INT (kam qolganda ogohlantirish), location varchar(20) — javon "A-03"`
`available = on_hand - reserved` (hisoblanadi)

### stock_movements
`id, product_id, type enum(IN, OUT, RESERVE, UNRESERVE, ADJUST, RETURN), qty (+/−), order_id null, user_id, note, created_at`

### orders
| ustun | tur | izoh |
|---|---|---|
| id, public_id | | |
| number | varchar(20) unique | `BRF-261208-0042` |
| dealer_id | FK | |
| created_by | FK users | |
| status | enum (02-hujjat §2) | indeks |
| address_id | FK | |
| address_snapshot | json | matn + lat/lng — manzil keyin o'zgarsa ham saqlanadi |
| delivery_date | date | |
| delivery_slot | varchar(11) | `09:00-12:00` |
| payment_method | enum(`CASH`,`TRANSFER`,`CREDIT`,`ONLINE`) | |
| payment_status | enum(`UNPAID`,`PARTIAL`,`PAID`) | |
| subtotal, discount, total | bigint | |
| paid_amount | bigint default 0 | |
| comment | varchar(500) null | diler izohi |
| admin_note | varchar(500) null | ichki |
| reject_reason | varchar(255) null | |
| courier_id | FK users null | |
| trip_id | FK null | |
| confirmed_at, ready_at, assigned_at, accepted_at, departed_at, delivered_at | datetime null | tezkor hisobot uchun |
| cash_collected | bigint null | kuryer kiritgan |
| version | int | optimistik bloklash |

Indekslar: `(status, delivery_date)`, `(dealer_id, created_at)`, `(courier_id, status)`.

### order_items
`id, order_id, product_id, product_snapshot json (nom, rasm, hajm), qty_packs INT, pack_size INT, unit_price BIGINT (1 yashik), line_total BIGINT, picked_qty INT null, pick_note varchar null`

### order_events
`id, order_id, from_status, to_status, actor_id, actor_role, note, lat, lng, meta json, created_at` — **o'zgarmas jurnal**, UPDATE/DELETE yo'q.

### order_files
`id, order_id, kind enum(PROOF_PHOTO, SIGNATURE, PACKED_PHOTO, INVOICE_PDF), path, uploaded_by, created_at`

### delivery_trips (reys)
`id, public_id (ULID, B13), courier_id, date, status enum(PLANNED, ACTIVE, DONE), started_at, finished_at, cash_total bigint, cash_handed_over bool, handed_over_at`

### ledger_entries (diler hisob-kitobi)
`id, dealer_id, order_id null, type enum(ORDER_DEBIT, PAYMENT_CASH, PAYMENT_TRANSFER, PAYMENT_ONLINE, ADJUSTMENT, REFUND), amount bigint (+ to'lov / − qarz), note, created_by, created_at`
Diler balansi = `SUM(amount)`. `dealers.balance` — shu yig'indining keshi, bitta tranzaksiyada yangilanadi.

### push_subscriptions
`id, user_id, endpoint (unique), p256dh, auth, user_agent, created_at, last_used_at`

### notifications
`id, user_id, type, title, body, order_id null, read_at null, created_at` — ilova ichidagi qo'ng'iroqcha ro'yxati.

### settings (kalit-qiymat)
`key varchar(60) PK, value json` — `min_order_amount`, `delivery_slots`, `order_cutoff_time`, `company_requisites`, `telegram_admin_chat`, `working_days` ...

### audit_logs
`id, user_id, action, entity, entity_id, before json, after json, ip, created_at` — admin amallari (narx, limit, rol o'zgarishi, majburiy holat tuzatish).

### dealer_applications
`id, company_name, contact_name, phone, region, message, status (NEW, APPROVED, DECLINED), created_at` — "Diler bo'lish" arizasi.

## Muhim tranzaksiyalar

1. **Tasdiqlash:** `orders FOR UPDATE` → har bir qator uchun `stock FOR UPDATE` → `available ≥ qty` tekshiruv → `reserved += qty` → `stock_movements(RESERVE)` → `order_events` → bildirishnoma navbati.
2. **Yetkazildi:** `reserved -= qty`, `on_hand -= picked_qty` (`OUT`) → `ledger_entries(ORDER_DEBIT, -total)` → naqd bo'lsa `ledger_entries(PAYMENT_CASH, +cash)` → `dealers.balance` yangilanadi.
3. **Bekor / rad:** bandlik qaytariladi (`UNRESERVE`).
