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
| POST | `/public/dealer-application` | — | diler bo'lish arizasi |

## Katalog
| GET | `/products` | hamma | diler uchun o'z narxi + `availability: IN_STOCK/LOW/OUT` (aniq son ko'rsatilmaydi) |
| GET | `/products/:id` | hamma | |
| GET | `/categories` | hamma | |
| POST/PATCH/DELETE | `/admin/products[/:id]` | ADMIN, MANAGER | |
| GET/PUT | `/admin/price-lists/:id/items` | ADMIN, MANAGER | jadval ko'rinishida ommaviy tahrir |

## Diler
| GET/POST/PATCH/DELETE | `/me/addresses[/:id]` | DEALER | |
| GET | `/me/balance` | DEALER | balans, limit, oxirgi harakatlar |
| GET | `/me/ledger` | DEALER | akt-sverka |
| GET | `/me/stats` | DEALER | oylik xarid, top mahsulotlar |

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
| GET/PATCH | `/admin/dealer-applications[/:id]` | ADMIN, MANAGER | tasdiqlash → diler + user yaratiladi |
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

## Cron (cPanel → `curl -s -H "X-Cron-Key: ..." https://diler.barff.uz/api/v1/cron/tick`, har daqiqa)
- bildirishnoma navbatini yuborish (push, Telegram)
- 30 daq qolib ketgan NEW, 15 daq qabul qilinmagan ASSIGNED → eslatma
- qoldiq `min_level` dan past → adminga
- muddati o'tgan refresh tokenlarni tozalash
