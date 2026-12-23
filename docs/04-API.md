# 04 — REST API (`/api/v1`)

> **v2:** bu hujjatda "diler/mijoz o'zi buyurtma beradi" deb yozilgan joylar eskirgan. Diler — savdo agenti (`AGENT`), mijoz — magazin (`shops`, login yo'q). Zid kelsa `docs/00-V2-OZGARISHLAR.md` ustun.

- Format: JSON. Xato: `{ "error": { "code": "STOCK_NOT_ENOUGH", "message": "...", "details": {...} } }`
- Auth: `Authorization: Bearer <access>`; refresh — httpOnly cookie `brf_rt`.
- Ro'yxatlar: `?page=1&limit=20&sort=-created_at&q=...` → `{ items, total, page }`
- Holat o'zgartirish va tahrir so'rovlari `If-Match: <version>` yuboradi (ikki admin bir vaqtda bosmasligi uchun) → `409 VERSION_CONFLICT`. Body'dagi `version` bilan farq qilsa — 400.
- Idempotentlik: `POST /orders` sarlavhasi `Idempotency-Key` (internet uzilsa ikki marta yaratilmasin).
- Rate limit: login 5/daq, qolgani 120/daq foydalanuvchiga.
- OpenAPI hujjati: `/api/docs` (faqat ADMIN).

## Auth
| Metod | Yo'l | Rol | Izoh |
|---|---|---|---|
| POST | `/auth/login` | — | `{login, password}` — `login`: telefon (`+998…`, `90 123 45 67`) yoki xodim logini (harf bilan boshlanadi, katta-kichik farqsiz). Eski `{phone, password}` ham qabul qilinadi. → `{access, user{phone|null, login|null, …}}` + cookie. SMS kod yo'q |
| POST | `/auth/refresh` | — | cookie → yangi access |
| POST | `/auth/logout` | hamma | |
| GET | `/auth/me` | hamma | |
| POST | `/auth/change-password` | hamma | |
| PATCH | `/auth/me` | hamma | `{locale?, fullName?, phone?, email?}` — til hamma uchun; ism, telefon va pochta faqat ADMIN (B25, R16, B61), boshqalar — 403. Band telefon/pochta — 409. `email: null` — olib tashlash B73: `prefs` (`{ledgerMode?}`) — akkaunt sozlamalari, qisman birlashtiriladi; javobdagi `user.prefs`. |
| POST | `/auth/password/forgot` | — | B61: `{email}` → doim `{ok:true}` (pochta borligi oshkor qilinmaydi). Faol foydalanuvchi va SMTP sozlangan bo'lsa — `<APP_URL><ilova>/reset-password?token=…` havolali xat. Token 32 bayt, bazada SHA-256, 30 daqiqa, bir marta; yangi so'rov eskisini bekor qiladi. IP va pochta bo'yicha 5 ta / 15 daq |
| POST | `/auth/password/reset` | — | B61: `{token, newPassword}` → `{ok:true}`; barcha sessiyalar yopiladi, `mustChangePassword` o'chadi. Eskirgan/ishlatilgan — 400 |
| GET / PUT / DELETE | `/admin/mail` | ADMIN | B61: SMTP sozlamasi `{host, port, secure, user, password?, fromName}`. Parol `SETTINGS_ENCRYPTION_KEY` bilan shifrlanadi, qaytarilmaydi (`hasPassword`) |
| POST | `/admin/mail/test` | ADMIN | B61: `{to}` — sinov xati; SMTP xatosi — 400 (sabab matnda) |
| POST / DELETE | `/auth/me/avatar` | ADMIN, MANAGER, OWNER, ACCOUNTANT | O'z rasmi (WebP/JPEG/PNG ≤ 2 MB). Hodimlar rasmini admin `/admin/users/:id/avatar` bilan qo'yadi; `user.avatarUrl` hamma joyda |
| POST | `/auth/device/start` | — | B25: `{app: diler\|ombor\|kuryer}` → `{deviceToken}` (32 bayt; bazada HMAC xeshi). 10/daq |
| POST | `/auth/device/status` | — | `{deviceToken}` → `{required, status: PENDING\|ACTIVE\|BLOCKED\|REVOKED, attemptsLeft, appealSent}` |
| POST | `/auth/device/unlock` | — | `{deviceToken, code}` (5 raqam). To'g'ri — qurilma kod egasiga bog'lanadi (`ACTIVE`). Xato — 400 `ACCESS_CODE_INVALID` (`details.attemptsLeft`); 3-xato — 423 `DEVICE_BLOCKED` + adminga bildirishnoma. IP bo'yicha 10 xato/soat — 429 |
| POST | `/auth/device/appeal` | — | `{deviceToken, fullName, phone?, note?}` — faqat bloklangan qurilma; adminga "Murojaat" |

**B25 — maxfiy kod (docs/16 §6):** `ACCESS_CODE_REQUIRED` (standart: faqat production) yoqilgan bo'lsa AGENT, WAREHOUSE, COURIER uchun `POST /auth/login` tanasida `deviceToken` majburiy: qurilma `ACTIVE` va aynan shu hodimga bog'langan bo'lishi kerak, aks holda 403 `DEVICE_NOT_VERIFIED` (parol to'g'ri bo'lsa ham). Refresh token qurilmaga bog'lanadi — admin qurilmani bekor qilsa sessiya ham yopiladi.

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
| POST | `/shops` | o'zgartirish | B70: `creditLimit` (ixtiyoriy, so'm) — berilmasa **2 000 000** (`DEFAULT_CREDIT_LIMIT`). B67: `ownerPhotoKey` (ixtiyoriy, `/shop-photos` kaliti) — egasining rasmi → `ownerPhotoUrl`. `clientId` (ULID) — idempotent (qayta yuborishda 200 + o'sha magazin). Dublikat: bir xil telefon yoki 50 m ichida o'xshash nom → **409 `SHOP_DUPLICATE_SUSPECT`** `details.candidates[]`; `force: true` — baribir yaratish. 201 |
| PATCH | `/shops/:id` | o'zgartirish | o'zi qo'shgan (yoki ADMIN/MANAGER) — darhol (`applied: true`); boshqa dilerniki — `shop_change_requests` ga so'rov (`applied: false`, `requestId`). B70: `creditLimit` ham o'zgartiriladi (darhol o'zgarsa — audit `shop.credit_limit`) |
| PATCH | `/admin/shops/:id` | ADMIN, MANAGER | B70: `creditLimit` ham (boshqa maydonlar bilan) — Magazin profili → Boshqaruv |
| DELETE | `/admin/shops/:id` | ADMIN, MANAGER | B67: magazinni o'chirish (yumshoq, `deleted_at`). Yakunlanmagan buyurtma yoki `balance ≠ 0` bo'lsa — 409. Audit `shop.admin_delete`; agent ilovalari `/shops/sync` `removed` orqali olib tashlaydi. 204 |
| POST | `/shop-photos` | o'zgartirish | xom `image/webp` tana (≤ 2 MB) → `{key: "shops/<ULID>.webp", url}`; 20/daq |
| GET | `/files/shops/:name` | ochiq | magazin rasmi (ULID nom, immutable kesh) |
| GET | `/geo/reverse` | geo | `?lat&lng` → `{available, address{text, region, district, locality, street, house}, precision, components, reason}`. Server proksi: Yandex Geocoder `lang=ru_RU` + o'zbekcha format (`address-format.ts`), kalit brauzerga chiqmaydi, `geo_cache` 90 kun (~10 m). 60/daq |
| GET | `/geo/suggest` | geo | `?q (≥3)&lat&lng` → `{available, items[{title, subtitle, lat, lng, precision}], reason}`. 30/daq |
| GET | `/admin/geo/usage` | ADMIN, MANAGER, OWNER | bugungi sarf `{day, used, limit, ratio}` |

Bepul kalit limiti (docs/13 §7.1): `geo_usage` kunlik hisoblagich; 80% da ADMIN/MANAGER ga bitta `GEO_LIMIT_WARNING` bildirishnomasi; 100% da `available: false, reason: "limit"` → AddressPicker qo'lda rejimga o'tadi. Kalit sozlanmagan bo'lsa `reason: "unconfigured"`.

## Buyurtmalar (B10, docs/13 §5, §9, §11)
Olish: `AGENT, ADMIN, MANAGER`. Ko'rish: shu rollar + ombor/kuryer/moliya — har biri o'z doirasida (AGENT — faqat o'z buyurtmalari).

| Metod | Yo'l | Rol | Izoh |
|---|---|---|---|
| POST | `/orders` | olish | `{clientId (ULID), shopId \| shopClientId, items:[{productId, qtyPacks, expectedUnitPrice?}], deliveryDate, deliverySlot, paymentMethod: CASH\|CREDIT\|TRANSFER, comment?, createdLat?, createdLng?, offlineCreatedAt?}`. Sarlavha **`Idempotency-Key` = `clientId`** (mos kelmasa 400). Yangi — 201, takror — 200 + o'sha buyurtma. Narxlar serverda muzlatiladi (magazin narx turi); minimal summa (`ORDER_BELOW_MINIMUM`), kredit limiti (`CREDIT_LIMIT_EXCEEDED`), sana/oyna/cutoff tekshiruvi. Raqam `BRF-YYMMDD-NNNN` (Toshkent kuni). GPS → `created_distance_m` (dilerga ko'rinmaydi). `offlineCreatedAt` 72 soatdan eski bo'lsa e'tiborsiz. `order_events` + `activity_log`. 60/daq |
| POST | `/orders/ledger` | AGENT | B71: daftardagi (qog'ozdagi) eski savdo. `{clientId, shopId\|shopClientId, soldOn (YYYY-MM-DD, bugundan keyin emas, ≤1100 kun), items, paymentMethod (CASH\|TRANSFER\|CREDIT), prepaid? (faqat CREDIT — o'sha kuni olingan), comment?, applyBonus?, bonusProductId? (B96 — bonus oddiy buyurtmadagidek)}`. Darhol `DELIVERED`, `source = LEDGER`; raqam va barcha vaqtlar — qog'ozdagi sana (Toshkent 12:00). Qarz jurnali (ORDER_DEBIT + to'lov), magazin balansi o'zgaradi; ombor, kuryer, qoldiq, kassa, xodim naqdi, qarz limiti, minimal summa — ta'sir qilmaydi. Audit `order.ledger_import`. Idempotent (`clientId`). 201 |
| GET | `/orders/:id` | ko'rish | tarkib, `events`, `allowedTransitions`, `canEdit`, `priceChanges` (offline narx farqi), `version` |
| PATCH | `/orders/:id` | olish | diler — faqat o'zining `NEW` buyurtmasi; **ADMIN/MANAGER — istalgan faol holatda** (B11; cutoff, minimal summa va kredit limiti tekshirilmaydi, faqat o'tgan sana taqiqlangan). `{items, deliveryDate, deliverySlot, paymentMethod, comment, version, allowShortage?}` + `If-Match`. Mavjud qatorlar narxi muzlatilgan qoladi, yangi qator — joriy narx. Qoldiq band bo'lsa — bo'shatilib qayta band qilinadi. Tarixga `from = to` + `meta.edited`. `version` mos kelmasa 409 |
| POST | `/orders/:id/transition` | olish, WAREHOUSE, COURIER | `{to, note?, version?, allowShortage?}` + `If-Match` — **yagona** holat o'zgartirish yo'li (`order-machine.ts`). Bitta tranzaksiya: buyurtma qatori `FOR UPDATE` → versiya/holat qayta tekshiriladi → `order_events` → qoldiq (`stock` `FOR UPDATE`): `CONFIRMED` da band qilinadi (`RESERVE`), bekor/rad — bo'shatiladi (`UNRESERVE`), `DELIVERED` — chiqim (`OUT`). Yetmasa **409 `STOCK_NOT_ENOUGH`** `details.lines[{productId, name, need, available}]`; ADMIN/MANAGER `allowShortage: true` bilan baribir o'tkazadi (`meta.shortage`). Ikki admin bir vaqtda — biri 200, ikkinchisi 409. Diler: `NEW → CANCELLED`, `PICK_ISSUE → davom/bekor` |
| GET | `/orders/failed` | ADMIN, MANAGER, WAREHOUSE, AGENT (o'ziniki) | B100: yetkazilmaganlar — `{items:[{id, number, invoiceNo, shopName, shopPhone, agentName, total, deliveryDate, failure:{reason, note, courierName, at}}]}` |
| POST | `/orders/:id/reschedule` | ADMIN, MANAGER, AGENT (o'ziniki) | B101: yetkazilmagan (`FAILED`) buyurtmani qayta yuborish — `{deliveryDate, version?}` + `If-Match`; holat o'zgarmaydi, `order_events` ga `FAILED → FAILED` (`meta.rescheduledTo`), `deliveryDate` yangilanadi. Bugun…+30 kun, aks holda 400; `FAILED` emas — 409 |

> **B100:** `GET /orders/:id` — `failure` (holat `FAILED` bo'lsa: kuryer tanlagan sabab, izoh, kim, qachon). **B101:** `FAILED → READY` — faqat WAREHOUSE va faqat `/reschedule` dan keyin (oxirgi hodisa "qayta yuborildi"), aks holda 409; `failure.rescheduledTo/rescheduledBy/canReschedule`, ombor kartasida `lastEvent.rescheduledTo`. `FAILED → CANCELLED` — **faqat ADMIN**: qoldiq bo'shaydi; `CANCELLED`/`REJECTED` da buyurtmaga taqsimlangan to'lov storno qilinadi (`REVERSAL`, kassadan yoki xodim qo'lidagi naqddan), `meta.refunded`.
| POST | `/orders/:id/force-status` | ADMIN | majburiy holat tuzatish (B11): `{to, reason (3–500), version}` — holat mashinasidan tashqari; qoldiq effekti qo'llanadi, `order_events.meta.forced`, `audit_logs` (`ORDER_FORCE_STATUS`) |
| GET | `/agent/config` | olish | yetkazish oynalari, cutoff, ish kunlari, minimal summa, chek sozlamalari (`receiptEnabled`, `receiptFooterText`, `receiptWidth`), `offlinePricePolicy`, izoh chiplari |
| GET | `/agent/cash` | AGENT | B102/B107: `?period=day\|yesterday\|week\|month\|all\|date` (+ `&date=YYYY-MM-DD`) → `{period, date?, cash, transfer, count}` — agent sotuvlaridan olingan pul (naqd / o'tkazma+onlayn), storno qilinganlar kirmaydi; davr Toshkent kuni boshidan (bugun, 7, 30 kun, hammasi) |
| GET | `/agent/home` | AGENT | `?lat&lng` → `{today{orders, amount, newShops, delivered}, active[≤5], activeCount, nearby[≤3]}` |
| GET | `/agent/orders` | AGENT | `?tab=all\|active\|done&status&shopId&page&limit≤100` |
| GET | `/agent/stats` | AGENT | `?period=day\|week\|month` → jami + kunlar (Toshkent sanasi) |
| GET | `/shops/:id/frequent-products` | olish | 90 kunda ko'p olinganlar (≤12) + oxirgi buyurtma ("Takrorlash") |
| GET | `/sync` | AGENT | `?since=ISO` → `{shops, removedShops, orders, config, serverTime}` (offline kesh) |
| POST | `/orders/:id/receipts` | olish | chek yaratish (docs/14): `{code, url, snapshot}`; buyurtma o'zgarmagan bo'lsa — o'sha chek qaytadi. Sozlamada o'chiq — 403; `DELIVERY` turi (kuryer) — keyingi bosqich |
| GET | `/orders/:id/receipts` | ko'rish | buyurtma cheklari |
| GET | `/documents/manifest` | ko'rish | B63: hujjatlar arxivi — `?since&after&limit` (kursor). Rol doirasidagi buyurtmalar: nakladnoy yo'li, yuk/yetkazish rasmi, imzo, cheklar; `next` — keyingi sahifa kursori |
| POST | `/receipts/:id/printed` | olish | chop etildi/ulashildi belgisi (`RECEIPT_GIVEN` faoliyat). 204 |
| GET | `/public/receipts/:code` | **ochiq** | portal `/c/<code>` sahifasi uchun snapshot. 30/daq, `no-store`, `x-robots-tag: noindex` |
| GET | `/admin/settings/receipts` | ADMIN, MANAGER, OWNER | `{enabledAgent, enabledCourier, phone, footerText, defaultWidth: 58\|80}` |
| PATCH | `/admin/settings/receipts` | ADMIN | shu maydonlar (qisman) |

Kuryerga berish — `transition` (`to: ASSIGNED, courierId`, B12) yoki dispetcher endpointlari (B13, pastda). Har ikkisida buyurtma kuryerning shu kundagi reysiga (`delivery_trips`) qo'shiladi.

`transition` uchun `payload` misollari:
- `REJECTED`: `{reason}` (majburiy)
- `PICKING` (ombor, B12): `{}` — `NEW` bo'lsa avval avtomatik `CONFIRMED` (qoldiq band qilinadi), keyin `PICKING`. Yetmasa 409 `STOCK_NOT_ENOUGH`; WAREHOUSE `allowShortage: true` bilan **faqat yig'ishni boshlashda** o'tkaza oladi (`meta.shortage`). `require_admin_confirmation` yoqilgan bo'lsa `NEW` ombor uchun 409 `FORBIDDEN_TRANSITION`.
- `PICK_ISSUE`: `{items:[{productId, pickedQty, note?}]}` — `pickedQty ≤ qty`; kamida bitta qatorda kam bo'lishi shart (aks holda 400). `meta.issues[{productId, name, need, picked}]`.
- `PICK_ISSUE → PICKING` (magazin kamaytirilgan miqdorga rozi): qatorlar `qty = pickedQty` ga tushadi (0 — o'chiriladi), farq bo'shatiladi (`UNRESERVE`), summa qayta hisoblanadi (`meta.reduced`, `totalBefore`, `totalAfter`). Hech narsa qolmasa — 409.
- `READY`: `{items?:[{productId, pickedQty}], photoKey?}` — biror qator `pickedQty < qty` bo'lsa 409 (avval `PICK_ISSUE`). `photoKey` — `POST /warehouse/packed-photos` javobidan.
- `ASSIGNED`: `{courierId}` (majburiy, faol COURIER). `ASSIGNED → ASSIGNED` — kuryerni almashtirish (`meta.reassigned`), xuddi shu kuryer — 400. `ASSIGNED/FAILED → READY` — kuryer va reys tozalanadi.
- `DELIVERED`: `{cashCollected?, proofFileIds:[...], signatureFileId?}`
- `FAILED`: `{reason: CLOSED|NO_ANSWER|REFUSED|OTHER, note}`

## Ombor (B12)
| Metod | Yo'l | Kim | Izoh |
|---|---|---|---|
| GET | `/warehouse/queue?date=` | WAREHOUSE, ADMIN, MANAGER, OWNER | `{items, requireAdminConfirmation, serverTime}`. Holatlar: NEW (admin tasdig'i o'chiq bo'lsa), CONFIRMED, PICKING, PICK_ISSUE, READY, ASSIGNED, FAILED. Kartada `late` (oraliq boshlanishiga < 60 daq. qolgan, hali yig'ilmagan), `pickedLines/lines`, `courier`, `allowedTransitions`. Tartib: shoshilinchlari oldin |
| GET | `/warehouse/orders/:id` | WAREHOUSE, ADMIN, MANAGER, OWNER | yig'ish ekrani: qatorlar (javon joyi, omborda bor, `pickedQty`, `pickNote`), magazin, izoh, tayyor yuk rasmi, tarix. WAREHOUSE faqat navbatdagi holatlarni ko'radi |
| GET | `/warehouse/pick-list?date=` | WAREHOUSE, ADMIN, MANAGER, OWNER | kunlik jami: hali yig'ilmagan buyurtmalardagi mahsulot bo'yicha yashik, javon joyi tartibida |
| GET | `/warehouse/couriers` | WAREHOUSE, ADMIN, MANAGER | faol kuryerlar: holat, hozirgi yuk (buyurtma/yashik), bugun yetkazgani; bo'shlari oldin |
| POST | `/warehouse/shortage-reports` | WAREHOUSE, ADMIN, MANAGER | B52: `{items: [{productId, qtyPacks}], note}` — kamomad xabari; admin/menejerga bildirishnoma |
| GET | `/warehouse/shortage-reports` | WAREHOUSE, ADMIN, MANAGER, OWNER | B52: `{items, total, page, unseen}` |
| POST | `/warehouse/shortage-reports/:id/seen` | ADMIN, MANAGER | B52: ko'rildi |
| GET/POST | `/admin/data-reset` | ADMIN | B65: to'liq tozalash — GET sonlar `{orders, payments, shops, users, products}`; POST `{confirm: "NOLDAN"}` → `{backupFile, deleted}`. Xodimlar va mahsulotlar qoladi, ombor qoldig'i 0 |
| GET | `/staff/directory` | hamma xodim (VENDOR emas) | B53: `{items: [{id, name, role, avatarUrl, phone, vehicle}]}` — faollar |
| GET | `/chat/threads` | hamma xodim (VENDOR emas) | B54: suhbatlar `{items: [{key, kind, role, peer, last, unread}], unread}` |
| GET | `/chat/messages?thread=&before=&after=&limit=` | hamma xodim (VENDOR emas) | B54: `{items, hasMore, thread}`; shaxsiy suhbat — faqat ikki kishi (403) |
| POST | `/chat/messages` | hamma xodim (VENDOR emas) | B54: `{thread: 'all' \| 'role:COURIER' \| 'dm:<id>:<id>', body}` → 201 |
| POST | `/chat/read` | hamma xodim (VENDOR emas) | B54: `{thread, upToId}` → 204 |
| GET | `/debts?filter=all\|overdue\|soon&q=` | ADMIN, MANAGER, ACCOUNTANT, OWNER, WAREHOUSE, AGENT | B57: qarzdorlar `{items: [{shopId, shopName, ownerName, phone, agentName, debt, dueOn, daysLeft, overdue, openCount}], totalDebt, overdueDebt, count}` |
| GET | `/debts/:shopId` | o'sha | B57: `{…magazin, debt, advance, dueOn, open: [buyurtma qarzlari], history: [kim, qachon, qancha], accounts}` |
| POST | `/debts/:shopId/pay` | OWNER dan tashqari | B57: `{amount, method, orderId?, accountId?, note?}` — qisman bo'lishi mumkin; kassir rollari uchun `accountId` majburiy |
| POST | `/debts/:shopId/extend` | OWNER dan tashqari | B57: `{dueOn: YYYY-MM-DD, orderId?, note?}` — o'tgan sana 400 |
| GET | `/warehouse/sent?tab=` | WAREHOUSE, ADMIN, MANAGER, OWNER | B51: `active` (kuryerda) / `delivered` / `problem` — kuryer (raqam, rasm, telefon), berilgan/yo'lga chiqqan/yetkazilgan vaqt, `hasProof`. Omborchi bu buyurtmalarning `GET /orders/:id`, cheklar, nakladnoy, kuzatuvini ham ochadi |
| POST | `/warehouse/packed-photos` | WAREHOUSE | tana — `image/webp` (≤ 2 MB) → 201 `{key, url}` |
| GET | `/files/packed/:name` | ochiq | tayyor yuk rasmi (taxmin qilib bo'lmaydigan ULID nom) |
| GET | `/orders/:id/invoice.pdf` | WAREHOUSE, ADMIN, MANAGER, ACCOUNTANT, OWNER | nakladnoy (A4, BARFF logo, rekvizitlar sozlamadan) |
| GET | `/stock?q=&low=` | WAREHOUSE, ADMIN, MANAGER, OWNER | `{items:[{productId, name, onHand, reserved, available, minLevel, location, low}]}` |
| POST | `/stock/movements` | WAREHOUSE, ADMIN | `{productId, type: IN\|ADJUST, qty, note?}` — IN > 0; ADJUST ±, sabab majburiy; qoldiq manfiy bo'lsa 409 → 201 yangilangan qator |
| GET | `/stock/movements?productId=&page=&limit=` | WAREHOUSE, ADMIN, MANAGER, OWNER | harakatlar tarixi (yangilari oldin) |
| GET | `/admin/settings/requisites` | ADMIN, MANAGER, OWNER | nakladnoy rekvizitlari (hozircha MOCK) |
| PUT | `/admin/settings/requisites` | ADMIN | `{name, inn, address, phone, bank, account, mfo}` |

## Dispetcher (B13)
| Metod | Yo'l | Kim | Izoh |
|---|---|---|---|
| GET | `/admin/dispatch?date=` | ADMIN, MANAGER, OWNER | `{queue, couriers, trips, serverTime}`. `queue` — shu kungacha yetkazilishi kerak bo'lgan `READY` va `FAILED` (shoshilinchi oldin): `lat/lng`, `totalPacks`, `total`, `paymentMethod`, `late`, `version`. `trips` — tugamagan reyslar (`PLANNED`/`ACTIVE`): buyurtmalar, `totalPacks`, `cashToCollect` (naqd, faollar) |
| GET | `/admin/couriers` | ADMIN, MANAGER, OWNER | faol kuryerlar: holat, yuklama (buyurtma/yashik), bugun yetkazgani |
| POST | `/admin/dispatch/assign` | ADMIN, MANAGER, WAREHOUSE | `{courierId, orders:[{id, version}]}` (1–30, takrorsiz) → `{tripId, assigned:[id], failed:[{id, code, message}]}`. Har biri alohida o'tadi; `FAILED` → `READY` → `ASSIGNED` |
| POST | `/orders/:id/assign` | ADMIN, MANAGER, WAREHOUSE | `{courierId, version}` — bittasi yoki kuryerni almashtirish; xato bo'lsa o'z kodi bilan (400/404/409) |

Reys: kuryerga berilganda kuryerning shu kundagi `PLANNED` reysi (yo'q bo'lsa yangisi). Almashtirish yoki `→ READY` da eski reys bo'sh qolsa o'chiriladi.

## Xodimlar (admin qo'shadi va parol beradi)
| Metod | Yo'l | Kim | Izoh |
|---|---|---|---|
| GET | `/admin/users?role=&q=` | ADMIN | `{items[{id, role, fullName, phone, vehicle, courierStatus, isActive, mustChangePassword, lastSeenAt, createdAt}]}` — faqat AGENT, WAREHOUSE, COURIER, MANAGER (ADMIN/OWNER/VENDOR ko'rinmaydi). `q` — ism yoki telefon (≥3 raqam) |
| POST | `/admin/users` | ADMIN | `{role, fullName, phone?, login?, password (≥8), vehicle? (faqat COURIER), mustChangePassword=false}` → 201. Telefon ham, login ham ixtiyoriy — kamida bittasi. Band bo'lsa 409 `CONFLICT` (`details.field`: `phone` / `login`). Parol audit jurnaliga yozilmaydi |
| PATCH | `/admin/users/:id` | ADMIN | `{fullName?, phone?\|null, login?\|null, vehicle?, isActive?}` (ikkalasini olib tashlab bo'lmaydi — 400). Bloklash, telefon yoki login o'zgarsa — xodim sessiyalari darhol yopiladi |
| POST | `/admin/users/:id/password` | ADMIN | `{password, mustChangePassword=false}` — yangi parol, eski sessiyalar yopiladi |
| POST | `/admin/users/:id/access-code` | ADMIN | B25: `{code?}` — 5 raqamli maxfiy kod (berilmasa server yaratadi; 11111/12345 kabi oson kod — 400; boshqa hodimda bor — 409). Javob `{code, setAt}` — kod faqat shu yerda ko'rinadi. Faqat AGENT/WAREHOUSE/COURIER. `staffUser.accessCodeSetAt` |
| GET | `/admin/devices?filter=blocked\|active&userId=` | ADMIN | Hodim qurilmalari: `blocked` — murojaatlar (murojaatdagi telefon bo'yicha hodim taniladi), `active` — tasdiqlangan qurilmalar. `{items, blockedCount}` |
| POST | `/admin/devices/:id/unblock` | ADMIN | Blokdan ochish: hisoblagich 0, holat `PENDING` — hodim yana kod oynasini ko'radi |
| POST | `/admin/devices/:id/revoke` | ADMIN | Tasdiqlangan qurilmani bekor qilish — shu qurilmadagi sessiyalar yopiladi |

Xodim admin bergan parol bilan o'z ilovasiga kiradi (`POST /auth/login`): Agent → `/diler/`, Omborchi → `/ombor/`, Kuryer → `/kuryer/`, Menejer → `/admin/`.

## Kuryer (B14)
Holat o'zgarishi — yagona `POST /orders/:id/transition` (COURIER faqat o'ziga biriktirilganlarini ko'radi va o'tkazadi). Kuryerga xos maydonlar (`packages/shared/src/courier.ts`, `orderTransitionSchema`):
- hammasiga ixtiyoriy `geo: {lat, lng, accuracyM?}` → `order_events.lat/lng`, admin uchun `meta.distanceM` (magazingacha masofa; dilerga ko'rinmaydi).
- `ACCEPTED` / `ON_THE_WAY`: reys `ACTIVE`, kuryer `BUSY`. Sozlama `courier_accept_is_departure=true` bo'lsa `ASSIGNED → ON_THE_WAY` bitta qadam (`ACCEPTED` avtomatik yoziladi).
- `DELIVERED`: `cashCollected` (faqat CASH — majburiy; kutilgandan farq qilsa `note` majburiy, boshqa to'lovda > 0 — 400), `proofPhotoKey` (`courier_photo_required`), `signatureKey` (`courier_signature_mode`: off/optional/required), `receivedBy` (≤ 80), `delivered:[{productId, qty}]` — kam topshirilgan qatorlar (qolgani band'dan chiqariladi, summa qayta hisoblanadi; hammasi 0 — 409). Qarz jurnali: `ORDER_DEBIT −total`, `PAYMENT_CASH +naqd`, `shops.balance += naqd − total`; `paidAmount`, `paymentStatus`. Reysda faol buyurtma qolmasa — `DONE`, `cashTotal`.
- `FAILED`: `failReason` (CLOSED, NO_ANSWER, REFUSED, WRONG_ADDRESS, OTHER — OTHER uchun `note` majburiy). Yuk band qoladi (ombor/admin `READY` ga qaytaradi).

| Metod | Yo'l | Rol | Izoh |
|---|---|---|---|
| GET | `/courier/orders` | COURIER | `{items, courierStatus, config{acceptIsDeparture, signatureMode, photoRequired, receiptEnabled}, cashOnHand, serverTime}`. Karta: magazin, manzil, `lat/lng`, oraliq, `late` (oraliq tugagan), `cashToCollect`, yashik, `weightKg`, agent telefoni. Tartib: yo'ldagi, qabul qilingan, yangi |
| GET | `/courier/orders/:id` | COURIER | + `items`, `allowedTransitions`, `deliveredAt`, `cashCollected`, `failReason`. Boshqa kuryerniki — 404 |
| GET | `/courier/cash?date=` | COURIER | kun (Toshkent) bo'yicha naqd buyurtmalar: `{total, onHand, handedOver, orders[{amount, expected, handedOver}]}` |
| GET | `/courier/history?page=` | COURIER | yakunlanganlar (DELIVERED/FAILED), 30 tadan, `hasMore` |
| PATCH | `/courier/status` | COURIER | `{status: FREE\|OFF}`. Faol buyurtma bo'lsa OFF — 409; FREE so'ralsa va faol bo'lsa — BUSY |
| POST | `/courier/location` | COURIER | `{lat, lng, accuracyM?}` → `{saved}`. Faqat oxirgi nuqta (`courier_live`); 20 s dan tez — `saved:false`; GPS qurilma (B15) yaqinda yozgan bo'lsa — bosmaydi. Ilova faqat yo'lda, 30 s da bir yuboradi |
| POST | `/courier/proof-photos` | COURIER | rasm (WebP/JPEG/PNG, ≤ 2 MB, xom tana) → `{key, url}` |
| POST | `/courier/signatures` | COURIER | imzo PNG → `{key, url}` |
| GET | `/files/proofs/:name`, `/files/signatures/:name` | COURIER, ADMIN, MANAGER, OWNER, ACCOUNTANT | dalil fayllari |
| POST | `/admin/trips/:id/handover` | ADMIN, MANAGER | reys naqdi kuryerdan qabul qilindi → `{id, cashTotal, handedOverAt}`; qayta — 409 |
| POST | `/orders/:id/receipts` `{kind: DELIVERY}` | COURIER | yetkazish cheki (admin `receipt_enabled_courier` yoqqan bo'lsa, faqat DELIVERED): `cashCollected`, `debtAfter` (magazin qarzi), `receivedBy`. Kuryer ORDER chek bera olmaydi, agent DELIVERY bera olmaydi |

## Jonli kuzatuv (B15, docs/11)

Joylashuv faqat kuryer telefonidan (SAVOLLAR #96).

| Metod | Yo'l | Rol | Izoh |
|---|---|---|---|
| PATCH | `/courier/status` | COURIER | `{status: FREE\|OFF, consent?: true}`. Birinchi «Ishdaman» — rozilik shart, aks holda 409 `TRACKING_CONSENT_REQUIRED` |
| POST | `/courier/location` | COURIER | `{lat, lng, accuracyM?, speedKmh?, course?, t?}`. «Dam» — 409 `COURIER_OFF_DUTY`; hududdan tashqari / > 200 km/soat sakrash / 4 s dan tez — `{saved:false, reason}` |
| GET | `/admin/tracking/live` | ADMIN, MANAGER, OWNER | Kuryerlar: oxirgi nuqta, rang (`delivering/free/stopped/lost/overspeed`), faol buyurtmalar, naqd; bugungi ogohlantirishlar |
| GET | `/admin/tracking/:courierId/trail?date=` | ADMIN, MANAGER, OWNER | Kunlik iz (soddalashtirilgan), to'xtashlar, yetkazishlar, km, harakat/to'xtash vaqti |
| GET | `/admin/tracking/report?from&to` | ADMIN, MANAGER, OWNER | ≤ 31 kun; har kuryer — km, vaqt, yetkazdi/yetkazilmadi |
| GET | `/orders/:id/tracking` | AGENT (faqat o'z buyurtmasi), ADMIN, MANAGER, OWNER | Faqat `ON_THE_WAY`; aks holda 404. Bosqich, masofa, ETA, "sizdan oldin N ta" |
| GET | `/public/receipts/:code/tracking` | ochiq | Chek havolasi (`/c/:code`) — faqat shu buyurtma, faqat yo'lda |

- Qabul qilish (`ASSIGNED → ACCEPTED/ON_THE_WAY`) «Dam» holatida — 409 `COURIER_OFF_DUTY` (SAVOLLAR #97). Ko'rish va bildirishnoma ishlayveradi.
- Geofence: ≤ 1 km — "Yaqinlashmoqda", ≤ 150 m — "Yetib keldi" (`order_tracking`, bir marta; agentga bildirishnoma).
- Ogohlantirishlar (`tracking_alerts`): `SIGNAL_LOST` (yo'lda > 5 daq, har daqiqa server tekshiradi), `LONG_STOP` (> 15 daq), `OVERSPEED` (sozlama `tracking_overspeed_kmh`, standart 90), `GEOFENCE_ARRIVED`.
- `positions` — `positions_keep_days` (standart 90) kundan eskisi kuniga bir o'chiriladi.

## Admin
| GET | `/admin/orders` | ADMIN, MANAGER, OWNER | B11: `?view=active\|all&status=A,B&dateFrom&dateTo&agentId&courierId&paymentMethod&q&page&limit≤300` → `{items[karta: agent, courier, farFromShop, lastEvent{to, actorName, actorRole, at}, version], total, page, agents, couriers, serverTime}`. `q` — raqam, magazin, egasi, telefon (≥4 raqam) |
| GET | `/admin/orders/:id` | ADMIN, MANAGER, OWNER | `{order, shop{debt, creditLimit, creditAvailable, ordersCount, landmark, status}, agent, distanceM, farFromShop, adminNote, stock[{productId, onHand, reserved, available, heldByOrder}], editable, canForce, requireAdminConfirmation}` |
| PATCH | `/admin/orders/:id/note` | ADMIN, MANAGER | ichki izoh `{note}` (dilerga ko'rinmaydi; versiya o'zgarmaydi). 204 |
| GET/POST/PATCH | `/admin/dealers[/:id]` | ADMIN, MANAGER | limit, narx turi, holat |
| GET | `/admin/couriers` | ADMIN, MANAGER | holat, bugungi yuklama |
| POST | `/admin/payments` | ADMIN, MANAGER | `{dealerId, amount, method, orderId?, note}` |
| POST | `/admin/trips/:id/handover` | ADMIN | kuryer kassasini qabul qilish. B64: kam berilsa izoh majburiy, farq kuryer hisobiga qarz (`staff_debts`) |
| GET | `/admin/staff-cash` | ADMIN, MANAGER, ACCOUNTANT, OWNER | B64: kuryerdan boshqa xodimlar qo'lidagi naqd `{items: [{userId, name, role, expected, entries, since}]}` |
| POST | `/admin/staff-cash/:userId/handover` | ADMIN, MANAGER, ACCOUNTANT | B64: `{counted?, accountId?, note?}` — kassaga qabul; kam bo'lsa izoh majburiy, farq qarz bo'ladi |
| GET | `/admin/staff-debts` | ADMIN, MANAGER, ACCOUNTANT, OWNER | B64: xodimlar qarzi `{items: [{userId, name, role, outstanding, items[]}]}` |
| POST | `/admin/staff-debts/:userId/pay` | ADMIN, MANAGER, ACCOUNTANT | B64: `{amount, accountId?, note?}` — eskisidan boshlab yopiladi, kassaga kiradi |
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

### Telegram bot (B16, docs/12; B27 — docs/16 §8)
| GET | `/admin/telegram` | ADMIN | bot holati, guruhlar, navbat (tokensiz) |
| PUT/DELETE | `/admin/telegram/token` | ADMIN | ulash (`getMe` → `setWebhook`) / uzish |
| GET | `/admin/telegram/keys` | ADMIN | B27: hodim turi kalitlari `[{role: ADMIN\|AGENT\|WAREHOUSE\|COURIER, key\|null, rotatedAt}]` (`no-store`). Bazada AES-256-GCM + SHA-256 xesh |
| POST | `/admin/telegram/keys/:role` | ADMIN | B27: kalit yaratish/yangilash — eski kalit darhol ishlamaydi, mavjud bog'lanishlar saqlanadi. Audit `TELEGRAM_KEY_ROTATED` (kalitsiz) |
| GET | `/admin/telegram/users` | ADMIN | B27: ulangan hodimlar `{id, fullName, role, username, phone, linkedPhone, phoneChanged, linkedAt}`; `phoneChanged` — ilovadagi raqam bog'langandan keyin o'zgargan |
| DELETE | `/admin/telegram/users/:id` | ADMIN | B27: bog'lanishni uzish. 204 |
| GET/PUT | `/admin/telegram/personal-routes` | ADMIN | B27 (R27): shaxsiy xabar matritsasi `{event, target: ADMINS\|AGENT\|WAREHOUSE\|COURIER, enabled}`; hodisa shu turga bormasa — juftlik yo'q (saqlanmaydi) |
| POST | `/admin/telegram/purge` | ADMIN | B27 (R26): bot yuborgan bildirishnomalarni oxirgi 47 soatdan o'chirish → `{deleted, failed}` |
| POST | `/telegram/webhook` | `X-Telegram-Bot-Api-Secret-Token` | B27: shaxsiy chatda `/start` → kalit (matn yoki `/start KALIT`) → `request_contact` → raqam ilovadagi shu turdagi faol hodimniki bo'lsa bog'lanadi, aks holda rad. Noto'g'ri kalit 5 marta → chat 1 soat blok. Admin buyruqlari: `/holat`, `/tozalash`, `/sozlash` |

## Obuna (B07, docs/09)
Obuna `SUSPENDED` bo'lsa, quyidagilardan boshqa **barcha** `/api/v1/*` so'rovlar `402 SUBSCRIPTION_EXPIRED` (`details.reason`) qaytaradi. Istisnolar: `/health`, `/auth/*`, `/license/status`, `/vendor/*`. Holat serverda 60 s keshlanadi.

| Metod | Yo'l | Rol | Izoh |
|---|---|---|---|
| GET | `/license/status` | hamma | `{state, reason, paidUntil, daysLeft, graceEndsAt, graceDaysLeft, fee, recentPayments}`. `fee` va oxirgi 5 to'lov faqat ADMIN/OWNER/VENDOR ga, boshqalarga `null` |
| GET | `/license/payments` | ADMIN, OWNER | to'lovlar tarixi (faqat ko'rish) |
| GET | `/about` | hamma (kirgan) | B50: "Ilova haqida" `{title, text, telegram, updatedAt}`; null — standart matn |
| PUT | `/vendor/about` | VENDOR | B50: `{title, text, telegram}` — faqat obuna nazoratchisi o'zgartiradi (audit `about.update`) |
| GET | `/vendor/subscription` | VENDOR | holat + mijoz, tarif, summa, imtiyozli kunlar, blok, oxirgi hodisalar |
| PATCH | `/vendor/subscription` | VENDOR | `{monthlyFee?, graceDays? (0–30), plan?}` |
| POST | `/vendor/subscription/extend` | VENDOR | `{months 1–24, amount, method, paidAt YYYY-MM-DD, note?}`. Muddat o'tmagan bo'lsa `paid_until` dan, o'tgan bo'lsa (yoki imzo buzilgan bo'lsa) bugundan |
| POST | `/vendor/subscription/lock` · `/unlock` | VENDOR | `{reason}` — qo'lda bloklash / chiqarish |
| PUT | `/vendor/subscription/nav` | VENDOR | B64: `{hidden}` — admin ilovasidagi «Obuna» tugmasini yashirish/ko'rsatish (obunaning o'ziga ta'sir qilmaydi) |
| GET | `/vendor/payments` | VENDOR | to'lovlar |
| GET | `/vendor/payments/:id/receipt.pdf` | VENDOR, ADMIN | kvitansiya (A5 PDF) |
| GET | `/vendor/usage` | VENDOR | faqat sonlar: magazinlar, dilerlar, faol foydalanuvchilar, rollar, oylik buyurtmalar soni (summasiz) |
| GET | `/vendor/health` | VENDOR | versiya, uptime, baza, 24 soatdagi xatolar, oxirgi migratsiya |
| GET | `/vendor/system` | VENDOR | B99: hosting resurslari — disk (quota → `HOSTING_DISK_LIMIT_MB` → fayl tizimi), RAM (cgroup → tizim), ilova RSS, protsessor yuklamasi, baza/rasmlar/zaxira hajmi; 30 s kesh, `no-store` |

`subscription` yozuvi `LICENSE_SECRET` bilan HMAC-SHA256 imzolanadi (`paid_until`, `grace_days`, `manual_lock`, tarif). Bazada qo'lda o'zgartirilsa → `SUSPENDED` (`TAMPER`), `TAMPER_DETECTED` hodisasi va VENDOR'ga Telegram. PATCH/lock/unlock buzilgan yozuvda `409`; faqat uzaytirish (bugundan) tiklaydi.

## Cron (cPanel → `curl -s -H "X-Cron-Key: ..." https://diler.barff.uz/api/v1/cron/tick`, har daqiqa)
- bildirishnoma navbatini yuborish (push, Telegram)
- 30 daq qolib ketgan NEW, 15 daq qabul qilinmagan ASSIGNED → eslatma
- qoldiq `min_level` dan past → adminga
- muddati o'tgan refresh tokenlarni tozalash

### B75: bonus

- `GET /admin/settings/bonus` (ADMIN, MANAGER, OWNER) → `{ enabled, everyPacks, bonusPacks }`.
- `PUT /admin/settings/bonus` (faqat ADMIN, audit `settings.bonus`) — o'sha shakl.
- `GET /agent/config` → `bonus` maydoni (`enabled` — admin ruxsati).
- `POST /orders`, `PATCH /orders/:id` — `applyBonus?: boolean`. Bonusni server hisoblaydi:
  har mahsulot `floor(qtyPacks ÷ everyPacks) × bonusPacks`, alohida qator `isBonus: true`,
  `unitPrice = lineTotal = 0`.
- `PATCH /auth/me { prefs: { bonusMode } }` — agentning "Bonus" sozlamasi.

### B76: chegirma

- `GET /admin/settings/discount` (ADMIN, MANAGER, OWNER) → `{ enabled, products: [{ productId, pct }], tiers: [{ minPacks, pct }] }` (foiz 1–90).
- `PUT /admin/settings/discount` (faqat ADMIN, audit `settings.discount`) — o'sha shakl.
- `GET /agent/config` → `discount`.
- Buyurtmada server hisoblaydi: `discount` = mahsulot foizlari + (qolgan summaning) eng katta mos pog'ona foizi; `total = subtotal − discount`.

### B77: nakladnoylar

- `orderSummary.invoiceNo` — nakladnoy tartib raqami (o'zgarmas).
- `GET /invoices?q=&before=&limit=` (ADMIN, MANAGER, ACCOUNTANT, OWNER, WAREHOUSE, COURIER, AGENT —
  ko'rish doirasi `invoice.pdf` bilan bir xil) → `{ items: [{ orderId, invoiceNo, number, createdAt,
  shopName, agentName, packs, total, status }], next }`.
- `GET /invoices/register?from=YYYY-MM-DD&to=YYYY-MM-DD&format=json|xlsx|pdf` (ADMIN, MANAGER,
  ACCOUNTANT, OWNER) — davr ≤ 366 kun; bekor qilingan/rad etilganlar kirmaydi.

### B89: bonuslar bo'limi

- `GET /orders/:id/invoice.pdf` — endi bonus qatorlarisiz (faqat pullik mahsulotlar).
- `GET /orders/:id/bonus-invoice.pdf` (`invoice.pdf` bilan bir xil rollar va ko'rish doirasi) —
  "BONUS NAKLADNOY № …", faqat bonus qatorlari; bonus bo'lmasa 404.
- `GET /bonuses?from&to&format=json|xlsx|pdf` (ADMIN, MANAGER, ACCOUNTANT, OWNER) → `{ from, to,
  orders: [{ orderId, invoiceNo, number, createdAt, shopName, agentName, status, packs, lines }],
  products: [{ productId, name, volumeMl, measureUnit, packs, orders }], totals: { orders, shops,
  packs } }`. Bekor/rad qilinganlar kirmaydi.
- `GET /agent/home` → `bonus: { today, month, monthOrders }` (agent bergan bonus bloklari).
- `bonusProductId` — har ikkala usulda: tanlansa butun bonus (kattasi) shu mahsulotdan bitta qatorda.

### B98: Face ID (WebAuthn passkey) — faqat SMY Control (VENDOR)

- `POST /auth/passkey/register/options` (VENDOR) → `{ options, ticket }` — brauzerga
  `PublicKeyCredentialCreationOptionsJSON` (platform, `userVerification: required`); `ticket` —
  imzolangan 5 daqiqalik chipta (challenge serverda saqlanmaydi).
- `POST /auth/passkey/register/verify` (VENDOR) body `{ ticket, response, label? }` → 201
  `{ id, label, createdAt, lastUsedAt }`; audit `passkey.create`. Chipta bir martalik.
- `POST /auth/passkey/login/options` (ochiq, rate-limit) → `{ options, ticket }`.
- `POST /auth/passkey/login/verify` (ochiq, 10/daq) body `{ ticket, response }` → `/auth/login`
  javobi bilan bir xil (+ refresh cookie). Faqat VENDOR kaliti; xato — 401 `INVALID_CREDENTIALS`.
- `GET /auth/passkeys` (VENDOR) → `{ items }`; `DELETE /auth/passkeys/:id` (VENDOR, faqat o'ziniki)
  → `{ ok }`, audit `passkey.delete`.
- `rpID` — so'rov domeni (`diler.barff.uz`), origin `https://<domen>`. Jadval: `passkeys`
  (migratsiya `0032_b98_passkeys`).

### B97: tozalash menyulari va USB kalit

- `GET /admin/setup-controls` (ADMIN) → `{ mockPurge, fullReset, usbKey }`.
- `GET/PUT /vendor/setup-controls` (VENDOR) → `{ mockPurge, fullReset, keyCreatedAt }`; PUT body
  `{ mockPurge, fullReset }`, audit `vendor.setup_controls`.
- `POST /vendor/setup-controls/key` (VENDOR) → 201 `{ fileName, content, createdAt }` — yangi
  kalit (eskisi bekor), `cache-control: no-store`, audit `vendor.reset_key`.
- `POST /admin/mock-data/purge` — menyu o'chiq bo'lsa 403 `details.disabled`.
- `POST /admin/data-reset` — qo'shimcha `usbKey` (kalit fayli matni); o'chiq — 403
  `details.disabled`; kalit yo'q/noto'g'ri — 403 `details.usbKey: NOT_SET|MISSING|INVALID`.

### B95: davlat va domen cheklovi (faqat VENDOR boshqaradi)

- `GET /vendor/region` → `{ settings: { ipCheck, countries: { UZ, TJ, RU, OTHER }, domainLock,
  mapUzOnly }, you: { ip, country, host }, youWouldBeBlocked, dataDate, blocked: [{ at, ip,
  country, host, reason: COUNTRY|DOMAIN, path }] }`.
- `PUT /vendor/region` (body — `settings`) → shu javob; audit `vendor.region`.
- Cheklov: VENDOR bo'lmagan har so'rov (obuna istisnolaridan tashqari) — `402
  SUBSCRIPTION_EXPIRED`, `details: { region: COUNTRY|DOMAIN, country }`.
- `GET /license/status` → qo'shimcha `region: { blocked, country, mapUzOnly }`; bloklangan
  bo'lsa `state: SUSPENDED, reason: REGION`.
- `POST /shops`, `PATCH /shops/:id` — `mapUzOnly` yoqiq bo'lsa nuqta O'zbekistondan tashqarida —
  400 `VALIDATION_ERROR`.

### B94: zaxira nusxalar (faqat ADMIN)

- `GET /admin/backups` → `{ items: [{ name, bytes, createdAt }], keep, nextAutoAt, busy }`.
- `POST /admin/backups` → 201 `{ name, bytes, createdAt, tables, rows, files }` (baza + rasmlar).
- `GET /admin/backups/:name` → `application/gzip` fayl. Nom faqat `barff-YYYYMMDD-HHMMSS.sql.gz`.
- `POST /admin/backups/:name/restore` `{ confirm: "TIKLASH", password }` → `{ restored,
  safetyBackup, statements, files }`. Avval tekshiruv va joriy holat zaxirasi; tiklash paytida
  boshqa so'rovlar 503; keyin migratsiyalar.
- `POST /admin/backups/upload` (xom `application/gzip`, ≤ 500 MB) → 201 `{ name, bytes, createdAt,
  takenAt, tables, files }`; begona/chala fayl — 400, saqlanmaydi.
- Kunlik avtomatik zaxira: API jarayoni (soatiga) va `/cron/tick`.

### B93: to'liq tozalash — ish izlari

- `POST /admin/data-reset` endi har doim: `doc_counters` (nakladnoy raqami 1 dan), `auth_throttle`,
  `password_resets`, `audit_logs` (faqat `setup.full_reset` yozuvi qoladi) va yuklangan ish fayllari
  (yuk/yetkazish rasmi, imzo, xarajat cheki). Qolgan magazinlar: `balance=0`, `creditBlocked=false`.
- `GET /documents/manifest` → `resetAt: string|null` — oxirgi to'liq tozalash vaqti; qurilma arxivi
  shu o'zgarsa o'zini tozalaydi.

### B92: tanlab tozalash

- `GET /admin/data-reset` → qo'shimcha `chat` (xabarlar soni), `stock` (qoldig'i bor pozitsiyalar).
- `POST /admin/data-reset` `{ confirm: "NOLDAN", keep?: ("staff"|"products"|"shops"|"stock"|"chat")[] }`
  (standart `["staff","products"]` — B65 xatti-harakati). Buyurtma/to'lov/kassa/qarz tarixi har doim
  o'chadi; tozalayotgan admin, SMY, sozlamalar, narx ro'yxatlari, obuna, audit har doim qoladi.
  Mahsulot o'chsa — kategoriyalar va qoldiq ham. Javob: `{ backupFile, keep, deleted: { orders,
  payments, shops, users, products, chat } }`.

### B91: bonus qiymati, agent bonuslari

- `GET /bonuses` — endi AGENT ham (faqat o'z buyurtmalari). `lines[].unitPrice`, `lines[].value`,
  `orders[].value`, `products[].value`, `totals.value` — bonus qiymati (so'm) = blok × shu
  buyurtmadagi pullik qatorning bir blok narxi (topilmasa 0). PDF/Excel'da "Qiymati" ustuni.
- `GET /agent/home` → `bonus.monthValue`, `bonus.todayValue`.
- `bonus-invoice.pdf` — narx va summa ko'rsatiladi, "Bonus qiymati" va "To'lanadi: 0".

### B90: ish vaqti

- `GET /admin/settings/schedule` (ADMIN, MANAGER, OWNER), `PUT` (ADMIN, auditga yoziladi) →
  `{ workingDays: number[] (1 = dushanba … 7 = yakshanba, kamida 1), orderCutoffTime: "HH:MM",
  deliverySlots: ["09:00-12:00", …] (1–8 ta) }`. Agent `GET /agent/config` da shu qiymatlar.

### B81: bonus usuli

- `bonusRule.scope`: `product` | `order` (standart `product`). `GET/PUT /admin/settings/bonus`, `GET /agent/config`.
- `POST /orders`, `PATCH /orders/:id` — `bonusProductId?` (`order` usulida bonus shu mahsulotdan; savatda bo'lmasa — eng ko'p olingani).

### B80: analitika

- `GET /analytics?period=day|week|month|quarter` (standart `week`) — AGENT (o'z buyurtmalari), ADMIN/MANAGER/ACCOUNTANT/OWNER (hammasi). Javob: `analyticsSchema` (`packages/shared/src/analytics.ts`): `sales`, `money`, `days`, `products` (top-10, rasm), `shops` (top-10), `agents` (top-10, agentga bo'sh).

### B82: bonus — ikki mustaqil qoida

- `GET/PUT /admin/settings/bonus`, `GET /agent/config` → `bonus: { product: {enabled, everyPacks, bonusPacks}, order: {enabled, everyPacks, bonusPacks} }` (B81 dagi `enabled/everyPacks/bonusPacks/scope` o'rniga). Ikkalasi yoqilsa bonus qatorlari qo'shiladi (bir mahsulot — bitta qator).
