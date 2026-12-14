# 15 — Faoliyat hisoboti · SMY belgisi · Tezlik talablari

## A. "Bugun kim nima qildi" — Faoliyat hisoboti (`/admin/faoliyat`)

Admin, menejer va direktor uchun: har bir xodim bugun (yoki tanlangan kunda) nima ish bajargani.

### A1. Ekran
- Sana tanlash (bugun / kecha / kalendar / oraliq) + rol filtri (Hammasi · Dilerlar · Ombor · Kuryerlar · Adminlar).
- **Yuqorida jami:** buyurtmalar, summa, yangi magazinlar, yig'ilgan yashiklar, yetkazilganlar, yetkazilmaganlar, yig'ilgan naqd, kuryerlarning umumiy km.
- **Xodimlar kartalari** (to'r, telefonda ro'yxat). Har birida avatar, ism, rol badge'i, "birinchi harakat 08:42 · oxirgi 18:15", asosiy ko'rsatkichlar va mini-grafik (soat bo'yicha faollik):

| Rol | Ko'rsatkichlar |
|---|---|
| **Diler** | olingan buyurtmalar soni va summasi, tashrif buyurilgan magazinlar, **yangi ro'yxatdan o'tkazilgan magazinlar**, bekor qilinganlar, o'rtacha chek, "magazindan uzoqda" belgilari soni |
| **Omborchi** | qabul qilingan (tasdiqlangan) buyurtmalar, yig'ilgan buyurtmalar va yashiklar, o'rtacha yig'ish vaqti, kamomadlar, kuryerga berilganlar |
| **Kuryer** | yetkazilgan / yetkazilmagan, o'rtacha yetkazish vaqti (qabul qildi → topshirdi), kechikkanlar, yig'ilgan naqd va topshirilgani, bosib o'tilgan km, ish vaqti |
| **Admin/Menejer** | tasdiqlashlar, tahrirlar, rad etishlar, qabul qilingan to'lovlar, kuryer biriktirishlar |

- Kartani bosish → **xodim kuni sahifasi:**
  - **Vaqt chizig'i:** "09:12 — Mehrob market'dan buyurtma BRF-…-0042 (504 000)", "09:31 — Yangi magazin: Baraka do'koni", "11:40 — BRF-…-0035 yig'ildi"…
  - **Xarita:** dilerning tashriflari (magazin nuqtalari va tartib raqamlari) yoki kuryerning izi (docs/11).
  - Shu kunning buyurtmalari jadvali.
- **Umumiy faoliyat lentasi** (o'ng panel yoki tab): barcha xodimlar harakatlari jonli. Filtr: xodim, harakat turi.
- **Reyting** (ixtiyoriy tab): hafta/oy bo'yicha dilerlar (summa), kuryerlar (yetkazish va o'z vaqtida %), omborchilar (yig'ish tezligi).
- **Eksport:** PDF (kunlik hisobot) va Excel. **Telegram:** har kuni 20:00 da adminlar guruhiga qisqa hisobot (docs/12).

### A2. Ma'lumot manbai
- `order_events` (holat o'zgarishlari, kim va qachon), `audit_logs`, `receipts`, `ledger_entries`, `positions` (km).
- Yangi **`activity_log`**: `id, user_id, role, action enum(ORDER_CREATED, SHOP_CREATED, SHOP_UPDATED, ORDER_EDITED, PICK_STARTED, PICK_DONE, COURIER_ASSIGNED, DELIVERED, FAILED, PAYMENT_RECEIVED, RECEIPT_GIVEN, LOGIN, SHIFT_START, SHIFT_END …), entity, entity_id, summary varchar(255), amount bigint null, lat, lng, created_at` — indeks `(user_id, created_at)`, `(created_at)`. Har bir muhim amal **o'sha tranzaksiyada** yoziladi (`apps/api/src/modules/activity/log.ts`).
- Kunlik agregatlar keshi: `daily_user_stats(user_id, date, …)`. Cron har 5 daqiqada bugungi kunni, yarim tunda kechagi kunni yakuniy hisoblaydi. Hisobot shu jadvaldan tez o'qiladi.

### A3. API
`GET /admin/activity/summary?date=&role=` · `GET /admin/activity/users/:id?date=` (timeline + xarita nuqtalari) · `GET /admin/activity/feed?since=&userId=&action=` · `GET /admin/activity/ranking?period=` · `GET /admin/activity/export?date=&format=pdf|xlsx`

---

## B. SMY belgisi (brend) — har bir ilovada

> **B35 (2026-12-14): bekor qilindi.** Ilova yaratuvchisi qarori bilan belgi barcha ilovalardan olib tashlandi; o'rniga Sozlamalar → "Ilova haqida" (SAVOLLAR 173). Quyidagi matn tarix uchun qoldirildi.

ITcoDe / SMY TECHNOLOGY muallifligi belgisi: **kichik, xira, ko'zga tashlanmaydigan**.

- Komponent: `packages/ui/brand/SmyMark.tsx`. 5 ilovaning hammasiga va ommaviy chek sahifasiga ulanadi.
- Ko'rinish: **"SMY"** so'zi, `font: 600 10px/1 var(--font-display)`, `letter-spacing: .24em`, rang `var(--text-3)`, `opacity: .35` (qorong'i temada `.28`), `pointer-events: none`, `user-select: none`, `aria-hidden="true"`.
- Joylashuvi:

| Ekran turi | Qayerda |
|---|---|
| Telefon (tab bar bor) | tab bar'ning **ichida, o'ng pastki burchakda**, home indicator ustida (`safe-area` hisobga olinadi), tugmalarni to'smaydi |
| Telefon (tab bar yo'q: login, chek, to'liq ekran) | pastki markaz, `bottom: max(8px, env(safe-area-inset-bottom))` |
| Planshet/kompyuter (sidebar) | sidebar'ning eng pastida, chap tomonda |
| Login sahifalari | pastki markaz |
| Chek (qog'oz va rasm) | eng pastki qator, o'ng tomonda |
| SMY ilovasining o'zi | belgi o'rniga to'liq "SMY TECHNOLOGY" logotipi |

- Belgi **hech qachon** asosiy kontentni, tugmalarni yoki xarita boshqaruvlarini to'smaydi. Playwright skrinshot testi bilan tekshiriladi (360 / 390 / 768 / 1280).
- Matnni o'zgartirish yagona joyda: `packages/ui/brand/smy.ts` (`SMY_MARK_TEXT = 'SMY'`).

---

## C. Tezlik va silliqlik ("qotmasdan ishlashi") — qat'iy talablar

| Ko'rsatkich | Maqsad (o'rta Android, 4G) |
|---|---|
| Birinchi ochilish (LCP) | ≤ 2,0 s; qayta ochilish (keshdan) ≤ 0,8 s |
| Tugma javobi (INP) | ≤ 100 ms (Diler), ≤ 200 ms (qolganlari) |
| Skroll / animatsiya | 60 fps, CLS ≤ 0,05 |
| Har bir ilovaning boshlang'ich JS hajmi | ≤ 180 KB gzip (xarita, grafiklar, PDF — faqat kerakli ekranda lazy) |

**Qoidalar:**
1. Marshrut bo'yicha kod bo'lish (lazy), keyingi ehtimoliy ekranni oldindan yuklash (prefetch on hover/visible).
2. 50+ elementli ro'yxatlar — virtualizatsiya (TanStack Virtual).
3. Rasmlar: WebP/AVIF, `srcset` (200/400/800 px), `loading="lazy"`, `decoding="async"`, o'lcham oldindan belgilangan (layout siljimaydi). Mahsulot rasmlari build paytida optimallashtiriladi.
4. Animatsiyalar faqat `transform` va `opacity` bilan; `will-change` ehtiyotkorlik bilan.
5. Optimistik UI: savat, belgilashlar va holat tugmalari darhol javob beradi, server keyin tasdiqlaydi (xato bo'lsa orqaga qaytadi va toast chiqadi).
6. Server holati — TanStack Query (`staleTime`, kesh); keraksiz qayta renderlarning oldi olinadi (selektorlar, `memo`). React Compiler yoqiladi (barqaror bo'lsa).
7. Yandex xarita skripti faqat xarita ekranida yuklanadi. Xarita bir marta yaratiladi va ekranlar orasida qayta ishlatiladi.
8. Shriftlar `font-display: swap`, faqat kerakli og'irliklar, preload.
9. Service worker: ilova qobig'i va statik fayllar — `CacheFirst`; API — `NetworkFirst` (timeout 3 s) va keshdan zaxira.
10. API javoblari ≤ 200 ms (indekslar, N+1 yo'q, kerakli ustunlargina). Ro'yxatlar kursor bilan sahifalanadi.
11. **CI'da nazorat:** `size-limit` (bundle hajmi oshsa CI qizil), Lighthouse CI (Performance ≥ 90, telefon rejimi), Playwright: CPU ×4 sekinlashtirish bilan asosiy stsenariylar.
