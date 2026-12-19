# 09 — Oylik obuna (litsenziya) tizimi

Tizim BARFF'ga **oylik to'lov asosida** beriladi. Muddat tugab, to'lanmasa tizim to'xtaydi. Ma'lumotlar **o'chirilmaydi**: to'lov qilinishi bilan hammasi joyidan davom etadi.

Boshqaruvchi — **ITcoDe.Uz** (yetkazib beruvchi). Mijoz (zavod admini) obunani o'zi uzaytira olmaydi va o'chira olmaydi.

## 1. Rollar

| Rol | Kim | Nimani ko'radi |
|---|---|---|
| `VENDOR` | ITcoDe.Uz (Bakhrullo) | **Alohida SMY ilovasi** (`/smy/`, v2): muddat, to'lovlar, uzaytirish, bloklash, foydalanish statistikasi |
| `ADMIN`, `OWNER` | zavod | obuna holati, qolgan kun, ogohlantirishlar, to'lov tarixi (faqat ko'rish) |
| boshqalar | diler, ombor, kuryer, buxgalter | hech narsa — faqat to'xtatilganda umumiy ekran |

- `VENDOR` foydalanuvchi **interfeysdan yaratilmaydi**. Uni faqat serverda buyruq bilan yaratish mumkin: `node server.js vendor:create --phone +998917111911`. Zavodning "Xodimlar" ro'yxatida ko'rinmaydi, uni o'chirib yoki o'zgartirib bo'lmaydi.
- `VENDOR` zavodning buyurtma, moliya va dilerlar ma'lumotlarini ko'rmaydi. Faqat statistika: dilerlar soni, oylik buyurtmalar soni, faol foydalanuvchilar.

## 2. Holatlar

```mermaid
stateDiagram-v2
  [*] --> ACTIVE: VENDOR to'lov qayd etdi
  ACTIVE --> EXPIRING: muddat tugashiga ≤ 7 kun
  EXPIRING --> ACTIVE: uzaytirildi
  EXPIRING --> GRACE: muddat tugadi
  GRACE --> ACTIVE: to'landi
  GRACE --> SUSPENDED: imtiyozli kunlar tugadi (standart 3 kun)
  SUSPENDED --> ACTIVE: to'landi → darhol ishlaydi
  ACTIVE --> SUSPENDED: VENDOR qo'lda blokladi
```

| Holat | Tizim ishlaydimi | Admin / direktor ko'radi | Diler, ombor, kuryer |
|---|---|---|---|
| `ACTIVE` | ✓ | — | — |
| `EXPIRING` | ✓ | sariq banner: "Obuna 5 kundan keyin tugaydi" + summa | — |
| `GRACE` | ✓ | qizil banner: "Obuna muddati tugadi. 2 kundan keyin tizim to'xtaydi" | — |
| `SUSPENDED` | ✗ | to'liq ekran: "Obuna muddati tugagan" + summa + ITcoDe kontaktlari + to'lov tarixi | to'liq ekran: "Tizim vaqtincha ishlamayapti. Zavod administratori bilan bog'laning." |

Holat **hisoblanadi**, alohida saqlanmaydi. Uni `paid_until`, `grace_days`, `manual_lock` va joriy vaqtdan `packages/shared/src/subscription.ts` dagi `getSubscriptionState(now, sub)` funksiyasi chiqaradi. Funksiya to'liq unit testlar bilan qoplanadi.

## 3. Serverdagi himoya

1. **Global middleware** (`plugins/subscription.ts`) har bir so'rovdan oldin ishlaydi. `SUSPENDED` holatda `402 SUBSCRIPTION_EXPIRED` qaytaradi. Faqat quyidagilar ochiq qoladi:
   `/health`, `/auth/*`, `/license/status`, `/vendor/*`.
2. Holat xotirada keshlanadi va 60 soniyada bir yangilanadi, shuning uchun bazaga ortiqcha yuk tushmaydi.
3. **Soxtalashtirishdan himoya:** `paid_until`, `plan` va `install_id` maydonlari `LICENSE_SECRET` (faqat serverdagi `.env` da) bilan HMAC-SHA256 imzolanadi. Bazada sana qo'lda o'zgartirilsa, imzo mos kelmaydi va tizim `SUSPENDED` holatga o'tadi (audit + VENDOR'ga Telegram).
4. Cron ishlari (bildirishnomalar, eslatmalar) `SUSPENDED` holatda to'xtaydi. Faqat obuna eslatmalari ishlayveradi.
5. Frontend: `packages/core` dagi API client `402 SUBSCRIPTION_EXPIRED` ni ushlaydi va 4 ilovada ham `SuspendedScreen` ni ko'rsatadi. `GET /license/status` ilova ochilganda va har 5 daqiqada chaqiriladi.

> Server ITcoDe'ning hostmaster.uz hostingida turadi. Mijozda server va `.env` ga kirish yo'q, shuning uchun himoya ishonchli. Agar kelajakda tizim mijozning o'z serveriga o'rnatilsa, qo'shimcha ravishda masofaviy tekshiruv (`license.itcode.uz`) qo'shiladi — B21+.

## 3.1 Davlat va domen cheklovi (B95)
SMY Control → Boshqaruv'dan: IP bo'yicha ruxsat etilgan davlatlar, faqat `barff.uz` domeni,
xarita va magazinlar faqat O'zbekistonda. Bloklangan so'rov — `402` (`details.region`),
`/license/status` → `SUSPENDED / REGION`; ilovalarda "ilova yaratuvchisiga murojaat qiling"
ekrani. VENDOR (SMY Control) hech qachon bloklanmaydi.

## 4. Eslatmalar

| Qachon | Kimga | Kanal |
|---|---|---|
| tugashiga 7, 3, 1 kun qolganda | ADMIN, OWNER | push + Telegram + banner |
| muddat tugagan kuni (GRACE) | ADMIN, OWNER, **VENDOR** | push + Telegram |
| tizim to'xtadi (SUSPENDED) | ADMIN, OWNER, VENDOR | push + Telegram |
| to'lov qayd etildi | ADMIN, OWNER | push + Telegram: "Obuna 08.02.2027 gacha uzaytirildi" |

VENDOR xabarlari ITcoDe'ning alohida boti orqali: `.env` da `VENDOR_BOT_TOKEN` va `VENDOR_TELEGRAM_CHAT_ID`. Zavod admini/direktori obuna xabarlarini zavod botidan (ulangan bo'lsa) va push orqali oladi (docs/12 §4).

## 5. Ma'lumotlar bazasi

### subscription (bitta qator)
| ustun | tur | izoh |
|---|---|---|
| id | int PK | doim 1 |
| install_id | char(26) | o'rnatish identifikatori (ULID) |
| client_name | varchar(160) | "BARFF" |
| plan | varchar(40) | "Standart" |
| monthly_fee | bigint | oylik summa (so'm) |
| paid_until | datetime | shu vaqtgacha to'langan (Asia/Tashkent 23:59) |
| grace_days | tinyint | standart 3 |
| manual_lock | bool | VENDOR qo'lda bloklagan |
| lock_reason | varchar(255) null | |
| signature | char(64) | HMAC |
| updated_at | | |

### subscription_payments
`id, amount, months, method enum(CASH, TRANSFER, CLICK, PAYME, OTHER), paid_at, period_from, period_to, note, created_by (VENDOR), receipt_file_id null`

### subscription_events
`id, type enum(EXTENDED, EXPIRING, GRACE, SUSPENDED, REACTIVATED, LOCKED, UNLOCKED, FEE_CHANGED, TAMPER_DETECTED), meta json, actor_id null, created_at`

## 6. API

| Metod | Yo'l | Rol |
|---|---|---|
| GET | `/license/status` | hamma (login bo'lgan): `{state, paidUntil, daysLeft, graceEndsAt}`. Summa va to'lov tarixi faqat ADMIN/OWNER'ga |
| GET | `/license/payments` | ADMIN, OWNER |
| GET | `/vendor/subscription` | VENDOR |
| POST | `/vendor/subscription/extend` | VENDOR: `{months, amount, method, paidAt, note}`. `paid_until` max(now, paid_until) + N oy, to'lov yozuvi, imzo yangilanadi |
| PATCH | `/vendor/subscription` | VENDOR: `{monthlyFee?, graceDays?, plan?}` |
| POST | `/vendor/subscription/lock` / `unlock` | VENDOR: `{reason}` |
| GET | `/vendor/usage` | VENDOR: dilerlar, foydalanuvchilar, oylik buyurtmalar soni (summalarsiz) |
| GET | `/vendor/payments/:id/receipt.pdf` | VENDOR, ADMIN: to'lov kvitansiyasi (ITcoDe.Uz rekvizitlari bilan) |

## 7. Ekranlar

**SMY ilovasi (`/smy/`, faqat VENDOR)** — o'z brendi "SMY TECHNOLOGY", qorong'i minimal dizayn. Bosh ekran:
- Katta karta: holat badge, "08.02.2027 gacha", qolgan kunlar progress bar, oylik summa.
- "Uzaytirish" (Sheet): oylar (1 / 3 / 6 / 12 chiplari), summa avtomatik (oylar × oylik summa, tahrirlanadi), usul, sana, izoh. Natija: yangi muddat oldindan ko'rsatiladi.
- To'lovlar tarixi + kvitansiya PDF.
- Sozlamalar: oylik summa, imtiyozli kunlar, tarif nomi.
- Xavfli zona: "Tizimni bloklash" / "Blokdan chiqarish" (`ConfirmDialog`, sabab majburiy).
- Foydalanish statistikasi (grafik).

**Admin ilovasi → Sozlamalar → Obuna (ADMIN, OWNER):** holat, muddat, to'lov tarixi, ITcoDe kontaktlari (+998 91 711 19 11, Telegram @ITcoDe_Uz). Tahrirlash imkoniyati yo'q.

**`SuspendedScreen` (4 ilovada):** markazda qulf ikonkasi (SVG), sarlavha, matn (rolga qarab §2), admin uchun summa va "Qo'ng'iroq qilish" / "Telegram" tugmalari, "Qayta tekshirish" tugmasi. Dizayn sokin: qizil emas, neytral va `--brf-950` fon.

## 8. Shartnoma uchun eslatma
Huquqiy maslahat emas, faqat shartnomaga kiritish tavsiya etiladigan bandlar:
- tizim faqat O'zbekiston Respublikasi hududida va `barff.uz` domenida ishlatiladi; boshqa davlat
  yoki boshqa zavod/korxona uchun foydalanish alohida litsenziya bilan (B95 — SMY Control'da
  davlat/domen cheklovi);
- oylik summa, to'lov muddati, imtiyozli kunlar soni va to'xtatish sharti;
- ma'lumotlar mijozniki, to'xtatilganda o'chirilmaydi;
- shartnoma tugaganda ma'lumotlar eksport qilib beriladi (Excel/SQL);
- server va zaxira nusxalar uchun kim javobgar.
