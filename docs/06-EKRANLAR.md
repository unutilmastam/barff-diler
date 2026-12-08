# 06 — Ekranlar

Har bir ekran: loading (skeleton) · empty · error · data holatlari majburiy (CLAUDE.md §10).

## Umumiy
| Marshrut | Ekran |
|---|---|
| `/login` | Logo, telefon (+998 maska), parol, "Kirish". Fon — `--grad-mesh` + mahsulot rasmlari xira kollaji. |
| `/apply` | "Diler bo'lish" arizasi: kompaniya, ism, telefon, viloyat/tuman, izoh |
| `/install` | PWA o'rnatish yo'riqnomasi: Android (tugma) / iPhone (Ulashish → Bosh ekranga, rasmli 3 qadam) |
| `/notifications` | Bildirishnomalar ro'yxati, "hammasini o'qilgan" |
| `/settings` | Til, tema (yorug'/qorong'i/tizim), push yoqish, parol o'zgartirish, chiqish |

## Diler (`/d`) — telefon birinchi
Pastki tab bar: **Katalog · Buyurtmalar · Balans · Profil**

| Marshrut | Tarkib |
|---|---|
| `/d` (Katalog) | Salomlashuv + kompaniya nomi; qidiruv; kategoriya chiplari (ta'm rangli nuqta); mahsulot kartalari 2 ustun (planshetda 3–4); har birida rasm (ta'm rangli yumshoq fon + dog'), nom, hajm, yashikdagi soni, **narx/yashik**, `+` → `Stepper`. "Kam qoldi" / "Tugagan" belgisi. Pastda suzuvchi **savat paneli**: jami summa, yashik/dona. Tepada aktiv buyurtma bo'lsa — kichik "Yo'lda" banneri. |
| `/d/product/:id` | Katta rasm, tavsif, hajm variantlari, yaroqlilik muddati, miqdor, "Savatga" |
| `/d/cart` | Qatorlar (o'chirish — chapga surish), minimal summa progress bar, "Rasmiylashtirish" |
| `/d/checkout` | 1) Manzil kartasi (xarita mini-ko'rinish) → tanlash/yangi 2) Sana (bugun/ertaga/kalendar) + vaqt oralig'i chiplari 3) To'lov usuli (qarz bo'lsa: limit qoldig'i ko'rsatiladi) 4) Izoh 5) Yakuniy summa → "Buyurtma berish" (`SwipeToConfirm` emas, oddiy katta tugma) |
| `/d/success/:id` | ✓ animatsiya, raqam, "Kuzatish" tugmasi |
| `/d/orders` | Tablar: **Faol / Yakunlangan**; karta: raqam, sana, holat badge, summa, yashik; "Qayta buyurtma" |
| `/d/orders/:id` | Yuqorida holat "hero" kartasi (gradient), taxminiy vaqt; vertikal **Timeline**; kuryer kartasi (ism, mashina, qo'ng'iroq); tarkib; to'lov; "Nakladnoy PDF"; NEW bo'lsa "Bekor qilish" |
| `/d/balance` | Katta raqam: balans (qarz qizil), limit va qoldiq progress; harakatlar ro'yxati (buyurtma −, to'lov +); "Akt-sverka PDF" (sana oralig'i) |
| `/d/addresses` | Ro'yxat + xaritada; qo'shish: `AddressPicker` (pin sudrash, qidiruv, "Mening joyim"), nom, mo'ljal |
| `/d/profile` | Kompaniya ma'lumotlari, xodimlar (egasi uchun), sozlamalar |

## Admin (`/a`) — kompyuter birinchi
Sidebar: **Bosh sahifa · Buyurtmalar · Yetkazish · Ombor · Mahsulotlar · Narxlar · Dilerlar · Arizalar · Kuryerlar · To'lovlar va qarz · Hisobotlar · Xodimlar · Sozlamalar · Audit**

| Marshrut | Tarkib |
|---|---|
| `/a` | KPI kartalar (yangi, omborda, yo'lda, bugungi savdo, qarz jami); kunlik savdo grafigi (7/30 kun); top dilerlar; top mahsulotlar (ta'm ranglarida); "Diqqat talab" ro'yxati: 30 daq+ NEW, kamomad, qabul qilinmagan, limitdan oshgan |
| `/a/orders` | **Kanban** (Yangi · Tasdiqlandi · Yig'ilmoqda · Tayyor · Yo'lda) ⇄ **Jadval** almashtirgich; filtrlar: sana, holat, diler, kuryer, to'lov; qidiruv; yangi buyurtma kelganda ovozli signal + karta "yonib" paydo bo'ladi |
| `/a/orders/:id` | Chapda: diler kartasi (qarz/limit, oldingi buyurtmalar soni), manzil **xaritada**, tarkib (har qatorda ombor qoldig'i ✓/⚠), summa. O'ngda: harakat paneli (Tasdiqlash / Tahrirlash / Rad etish / Kuryer tanlash), timeline, ichki izoh. Klaviatura: `A` tasdiqlash, `R` rad, `J/K` keyingi/oldingi |
| `/a/dispatch` | **Yetkazish dispetcherligi:** chapda "Tayyor" buyurtmalar, markazda xarita (nuqtalar), o'ngda kuryerlar (holat, yuklama). Buyurtmani kuryerga sudrab tashlash (drag & drop) yoki belgilab "Biriktirish". Faol reyslar. |
| `/a/warehouse` | Qoldiqlar jadvali (on_hand / reserved / available, min darajadan past — qizil), kirim qo'shish, harakatlar tarixi |
| `/a/products`, `/a/price-lists` | Mahsulot CRUD (rasm yuklash), narx turlari — Excel'ga o'xshash tahrirlanadigan jadval |
| `/a/dealers`, `/a/dealers/:id` | Ro'yxat; profil: ma'lumot, limit, narx turi, manzillar xaritada, buyurtmalar, hisob-kitob (ledger), "To'lov qo'shish", bloklash |
| `/a/applications` | Arizalar → "Tasdiqlash" (diler + login yaratiladi, SMS/Telegram'ga parol) |
| `/a/couriers` | Kuryerlar, bugungi reys, kassa topshirish |
| `/a/payments` | To'lovlar jurnali, qarzdorlar ro'yxati (eskirish bo'yicha) |
| `/a/reports` | Savdo (sana/diler/mahsulot/hudud), kuryer samaradorligi (o'rtacha yetkazish vaqti), qarzlar; Excel eksport |
| `/a/users`, `/a/settings`, `/a/audit` | Xodimlar va rollar; sozlamalar (vaqt oraliqlari, minimal summa, qabul tugash vaqti, rekvizitlar, Telegram); audit jurnali |

## Ombor (`/w`) — planshet birinchi
| Marshrut | Tarkib |
|---|---|
| `/w` | Navbat: kartalar yetkazish vaqti bo'yicha, kechikayotganlar qizil chiziq bilan; yuqorida **kunlik jami yig'ish ro'yxati** (qaysi mahsulotdan nechta yashik) |
| `/w/pick/:id` | Chapda qatorlar: rasm, nom, **javon joyi**, katta miqdor, 44px ✓ tugma; qatorni bosish → kamomad kiritish. O'ngda: progress, izohlar, "Nakladnoy", **"Tayyor"** (hammasi ✓ bo'lmaguncha o'chiq) |
| `/w/stock` | Qoldiq, kirim qo'shish (ishlab chiqarishdan), tuzatish |

## Kuryer (`/k`) — telefon birinchi, bir qo'lda ishlatish
Pastki tab bar: **Topshiriqlar · Kassa · Tarix · Profil**. Yuqorida holat almashtirgich: **Ishdaman / Dam**.

| Marshrut | Tarkib |
|---|---|
| `/k` | Faol topshiriqlar kartalari (xarita mini-ko'rinish, masofa, yuk, vaqt — kechiksa qizil, **to'lov bloki** katta: TO'LANGAN / NAQD OLINADI summa / QARZGA). Yangi topshiriq kelganda ovoz + tebranish. |
| `/k/order/:id` | To'liq tafsilot: diler, telefon (qo'ng'iroq), manzil + mo'ljal, tarkib ro'yxati, izoh. Pastda holatga qarab bitta asosiy harakat: **Qabul qilish** (`SwipeToConfirm` → Yandex Navigator ochiladi) → **Yo'lga chiqdim** → **Topshirdim** / Yetkazilmadi. "Navigatsiyani qayta ochish" tugmasi doim ko'rinadi. |
| `/k/order/:id/deliver` | Naqd: olingan summa (oldindan to'ldirilgan), farq bo'lsa izoh; rasm (kamera); imzo (ixtiyoriy/majburiy — sozlamaga ko'ra); "Topshirdim" |
| `/k/cash` | Bugungi naqd jami, buyurtmalar bo'yicha; "Adminga topshirildi" holati |
| `/k/history` | Yakunlangan yetkazishlar |

## Direktor (`/a` faqat ko'rish rejimi)
Admin dashboard va hisobotlar, tahrirlash tugmalari yo'q.
