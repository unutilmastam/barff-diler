# 10 — Admin: to'liq Moliya bo'limi va Mijozlar xaritasi

> **v2:** bu hujjatda "diler/mijoz o'zi buyurtma beradi" deb yozilgan joylar eskirgan. Diler — savdo agenti (`AGENT`), mijoz — magazin (`shops`, login yo'q). Zid kelsa `docs/00-V2-OZGARISHLAR.md` ustun.

## A. MOLIYA BO'LIMI (`/admin/moliya`)

Kimlar uchun: `ADMIN` (hammasi), yangi rol **`ACCOUNTANT` (Buxgalter)** (faqat Moliya va hisobotlar), `OWNER` (faqat ko'rish), `MANAGER` (to'lov qabul qilish, qarzdorlar).

Ichki tablar: **Umumiy · To'lovlar · Qarzdorlar · Kassa · Xarajatlar · Foyda · Akt-sverka · Hisobotlar**

### A1. Umumiy (moliya dashboard)
- KPI kartalar: **Bugungi tushum** (yetkazilgan buyurtmalar), **Bugun to'landi**, **Debitorlik qarz jami**, **Muddati o'tgan qarz**, **Kassada naqd**, **Kuryerlar qo'lida** (hali topshirilmagan naqd), **Oylik sof natija**.
- Davr tanlash: bugun / hafta / oy / chorak / ixtiyoriy.
- Grafik: tushum va to'lovlar (ustunlar), qarz qoldig'i (chiziq).
- **Qarz eskirishi (aging):** 0–7 · 8–30 · 31–60 · 60+ kun, gorizontal stacked bar va har bir guruh bo'yicha summa.
- To'lov usullari ulushi: naqd, o'tkazma, Click/Payme.
- Top-10 qarzdor.

### A2. To'lovlar
- Jurnal: sana, diler, summa, usul, kassa, buyurtma (agar bog'langan), kim qabul qilgan.
- **"To'lov qabul qilish"** (Sheet): diler (Combobox, joriy qarzi ko'rinadi), summa, usul, kassa, sana, izoh. Taqsimlash: **avtomatik (eng eski qarzdan, FIFO)** yoki qo'lda buyurtmalarga.
- Bekor qilish faqat **storno** orqali: teskari yozuv qilinadi, sabab majburiy, audit. O'chirish yo'q.
- To'lov kvitansiyasi PDF + dilerga push/Telegram: "1 500 000 so'm qabul qilindi. Qarzingiz: 2 300 000 so'm".

### A3. Qarzdorlar
- Ro'yxat: diler, qarz, limit (progress), eng eski to'lanmagan buyurtma kuni, oxirgi to'lov, telefon.
- Filtrlar: muddati o'tgan, limitdan oshgan, hudud.
- Harakatlar: qo'ng'iroq, **eslatma yuborish** (push + Telegram + SMS), "Qarzga buyurtmani bloklash", akt-sverka PDF.
- Avtomatik qoida (sozlanadi): qarz N kundan oshsa, "Qarzga" to'lov usuli yopiladi.

### A4. Kassa
- Kassalar (`cash_accounts`): **Asosiy naqd kassa**, **Bank hisob raqami**, **Click/Payme** (B21+); qo'shimcha kassa qo'shish mumkin.
- Har bir kassa: joriy qoldiq, kirim/chiqim harakatlari.
- **Kuryerdan qabul:** reys bo'yicha kutilgan va haqiqiy summa, farq bo'lsa izoh majburiy.
- **Kassalar orasida o'tkazma:** masalan naqddan bankka topshirish.
- **Kunlik kassa yopilishi (Z-hisobot):** kun boshidagi qoldiq + kirim − chiqim = kun oxiri, kassir tasdiqlaydi, PDF.

### A5. Xarajatlar
- Kategoriyalar (sozlanadi): yoqilg'i, kuryer ish haqi, transport ta'miri, qadoq/tara, ijara, kommunal, reklama, boshqa.
- Yozuv: sana, kategoriya, summa, kassa (qaysi kassadan chiqdi), izoh, **chek rasmi**.
- Oylik xarajatlar kategoriya bo'yicha (donut grafik), o'tgan oy bilan solishtirish.

### A6. Foyda (soddalashtirilgan boshqaruv hisobi)
- Formula: **Tushum − chegirmalar − tannarx − xarajatlar = sof natija**.
- Tannarx: `products.cost_price` (yashik tannarxi, ixtiyoriy). Kiritilmagan bo'lsa, "yalpi foyda" bloki "tannarx kiritilmagan" deb ko'rsatiladi. Taxminiy son qo'yilmaydi.
- Mahsulot bo'yicha marja jadvali (ta'm ranglarida), diler bo'yicha rentabellik.
- Eslatma: bu boshqaruv hisoboti, buxgalteriya/soliq hisoboti emas.

### A7. Akt-sverka
- Diler va davr tanlanadi, natija: boshlang'ich qoldiq, har bir buyurtma (−) va to'lov (+), yakuniy qoldiq.
- PDF (BARFF rekvizitlari, imzo joylari), Excel; dilerga yuborish.
- Diler o'z ilovasida ham ko'radi (`/mijoz/balance`).

### A8. Moliya hisobotlari
Kunlik kassa · Oylik tushum · Diler bo'yicha savdo va to'lov · Qarz eskirishi · Xarajatlar · Kuryer kassalari · Foyda. Hammasi ekranda, PDF va Excel ko'rinishida.

### Ma'lumotlar bazasiga qo'shimchalar
- `cash_accounts`: `id, name, type enum(CASH, BANK, ONLINE), is_active, balance (kesh)`
- `cash_movements`: `id, cash_account_id, type enum(IN_PAYMENT, IN_COURIER, OUT_EXPENSE, TRANSFER_IN, TRANSFER_OUT, ADJUST), amount, payment_id null, expense_id null, trip_id null, note, created_by, created_at`
- `expense_categories`: `id, name, icon, is_active`
- `expenses`: `id, category_id, cash_account_id, amount, spent_at, note, receipt_file_id null, created_by`
- `payment_allocations`: `id, ledger_entry_id (to'lov), order_id, amount`. FIFO yoki qo'lda taqsimlash.
- `cash_closings`: `id, cash_account_id, date, opening, total_in, total_out, closing, counted, diff, closed_by`
- `products.cost_price bigint null`
- `ledger_entries` ga: `cash_account_id`, `reversal_of_id null` (storno)
- Rol: `ACCOUNTANT`

### API qo'shimchalari
`/admin/finance/overview`, `/admin/finance/aging`, `/admin/payments` (GET, POST, `POST /:id/reverse`), `/admin/debtors`, `POST /admin/debtors/:dealerId/remind`, `/admin/cash-accounts` (CRUD), `/admin/cash-movements`, `POST /admin/cash-transfers`, `POST /admin/cash-closings`, `/admin/expenses` (CRUD), `/admin/expense-categories`, `/admin/finance/profit`, `/admin/dealers/:id/reconciliation?from&to&format=pdf|xlsx`

### Ruxsatlar
| Amal | ADMIN | ACCOUNTANT | MANAGER | OWNER |
|---|---|---|---|---|
| Moliya ko'rish | ✓ | ✓ | qisman (to'lovlar, qarzdorlar) | ✓ |
| To'lov qabul qilish | ✓ | ✓ | ✓ | — |
| Storno | ✓ | ✓ | — | — |
| Xarajat kiritish | ✓ | ✓ | — | — |
| Kassa yopish, o'tkazma | ✓ | ✓ | — | — |
| Qarz limiti o'zgartirish | ✓ | ✓ | — | — |

---

## B. MAGAZINLAR XARITASI (`/admin/xarita`) — v2: dilerlar ro'yxatdan o'tkazgan magazinlar; qo'shimcha filtr "qaysi diler qo'shgan"

Ro'yxatdan o'tgan barcha dilerlar Yandex xaritada ko'rinadi.

### Joylashuv
- **Chapda filtr paneli** (planshetda yig'iladi, telefonda pastdan Sheet).
- **Markazda to'liq ekran xarita.**
- **O'ngda tanlangan diler kartasi.**

### Belgilar (marker)
- Har bir diler: asosiy manzili (`addresses.is_default`). Bir nechta manzil bo'lsa, profil kartasida hammasi.
- Marker — `dealer-shop` SVG ikonkasi, rangi holatga qarab:

| Rang | Holat |
|---|---|
| `--st-done` yashil | faol, qarzi yo'q yoki limit ichida |
| `--warning` to'q sariq | qarzi bor, muddati o'tmagan |
| `--danger` qizil | muddati o'tgan qarz yoki limitdan oshgan |
| `--st-cancelled` kulrang | bloklangan |
| `--info` ko'k | yangi ariza (tasdiqlanmagan) |
| shaffof halqa | "uxlab yotgan": N kundan beri buyurtma yo'q (sozlanadi, standart 14) |

- Marker o'lchami oylik aylanmaga qarab (3 daraja).
- Yaqin markerlar **klaster** bo'lib birlashadi va son ko'rsatiladi; klaster rangi ichidagi eng "yomon" holatga qarab.

### Qatlamlar (yoqish/o'chirish)
1. Dilerlar (standart yoqilgan)
2. Bugungi buyurtmalar: yetkazish manzillari, holat ranglari
3. Kuryerlar: oxirgi ma'lum joylashuvi, ism, "yo'lda/bo'sh"
4. Zavod / ombor nuqtasi
5. **Issiqlik xaritasi:** sotuv hajmi bo'yicha (qaysi hudud ko'p oladi)

### Filtrlar
Viloyat/tuman · holat · narx turi · qarz oralig'i · oxirgi buyurtma sanasi · aylanma · qidiruv (nom, telefon, INN).
Filtrdan keyin: "Topildi: 48 diler · jami qarz 64,2 mln" va **ro'yxatni Excel'ga eksport**.

### Diler kartasi (markerni bosganda)
Kompaniya nomi, mas'ul shaxs, telefon, manzil va mo'ljal, holat badge, joriy qarz/limit, oylik aylanma, oxirgi buyurtma sanasi, oxirgi 3 buyurtma.
Tugmalar: **Qo'ng'iroq** · **Profil** · **Uning nomidan buyurtma** · **Navigatsiya** (Yandex) · **Qarz eslatmasi**.

### Qo'shimcha
- Dashboard'da mini-xarita (bosganda `/admin/xarita` ochiladi).
- Diler profilida o'z manzillari xaritasi.
- Manzili xaritada belgilanmagan dilerlar ro'yxati alohida chiqadi: "12 ta dilerning joylashuvi yo'q".

### API
`GET /admin/dealers/map?bbox=&filters...` → yengil GeoJSON: `[{id, lat, lng, name, status, debt, monthlyVolume, lastOrderAt}]`. Klasterlash brauzerda (Yandex clusterer). 1000+ diler uchun ham tez ishlaydi.
`GET /admin/map/couriers`, `GET /admin/map/orders?date=`, `GET /admin/map/heat?from&to`
