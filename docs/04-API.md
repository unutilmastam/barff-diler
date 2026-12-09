# 04 — REST API (`/api/v1`)

> **v2:** bu hujjatda "diler/mijoz o'zi buyurtma beradi" deb yozilgan joylar eskirgan. Diler — savdo agenti (`AGENT`), mijoz — magazin (`shops`, login yo'q). Zid kelsa `docs/00-V2-OZGARISHLAR.md` ustun.

- Format: JSON. Xato: `{ "error": { "code": "STOCK_NOT_ENOUGH", "message": "...", "details": {...} } }`
- Auth: `Authorization: Bearer <access>`; refresh — httpOnly cookie `brf_rt`.
- Ro'yxatlar: `?page=1&limit=20&sort=-created_at&q=...` → `{ items, total, page }`
- Holat o'zgartirish so'rovlari `If-Match: <version>` yuboradi (ikki admin bir vaqtda bosmasligi uchun) → `409 CONFLICT`.
- Idempotentlik: `POST /orders` sarlavhasi `Idempotency-Key` (internet uzilsa ikki marta yaratilmasin).
- Rate limit: login 5/daq, qolgani 120/daq foydalanuvchiga.
- OpenAPI hujjati: `/api/docs` (faqat ADMIN).

## Auth
| Metod | Yo'l | Rol | Izoh |
|---|---|---|---|
| POST | `/auth/login` | — | `{phone, password}` → `{access, user}` + cookie |
| POST | `/auth/refresh` | — | cookie → yangi access |
| POST | `/auth/logout` | hamma | |
| GET | `/auth/me` | hamma | |
| POST | `/auth/change-password` | hamma | |

## Katalog
| GET | `/products` | hamma | diler uchun o'z narxi + `availability: IN_STOCK/LOW/OUT` (aniq son ko'rsatilmaydi). AGENT: `?shopId=` — shu magazin narx turi (berilmasa standart narx turi; ko'rinmaydigan/yo'q magazin — 404). Javobda `minOrderAmount` (magazin qiymati, bo'lmasa `settings.min_order_amount`) |
| GET | `/products/:id` | hamma | `?shopId=` — yuqoridagidek |
| GET | `/categories` | hamma | |
| POST/PATCH/DELETE | `/admin/products[/:id]` | ADMIN, MANAGER | |
| GET/POST/PATCH | `/admin/price-lists[/:id]` | GET: ADMIN, MANAGER, OWNER; o'zgartirish: ADMIN, MANAGER | yangi narx turi: nusxa + foiz (`copyFromId`, `percent`); `isDefault` |
| GET/PUT | `/admin/price-lists/:id/items` | GET: + OWNER; PUT: ADMIN, MANAGER | jadval ko'rinishida ommaviy tahrir (≤ 500 qator, `packPrice: null` — narxni olib tashlash) |
| POST | `/admin/product-images[?for=<kalit>&width=200\|400\|800]` | ADMIN, MANAGER | WebP. Server rasmni qayta ishlamaydi (native modul yo'q): brauzer 800 px asosiy faylni, keyin `for`+`width` bilan 200/400 variantlarini yuklaydi. `/files/products/<kalit>-<w>.webp`; variant yo'q bo'lsa asosiy fayl beriladi. 60/daq |

## Diler
| GET/POST/PATCH/DELETE | `/me/addresses[/:id]` | DEALER | |
| GET | `/me/balance` | DEALER | balans, limit, oxirgi harakatlar |
| GET | `/me/ledger` | DEALER | akt-sverka |
| GET | `/me/stats` | DEALER | oylik xarid, top mahsulotlar |

## Magazinlar va geo (B09, docs/13 §5.1, §6, §7)
Ko'rish: AGENT, ADMIN, MANAGER, ACCOUNTANT, OWNER (AGENT faqat `ACTIVE` magazinlarni ko'radi — barcha dilerlar barcha magazinlarni). O'zgartirish va geo: AGENT, ADMIN, MANAGER.

| Metod | Yo'l | Rol | Izoh |
|---|---|---|---|
| GET | `/shops` | ko'rish | `?q=` (nom, egasi, telefon raqamlari) `&near=lat,lng&mine=1&debt=1&stale=1&sort=near\|name\|lastOrder&page=&limit≤200`. `near` berilsa — `distanceM`. Javob: `{items, total, page}` |
| GET | `/shops/sync` | ko'rish | `?since=ISO` → `{items, removed, serverTime}` (offline kesh; `removed` — o'chirilgan/bloklangan) |
| GET | `/shops/:id` | ko'rish | `?near=` ixtiyoriy; `isMine`, `canEdit` |
| POST | `/shops` | o'zgartirish | `clientId` (ULID) — idempotent (qayta yuborishda 200 + o'sha magazin). Dublikat: bir xil telefon yoki 50 m ichida o'xshash nom → **409 `SHOP_DUPLICATE_SUSPECT`** `details.candidates[]`; `force: true` — baribir yaratish. 201 |
| PATCH | `/shops/:id` | o'zgartirish | o'zi qo'shgan (yoki ADMIN/MANAGER) — darhol (`applied: true`); boshqa dilerniki — `shop_change_requests` ga so'rov (`applied: false`, `requestId`) |
| POST | `/shop-photos` | o'zgartirish | xom `image/webp` tana (≤ 2 MB) → `{key: "shops/<ULID>.webp", url}`; 20/daq |
| GET | `/files/shops/:name` | ochiq | magazin rasmi (ULID nom, immutable kesh) |
| GET | `/geo/reverse` | geo | `?lat&lng` → `{available, address{text, region, district, locality, street, house}, precision, components, reason}`. Server proksi: Yandex Geocoder `lang=ru_RU` + o'zbekcha format (`address-format.ts`), kalit brauzerga chiqmaydi, `geo_cache` 90 kun (~10 m). 60/daq |
| GET | `/geo/suggest` | geo | `?q (≥3)&lat&lng` → `{available, items[{title, subtitle, lat, lng, precision}], reason}`. 30/daq |
| GET | `/admin/geo/usage` | ADMIN, MANAGER, OWNER | bugungi sarf `{day, used, limit, ratio}` |

Bepul kalit limiti (docs/13 §7.1): `geo_usage` kunlik hisoblagich; 80% da ADMIN/MANAGER ga bitta `GEO_LIMIT_WARNING` bildirishnomasi; 100% da `available: false, reason: "limit"` → AddressPicker qo'lda rejimga o'tadi. Kalit sozlanmagan bo'lsa `reason: "unconfigured"`.

## Buyurtmalar
| POST | `/orders` | DEALER, ADMIN | `{items:[{productId, qtyPacks}], addressId, deliveryDate, deliverySlot, paymentMethod, comment}` |
| GET | `/orders` | rolga qarab filtr | `?status=NEW,CONFIRMED&date=...&dealerId=...` |
| GET | `/orders/:id` | egasi / xodim | tarkib + events + fayllar |
| POST | `/orders/:id/repeat` | DEALER | savatga qaytaradi (narx yangilanadi) |
| POST | `/orders/:id/transition` | rolga qarab | `{to, note?, lat?, lng?, payload?}` — **yagona** holat o'zgartirish yo'li |
| PATCH | `/orders/:id` | ADMIN, MANAGER | faqat NEW / PICK_ISSUE da: miqdor, vaqt, manzil |
| POST | `/orders/:id/assign` | ADMIN, MANAGER | `{courierId, tripId?}` |
| GET | `/orders/:id/invoice.pdf` | egasi / xodim | |
| GET | `/sync?since=<cursor>` | hamma | o'zgargan buyurtmalar + yangi bildirishnomalar (polling) |

`transition` uchun `payload` misollari:
- `REJECTED`: `{reason}` (majburiy)
- `PICK_ISSUE`: `{items:[{itemId, pickedQty, note}]}`
- `READY`: `{items:[{itemId, pickedQty}], photoFileId?}`
- `DELIVERED`: `{cashCollected?, proofFileIds:[...], signatureFileId?}`
- `FAILED`: `{reason: CLOSED|NO_ANSWER|REFUSED|OTHER, note}`

## Ombor
| GET | `/warehouse/queue` | WAREHOUSE | CONFIRMED + PICKING + PICK_ISSUE, vaqt bo'yicha |
| GET | `/warehouse/pick-list?date=` | WAREHOUSE | kunlik jami: qaysi mahsulotdan nechta yashik |
| GET | `/stock` | WAREHOUSE, ADMIN | |
| POST | `/stock/movements` | WAREHOUSE, ADMIN | kirim (ishlab chiqarishdan), tuzatish |

## Kuryer
| GET | `/courier/orders` | COURIER | o'ziga biriktirilgan faol buyurtmalar |
| GET | `/courier/history` | COURIER | |
| GET | `/courier/cash` | COURIER | bugungi naqd jami |
| PATCH | `/courier/status` | COURIER | FREE / OFF |
| POST | `/courier/location` | COURIER | `{lat,lng}` — faqat ON_THE_WAY paytida, 60 s da bir |

## Admin
| GET/POST/PATCH | `/admin/dealers[/:id]` | ADMIN, MANAGER | limit, narx turi, holat |
| GET/POST/PATCH | `/admin/users[/:id]` | ADMIN | xodimlar, parol tiklash |
| GET | `/admin/couriers` | ADMIN, MANAGER | holat, bugungi yuklama |
| POST | `/admin/payments` | ADMIN, MANAGER | `{dealerId, amount, method, orderId?, note}` |
| POST | `/admin/trips/:id/handover` | ADMIN | kuryer kassasini qabul qilish |
| GET | `/admin/dashboard` | ADMIN, MANAGER, OWNER | bugungi KPI |
| GET | `/admin/reports/:type` | ADMIN, MANAGER, OWNER | `sales`, `products`, `dealers`, `couriers`, `debts` + `?format=xlsx` |
| GET/PUT | `/admin/settings` | ADMIN | |
| GET | `/admin/audit` | ADMIN, OWNER | |

## Fayllar va bildirishnomalar
| POST | `/files` | hamma (rolga qarab tur) | multipart, ≤ 3 MB, faqat jpeg/png/webp; rasm brauzerda siqiladi (≤1600px) |
| GET | `/files/:id` | ruxsati borlar | |
| POST | `/push/subscribe` | hamma | |
| DELETE | `/push/subscribe` | hamma | |
| GET | `/notifications` | hamma | |
| POST | `/notifications/read` | hamma | `{ids}` yoki `all` |

## Obuna (B07, docs/09)
Obuna `SUSPENDED` bo'lsa, quyidagilardan boshqa **barcha** `/api/v1/*` so'rovlar `402 SUBSCRIPTION_EXPIRED` (`details.reason`) qaytaradi. Istisnolar: `/health`, `/auth/*`, `/license/status`, `/vendor/*`. Holat serverda 60 s keshlanadi.

| Metod | Yo'l | Rol | Izoh |
|---|---|---|---|
| GET | `/license/status` | hamma | `{state, reason, paidUntil, daysLeft, graceEndsAt, graceDaysLeft, fee, recentPayments}`. `fee` va oxirgi 5 to'lov faqat ADMIN/OWNER/VENDOR ga, boshqalarga `null` |
| GET | `/license/payments` | ADMIN, OWNER | to'lovlar tarixi (faqat ko'rish) |
| GET | `/vendor/subscription` | VENDOR | holat + mijoz, tarif, summa, imtiyozli kunlar, blok, oxirgi hodisalar |
| PATCH | `/vendor/subscription` | VENDOR | `{monthlyFee?, graceDays? (0–30), plan?}` |
| POST | `/vendor/subscription/extend` | VENDOR | `{months 1–24, amount, method, paidAt YYYY-MM-DD, note?}`. Muddat o'tmagan bo'lsa `paid_until` dan, o'tgan bo'lsa (yoki imzo buzilgan bo'lsa) bugundan |
| POST | `/vendor/subscription/lock` · `/unlock` | VENDOR | `{reason}` — qo'lda bloklash / chiqarish |
| GET | `/vendor/payments` | VENDOR | to'lovlar |
| GET | `/vendor/payments/:id/receipt.pdf` | VENDOR, ADMIN | kvitansiya (A5 PDF) |
| GET | `/vendor/usage` | VENDOR | faqat sonlar: magazinlar, dilerlar, faol foydalanuvchilar, rollar, oylik buyurtmalar soni (summasiz) |
| GET | `/vendor/health` | VENDOR | versiya, uptime, baza, 24 soatdagi xatolar, oxirgi migratsiya |

`subscription` yozuvi `LICENSE_SECRET` bilan HMAC-SHA256 imzolanadi (`paid_until`, `grace_days`, `manual_lock`, tarif). Bazada qo'lda o'zgartirilsa → `SUSPENDED` (`TAMPER`), `TAMPER_DETECTED` hodisasi va VENDOR'ga Telegram. PATCH/lock/unlock buzilgan yozuvda `409`; faqat uzaytirish (bugundan) tiklaydi.

## Cron (cPanel → `curl -s -H "X-Cron-Key: ..." https://diler.barff.uz/api/v1/cron/tick`, har daqiqa)
- bildirishnoma navbatini yuborish (push, Telegram)
- 30 daq qolib ketgan NEW, 15 daq qabul qilinmagan ASSIGNED → eslatma
- qoldiq `min_level` dan past → adminga
- muddati o'tgan refresh tokenlarni tozalash
