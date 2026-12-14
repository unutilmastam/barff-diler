# 12 — Telegram bot (admin ilovasidan ulanadi)

> **v2:** bu hujjatda "diler/mijoz o'zi buyurtma beradi" deb yozilgan joylar eskirgan. Diler — savdo agenti (`AGENT`), mijoz — magazin (`shops`, login yo'q). Zid kelsa `docs/00-V2-OZGARISHLAR.md` ustun.

Zavod o'z Telegram botini **@BotFather** da yaratadi va tokenini **Admin ilovasi → Sozlamalar → Telegram bot** bo'limiga qo'yadi. Serverga kirish, `.env` yoki dasturchi kerak emas.

## 1. Ulash jarayoni (Admin ilovasida)

```mermaid
flowchart LR
  A["@BotFather → /newbot\ntoken olinadi"] --> B["Admin: Sozlamalar →\nTelegram bot → token qo'yish"]
  B --> C["Server: getMe\n(token tekshiruvi)"]
  C -->|to'g'ri| D["setWebhook\n+ maxfiy kalit\n+ buyruqlar menyusi"]
  D --> E["Holat: Ulandi ✓\n@barff_diler_bot"]
  C -->|xato| F["Token noto'g'ri"]
```

Ekran (`/admin/settings/telegram`) — qadam-baqadam karta ko'rinishida:
1. **Yo'riqnoma:** "@BotFather ni oching → /newbot → nom bering → tokenni nusxalang". @BotFather tugmasi `https://t.me/BotFather` ni ochadi.
2. **Token maydoni** (parol kabi yashirin, "ko'rsatish" ikonkasi) → **"Ulash"**.
   - Server `getMe` bilan tekshiradi va bot nomi, username va rasmini ko'rsatadi.
   - `setWebhook` → `https://diler.barff.uz/api/v1/telegram/webhook` (`secret_token` bilan) chaqiriladi.
   - `setMyCommands` bilan rolga qarab buyruqlar menyusi o'rnatiladi.
3. **Guruhlar:**
   - **Adminlar guruhi** va **Ombor guruhi**: "Guruhni ulash" bosilganda bir martalik kod chiqadi (masalan `BRF-7K2Q`). Botni guruhga qo'shib, guruhga `/ulash BRF-7K2Q` yoziladi va guruh ulanadi.
   - Ixtiyoriy: **Kuryerlar guruhi**, **Moliya guruhi**.
4. **Holat paneli:** bot holati (ulandi / xato / o'chirilgan), webhook oxirgi muvaffaqiyatli vaqti, oxirgi xato, ulangan guruhlar va foydalanuvchilar soni.
5. **Tugmalar:** "Sinov xabari yuborish", "Tokenni almashtirish", "Botni uzish" (`deleteWebhook`, token o'chiriladi).
6. **Bildirishnoma sozlamalari:** qaysi hodisa qaysi guruhga ketishi (docs/01 §8 matritsasi, yoqish/o'chirish tugmalari bilan).

Ruxsat: faqat `ADMIN`. Token **hech qachon qayta ko'rsatilmaydi**, faqat oxirgi 4 belgisi (`…x7Qa`).

## 2. Foydalanuvchilarni ulash (shaxsiy xabarlar)

> **B27 (docs/16 §8, R23–R27) — asosiy usul: kalit + telefon.** Admin **Telegram bot → Hodim kalitlari** da har bir hodim turiga (Admin, Agentlar, Omborchilar, Kuryerlar) bitta kalit yaratadi (`XXXX-XXXX-XXXX`). Hodim botga `/start` yozadi → kalitni yuboradi → **«Telefon raqamni yuborish»** tugmasini bosadi (`request_contact` — Telegram hisobining haqiqiy raqami, qo'lda yozib bo'lmaydi). Raqam ilovadagi **shu turdagi faol hodimning** raqamiga mos kelsa — ulanadi, aks holda bot rad etadi. Kalit yangilansa eski kalit ishlamaydi, ulanganlar qoladi. Ilovadagi raqam keyin o'zgarsa — admin ro'yxatida "qayta ulash kerak" belgisi. Admin kaliti bilan ulangan admin botda `/holat`, `/tozalash` (bot xabarlarini o'chirish, Telegram cheklovi — 48 soat), `/sozlash` buyruqlarini oladi. Qaysi xabar qaysi hodim turiga shaxsiy yuborilishi — **Shaxsiy xabarlar** matritsasi. Guruhlar (§1.3) endi **ixtiyoriy**. Quyidagi ilova orqali ulash ham ishlaydi (ilovaga kirgan hodim — tasdiqlangan).
Har bir foydalanuvchi (diler, kuryer, omborchi, admin) o'z ilovasida **Profil → "Telegram'ni ulash"** ni bosadi:
- `https://t.me/<bot>?start=<bir martalik kod, 10 daqiqa amal qiladi>` ochiladi → botda "Start" → hisob bog'lanadi (`users.telegram_chat_id`).
- Ilovada: "Ulandi ✓ @username", "Uzish" tugmasi.
- Botda `/start` kodsiz bosilsa: "Ilovadagi Profil → Telegram'ni ulash tugmasini bosing" va ilovalarga havola.

## 3. Bot nima qiladi

### Hamma uchun
| Buyruq | Natija |
|---|---|
| `/start` | salomlashuv, hisob holati |
| `/ilova` | o'z ilovasiga havola tugmasi |
| `/til` | uz / ўз / ru |

### Diler
- **Bildirishnomalar:** tasdiqlandi / rad etildi (sabab), tayyor, kuryerga berildi, yo'lda (kuryer ismi, telefoni), yaqinlashdi, yetib keldi, yetkazildi, to'lov qabul qilindi, qarz eslatmasi.
- `/buyurtmalar` — faol buyurtmalar (raqam, holat, summa) + "Ilovada ochish" tugmasi.
- `/balans` — balans, qarz, limit qoldig'i.
- `/qayta` — oxirgi buyurtmani qayta berish (ilovada savatga qo'shadi).

### Admin / menejer (shaxsiy va Adminlar guruhi)
- **Yangi buyurtma** kartasi: diler, tarkib, summa, to'lov usuli, qarz/limit, manzil (Yandex havolasi) + inline tugmalar: **[✓ Tasdiqlash] [✕ Rad etish] [Ilovada ochish]**.
  - Tasdiqlash botdan ham ishlaydi: server o'sha `order-machine` va RBAC orqali o'tkazadi, tugmani kim bosganini tekshiradi (Telegram hisobi ADMIN/MANAGER foydalanuvchiga bog'langan bo'lishi shart).
  - Rad etish: bot sababni so'raydi (tayyor variantlar + erkin matn).
  - Bosilgandan keyin xabar tahrirlanadi: "✓ Tasdiqlandi — Dilshod A., 09:26". Guruhdagi boshqalar ikkinchi marta bosa olmaydi.
- Kamomad, tayyor, yetkazilmadi, kuryer 15 daqiqada qabul qilmadi, qarz limiti oshdi, GPS ogohlantirishlari.
- `/bugun` — kunlik qisqa hisobot (buyurtmalar, savdo, to'lovlar, yo'ldagilar).
- Har kuni 20:00 da (sozlanadi) — kunlik hisobot guruhga.

### Ombor (shaxsiy va Ombor guruhi)
- Yangi topshiriq (tasdiqlangan buyurtma): tarkib ro'yxati, yetkazish vaqti + [Ilovada ochish].
- `/navbat` — yig'ish navbati.
- Har kuni ertalab 08:00 da — kunlik yig'ish ro'yxati (qaysi mahsulotdan nechta yashik).

### Kuryer
- Yangi topshiriq: manzil, yuk, vaqt, **to'lov bloki** (to'langan / naqd X so'm / qarzga) + [Qabul qilish] [Xaritada ochish].
  - "Qabul qilish" botdan ham ishlaydi (`ACCEPTED`), keyin Yandex havolasi yuboriladi.
- `/kassa` — bugungi naqd pul.

### Moliya guruhi (ixtiyoriy)
To'lovlar, storno, kunlik kassa yopilishi (Z-hisobot), muddati o'tgan qarzlar ro'yxati (haftasiga bir).

## 4. Texnik tuzilma

- **Webhook** (polling emas): `POST /api/v1/telegram/webhook`, `X-Telegram-Bot-Api-Secret-Token` tekshiriladi. Mos kelmasa 401 qaytariladi.
- Kutubxona: **grammY** (sof JS, native modulsiz).
- **Yuborish navbati:** `notifications` → `telegram_outbox` jadvali, cron har daqiqada yuboradi. Telegram cheklovlariga rioya qilinadi: chatga 1 xabar/s, guruhga 20/daq, 429 bo'lsa `retry_after` kutiladi. Xato bo'lsa 5 martagacha qayta urinadi, keyin `failed`.
- Foydalanuvchi botni bloklasa (403), `telegram_chat_id` tozalanadi, ilovada "Telegram uzilgan" ko'rinadi.
- Xabar formati: HTML parse mode, pul `1 250 000 so'm`, vaqt Asia/Tashkent, foydalanuvchi tilida.
- Inline tugma `callback_data`: `o:<orderId>:<action>:<nonce>` (≤ 64 bayt), nonce bir martalik.
- **Obuna:** tizim `SUSPENDED` holatda bo'lsa, bot faqat "Tizim vaqtincha ishlamayapti" deb javob beradi (docs/09).

### Token xavfsizligi
- Token bazada **AES-256-GCM bilan shifrlangan** holda saqlanadi. Kalit `.env` dagi `SETTINGS_ENCRYPTION_KEY` da, bazaning o'zida emas.
- Token loglarga, API javoblariga va audit `after` maydoniga yozilmaydi (faqat "token o'zgartirildi").
- Token o'zgartirilsa, eski webhook o'chiriladi va yangisi o'rnatiladi.

### VENDOR (ITcoDe) boti alohida
Obuna eslatmalari ITcoDe'ning **o'z boti** orqali boradi (`.env`: `VENDOR_BOT_TOKEN`, `VENDOR_TELEGRAM_CHAT_ID`). Zavod boti uzilsa yoki o'chirilsa ham obuna xabarlari ishlayveradi. Zavod admini bu sozlamalarni ko'rmaydi.

## 5. Ma'lumotlar bazasi
- `telegram_bot`: `id (=1), bot_id, username, name, token_enc (varbinary), token_last4, webhook_secret_hash, status enum(DISCONNECTED, CONNECTED, ERROR), last_error, last_update_at, connected_by, connected_at`
- `telegram_chats`: `id, chat_id bigint unique, type enum(PRIVATE, GROUP, SUPERGROUP), title, purpose enum(ADMINS, WAREHOUSE, COURIERS, FINANCE, USER) , user_id null, linked_at, is_active`
- `telegram_link_codes`: `code, purpose, user_id null, expires_at, used_at`
- `telegram_outbox`: `id, chat_id, text, reply_markup json null, notification_id null, status enum(PENDING, SENT, FAILED), attempts, next_try_at, tg_message_id null, error, created_at`
- `telegram_event_routes`: `event_type, chat_purpose, enabled` (§1.6 sozlamasi)
- `users.telegram_chat_id`, `users.telegram_username` (mavjud ustun + username)

## 6. API
| Metod | Yo'l | Rol |
|---|---|---|
| GET | `/admin/telegram` | ADMIN — holat, bot ma'lumoti, guruhlar, statistika (tokensiz) |
| PUT | `/admin/telegram/token` | ADMIN — `{token}` → getMe + setWebhook + setMyCommands |
| DELETE | `/admin/telegram/token` | ADMIN — botni uzish |
| POST | `/admin/telegram/test` | ADMIN — `{chatPurpose}` sinov xabari |
| POST | `/admin/telegram/group-code` | ADMIN — `{purpose}` → bir martalik kod |
| DELETE | `/admin/telegram/chats/:id` | ADMIN |
| GET/PUT | `/admin/telegram/routes` | ADMIN — hodisa → guruh |
| POST | `/me/telegram/link` | hamma — deep link kodi |
| DELETE | `/me/telegram` | hamma — uzish |
| POST | `/telegram/webhook` | Telegram (secret token) — obuna middleware istisnosi emas, lekin SUSPENDED da faqat "ishlamayapti" javobi |
