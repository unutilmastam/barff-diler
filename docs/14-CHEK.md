# 14 — Cheklar (ixtiyoriy): Diler va Kuryer

Magazin egasi qancha mahsulot buyurtma qilgani va nima olganini eslab qolishi uchun beriladi. **B43 (2026-12-14) dan standart yoqiq** (migratsiya 0018); admin sozlamada o'chira oladi (`receipt_enabled_agent`, `receipt_enabled_courier`). Yoqilgan bo'lsa ham har safar majburiy emas, tugma bilan beriladi.

> Bu **fiskal (soliq) chek emas**. Chek pastida "Fiskal chek emas · Ma'lumot uchun" yozuvi bo'ladi. Soliq cheki (onlayn-KKM / OFD) kerak bo'lsa, alohida integratsiya B21+.

## 1. Chek turlari

| Tur | Kim beradi | Qachon | Mazmun |
|---|---|---|---|
| **Buyurtma cheki** | Diler | buyurtma yuborilgandan keyin (muvaffaqiyat ekrani yoki buyurtma sahifasidan) | buyurtma qilingan mahsulotlar, summa, yetkazish sanasi va vaqti, to'lov usuli |
| **Yetkazish cheki** | Kuryer | "Topshirdim" dan keyin | **haqiqatda topshirilgan** miqdorlar (kamomad bo'lsa farq ko'rinadi), olingan naqd, qolgan qarz, qabul qilgan shaxs |

## 2. Chek tarkibi (58 mm va 80 mm termo-format, A6 PDF)
```
        [BARFF logo]
   BARFF — sok mevali sharbatlar
   Tel: +998 .. (sozlamadan)
--------------------------------
BUYURTMA CHEKI     BRF-261208-0042
08.12.2026  14:32
Magazin: Mehrob market
Egasi:   Alisher Karimov
Manzil:  Denov, Amir Temur ko'chasi, 11-uy
--------------------------------
Anor sharbati 1 L
  6 yashik × 52 000      312 000
  (72 dona)
Apelsin sharbati 1 L
  4 yashik × 48 000      192 000
--------------------------------
JAMI: 10 yashik / 120 dona
SUMMA:                 504 000 so'm
To'lov: Naqd (kuryerga)
Yetkazish: 09.12 · 09:00–12:00
--------------------------------
[Yetkazish chekida qo'shimcha:]
Olingan naqd:          504 000 so'm
Qarz qoldig'i:       1 200 000 so'm
Qabul qildi: Alisher K. [imzo]
--------------------------------
Diler: Jasur T.  /  Kuryer: Azizbek R.
        [QR → chekning onlayn nusxasi]
  Fiskal chek emas · Ma'lumot uchun
  Rahmat!                 {receipt_footer_text}
                                   SMY
```

## 3. Chekni berish usullari
Chek ekranida (Sheet) chekning oldindan ko'rinishi va usullar:

| Usul | Qurilmalar | Qanday ishlaydi |
|---|---|---|
| **1. Ulashish (rasm)** ⭐ | Android, iPhone, iPad | Chek PNG rasmga aylantiriladi (`html-to-image`, 2× aniqlik), keyin **Web Share API** orqali Telegram, WhatsApp, SMS va boshqalarga. Magazin egasining telefoni ma'lum bo'lsa, Telegram/WhatsApp to'g'ridan-to'g'ri o'sha raqamga ochiladi |
| **2. Havola / QR** | hammasi | Ommaviy sahifa `https://diler.barff.uz/c/<receipt_code>`: login kerak emas, faqat shu chek. Egasi QR'ni o'z telefonida skanerlab saqlaydi |
| **3. Bluetooth termo-printer** | **faqat Android** (Chrome) | 58/80 mm ESC/POS printer, **Web Bluetooth** orqali. Printer bir marta ulanadi va eslab qolinadi. iPhone/iPad Safari Web Bluetooth'ni qo'llamaydi, shuning uchun iOS'da bu usul ko'rinmaydi |
| **4. PDF / chop etish** | hammasi | A6 yoki 80 mm PDF → tizim chop etish oynasi (iOS AirPrint, Android Print). Wi-Fi printer bo'lsa ishlaydi |

- Standart usul profil sozlamasida tanlanadi. Chek ekranida tanlangan usul katta tugma, qolganlari pastda.
- Printer: `packages/ui/receipt/escpos.ts` — matnli ESC/POS (logo — rastr rasm, QR — ESC/POS QR buyrug'i), kirill/lotin uchun CP866/UTF-8, printer modeliga qarab sozlama. Sinov: "Sinov cheki".

## 4. Ommaviy chek sahifasi (`/c/:code`)
- `portal` ichida statik SPA sahifa. API `GET /public/receipts/:code` — **faqat chek ma'lumoti**, boshqa hech narsa.
- Kod: 10 belgili tasodifiy (base32, taxmin qilib bo'lmaydi), rate limit.
- Buyurtma `ON_THE_WAY` bo'lsa, sahifada **"Kuryer yo'lda"** bloki: jonli xarita va ETA (docs/11 §5, faqat kuryer nuqtasi va magazin manzili). Shu bilan magazin egasi ilovasiz kuzatadi.
- Sahifa oxirida tiny SMY belgisi (docs/15).

## 5. Ma'lumotlar bazasi va API
- `receipts`: `id, order_id, kind enum(ORDER, DELIVERY), code char(10) unique, snapshot json (chekdagi hamma narsa — keyin o'zgarmaydi), created_by, method enum(SHARE_IMAGE, LINK, BT_PRINTER, PDF), printed_count, created_at`
- `POST /orders/:id/receipts` `{kind}` → snapshot + code (AGENT — faqat ORDER va o'z buyurtmasi; COURIER — faqat DELIVERY va o'ziga biriktirilgan, `DELIVERED` dan keyin)
- `GET /orders/:id/receipts`, `POST /receipts/:id/printed` `{method}` (statistika)
- `GET /public/receipts/:code` (ochiq, rate limit, obuna `SUSPENDED` bo'lsa 402)
- Sozlamalar (admin): chek yoqilganmi (har tur alohida), sarlavha va telefon, `receipt_footer_text`, logo ko'rsatilsinmi, standart kenglik (58/80).

## 6. Dizayn
`packages/ui/receipt/Receipt.tsx` — bitta komponent; uchta render rejimi bor: ekran (oldindan ko'rish, qog'oz teksturali karta, pastki qirrasi "tishli"), PNG va ESC/POS. Shrift: `JetBrains Mono` (raqamlar ustunda tekis), sarlavhalar Manrope.
