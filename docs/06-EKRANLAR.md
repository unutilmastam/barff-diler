# 06 — Ekranlar

Har bir ekran: loading (skeleton) · empty · error · data holatlari majburiy (CLAUDE.md §10).

## Har bir ilovada umumiy
Marshrutlar ilova ichida (masalan Mijoz ilovasida `/login` = `diler.barff.uz/mijoz/login`).

| Marshrut | Ekran |
|---|---|
| `/login` | Logo, telefon (+998 maska), parol, "Kirish". Fon — `--grad-mesh` + mahsulot rasmlari xira kollaji. |
| portal `/apply/` | "Diler bo'lish" arizasi: kompaniya, ism, telefon, viloyat/tuman, izoh |
| `/install` | PWA o'rnatish yo'riqnomasi: Android (tugma) / iPhone (Ulashish → Bosh ekranga, rasmli 3 qadam) |
| `/notifications` | Bildirishnomalar ro'yxati, "hammasini o'qilgan" |
| `/settings` | Til, tema (yorug'/qorong'i/tizim), push yoqish, **Telegram'ni ulash**, parol o'zgartirish, chiqish |

## 1. Diler ilovasi — BARFF Diler (`/diler/`) — ASOSIY, telefon birinchi
**To'liq spetsifikatsiya: `docs/13-DILER-ILOVASI.md`.** (Eski "Mijoz ilovasi" v2 da bekor qilindi — docs/00.)

Qisqacha: pastki tab bar **Bosh · Katalog · Magazinlar · Buyurtmalar · Profil**; mahsulot tanlash → savat → magazin (saqlangan yoki yangi + xaritada joy) → yetkazish/to'lov → **Omborga yuborish** → chek (ixtiyoriy); offline ishlaydi.

## 2. Admin ilovasi — BARFF Admin (`/admin/`) — kompyuter birinchi
Sidebar: **Bosh sahifa · Buyurtmalar · Faoliyat (kim nima qildi) · Yetkazish · Jonli kuzatuv · Xarita · Ombor · Mahsulotlar · Narxlar · Magazinlar · Dilerlar · Kuryerlar · Moliya · Hisobotlar · Xodimlar · Sozlamalar · Audit**

Admin — **to'liq nazorat**: hamma narsani jonli ko'radi; tasdiqlash ixtiyoriy (docs/00 §5). Faoliyat hisoboti — docs/15 §A.

To'liq Moliya bo'limi va Mijozlar xaritasi — `docs/10-MOLIYA-VA-XARITA.md`. Obuna ekranlari — `docs/09-OBUNA-LITSENZIYA.md`. Jonli kuzatuv (admin va diler) — `docs/11-JONLI-KUZATUV-GPS.md`.

| Marshrut | Tarkib |
|---|---|
| `/admin` | KPI kartalar (yangi, omborda, yo'lda, bugungi savdo, qarz jami); kunlik savdo grafigi (7/30 kun); top dilerlar; top mahsulotlar (ta'm ranglarida); "Diqqat talab" ro'yxati: 30 daq+ NEW, kamomad, qabul qilinmagan, limitdan oshgan |
| `/admin/orders` | **Kanban** (Yangi · Tasdiqlandi · Yig'ilmoqda · Tayyor · Yo'lda) ⇄ **Jadval** almashtirgich; filtrlar: sana, holat, diler, kuryer, to'lov; qidiruv; yangi buyurtma kelganda ovozli signal + karta "yonib" paydo bo'ladi |
| `/admin/orders/:id` | Chapda: diler kartasi (qarz/limit, oldingi buyurtmalar soni), manzil **xaritada**, tarkib (har qatorda ombor qoldig'i ✓/⚠), summa. O'ngda: harakat paneli (Tasdiqlash / Tahrirlash / Rad etish / Kuryer tanlash), timeline, ichki izoh. Klaviatura: `A` tasdiqlash, `R` rad, `J/K` keyingi/oldingi |
| `/admin/dispatch` | **Yetkazish dispetcherligi:** chapda "Tayyor" buyurtmalar, markazda xarita (nuqtalar), o'ngda kuryerlar (holat, yuklama). Buyurtmani kuryerga sudrab tashlash (drag & drop) yoki belgilab "Biriktirish". Faol reyslar. |
| `/admin/warehouse` | Qoldiqlar jadvali (on_hand / reserved / available, min darajadan past — qizil), kirim qo'shish, harakatlar tarixi |
| `/admin/products`, `/admin/price-lists` | Mahsulot CRUD (rasm yuklash), narx turlari — Excel'ga o'xshash tahrirlanadigan jadval |
| `/admin/dealers`, `/admin/dealers/:id` | Ro'yxat; profil: ma'lumot, limit, narx turi, manzillar xaritada, buyurtmalar, hisob-kitob (ledger), "To'lov qo'shish", bloklash |
| `/admin/applications` | Arizalar → "Tasdiqlash" (diler + login yaratiladi, SMS/Telegram'ga parol) |
| `/admin/couriers` | Kuryerlar, bugungi reys, kassa topshirish |
| `/admin/payments` | To'lovlar jurnali, qarzdorlar ro'yxati (eskirish bo'yicha) |
| `/admin/reports` | Savdo (sana/diler/mahsulot/hudud), kuryer samaradorligi (o'rtacha yetkazish vaqti), qarzlar; Excel eksport |
| `/admin/users`, `/admin/settings`, `/admin/audit` | Xodimlar va rollar; sozlamalar (vaqt oraliqlari, minimal summa, qabul tugash vaqti, rekvizitlar, **Telegram bot — token kiritib ulash**, docs/12); audit jurnali |

## 3. Ombor ilovasi — BARFF Ombor (`/ombor/`) — planshet birinchi
| Marshrut | Tarkib |
|---|---|
| `/ombor` | Navbat (v2): **yangi (NEW) buyurtmalar ham** shu yerda — "Qabul qilib yig'ish" tugmasi (admin kutilmaydi); tayyorlar uchun **"Kuryerga berish"** (bo'sh kuryerlar ro'yxati).  kartalar yetkazish vaqti bo'yicha, kechikayotganlar qizil chiziq bilan; yuqorida **kunlik jami yig'ish ro'yxati** (qaysi mahsulotdan nechta yashik) |
| `/ombor/pick/:id` | Chapda qatorlar: rasm, nom, **javon joyi**, katta miqdor, 44px ✓ tugma; qatorni bosish → kamomad kiritish. O'ngda: progress, izohlar, "Nakladnoy", **"Tayyor"** (hammasi ✓ bo'lmaguncha o'chiq) |
| `/ombor/stock` | Qoldiq, kirim qo'shish (ishlab chiqarishdan), tuzatish |

## 4. Kuryer ilovasi — BARFF Kuryer (`/kuryer/`) — telefon birinchi, bir qo'lda ishlatish
Pastki tab bar: **Topshiriqlar · Kassa · Tarix · Profil**. Yuqorida holat almashtirgich: **Ishdaman / Dam**.

| Marshrut | Tarkib |
|---|---|
| `/kuryer` | Faol topshiriqlar kartalari (xarita mini-ko'rinish, masofa, yuk, vaqt — kechiksa qizil, **to'lov bloki** katta: TO'LANGAN / NAQD OLINADI summa / QARZGA). Yangi topshiriq kelganda ovoz + tebranish. |
| `/kuryer/order/:id` | To'liq tafsilot: diler, telefon (qo'ng'iroq), manzil + mo'ljal, tarkib ro'yxati, izoh. Pastda holatga qarab bitta asosiy harakat: **Qabul qilish** (`SwipeToConfirm` → Yandex Navigator ochiladi) → **Yo'lga chiqdim** → **Topshirdim** / Yetkazilmadi. "Navigatsiyani qayta ochish" tugmasi doim ko'rinadi. |
| `/kuryer/order/:id/deliver` | Naqd: olingan summa (oldindan to'ldirilgan), farq bo'lsa izoh; rasm (kamera); imzo (ixtiyoriy/majburiy — sozlamaga ko'ra); "Topshirdim" |
| `/kuryer/order/:id/receipt` | **Yetkazish cheki** (ixtiyoriy, docs/14): ulashish, havola/QR, Bluetooth printer (Android), PDF |
| `/kuryer/cash` | Bugungi naqd jami, buyurtmalar bo'yicha; "Adminga topshirildi" holati |
| `/kuryer/history` | Yakunlangan yetkazishlar |

## 5. SMY ilovasi — SMY Control (`/smy/`)
Faqat `VENDOR` (ITcoDe). Obuna holati, uzaytirish, to'lovlar, bloklash, foydalanish statistikasi, tizim salomatligi — docs/09 §7. O'z "SMY TECHNOLOGY" brendi (qorong'i, minimal).

## Direktor (Admin ilovasida, faqat ko'rish rejimi)
Admin dashboard va hisobotlar, tahrirlash tugmalari yo'q.
