# BARFF Diler — foydalanish qo'llanmasi

Har bir rol uchun qisqa yo'riqnoma. Hamma ilovalar bitta manzildan ochiladi:
`https://diler.barff.uz/` → kerakli ilovani tanlang.

| Ilova | Manzil | Kim uchun |
| --- | --- | --- |
| Agent | `/diler/` | Savdo agenti (magazinlardan buyurtma oladi) |
| Ombor | `/ombor/` | Omborchi |
| Kuryer | `/kuryer/` | Kuryer (haydovchi) |
| Admin | `/admin/` | Admin, menejer, buxgalter, direktor |
| SMY | `/smy/` | Tizim egasi (obuna) |

## 0. Hamma uchun

- **Kirish:** telefon raqami + parol. Birinchi kirishda vaqtinchalik parol beriladi — darhol o'z parolingizni qo'ying.
- **Maxfiy kod (Agent, Omborchi, Kuryer):** ilovani telefonda birinchi ochganda login/paroldan **oldin** admin bergan 5 xonali kod so'raladi. Kod har qurilmada bir marta kiritiladi. 3 marta noto'g'ri kiritilsa — qurilma bloklanadi: o'sha oynada ismingizni yozib "Adminga murojaat" yuboring; admin ochgach, kod oynasi o'zi qaytadi.
- **Telefonga o'rnatish (iPhone):** Safari'da ilovani oching → "Ulashish" → "Bosh ekranga qo'shish". Android (Chrome): menyu → "Ilovani o'rnatish". O'rnatilgan ilova to'liq ekranda, tez ochiladi.
- **Til:** Profil / Sozlamalar → O'zbekcha (lotin), Ўзбекча, Русский.
- **Internet yo'q bo'lsa:** yuqorida sariq "Internet yo'q" chizig'i chiqadi. Agent buyurtmalari va kuryer amallari telefonda saqlanadi, internet qaytganda o'zi yuboriladi.
- **Bildirishnomalar:** qo'ng'iroqcha belgisi. Telegram'da xabar olish uchun: botga `/start` yozing → admin bergan kalitni yuboring → "Telefon raqamni yuborish" (yoki ilovada Profil → Telegram → botni ulash).
- **Parolni unutdingiz:** adminga ayting — u yangi vaqtinchalik parol beradi.

## 1. Agent (savdo agenti) — `/diler/`

**Bosh:** bugungi savdo, buyurtmalar soni, "Yangi buyurtma" tugmasi.

**Buyurtma olish**
1. "Yangi buyurtma" → **Magazindan boshlash** (magazinni tanlang) yoki **Katalogdan** (keyin magazin).
2. Katalogda mahsulotni qo'shing. Yuqoridagi **DONA | BLOK** tugmasi bilan dona yoki blok bilan sotasiz. `+`/`−` yoki sonni bosib raqam kiriting.
3. "Savatga o'tish" → "Rasmiylashtirish": yetkazish sanasi, vaqt oralig'i, to'lov turi (naqd / qarzga / o'tkazma), izoh.
4. **"Omborga yuborish"** tugmasini o'ngga suring. "Buyurtma yuborildi" — tayyor.
- Minimal buyurtma summasi va magazin qarz limiti tekshiriladi — yetmasa ekranda yoziladi.
- Internet yo'q bo'lsa buyurtma **Yuborilmaganlar** bo'limida turadi va o'zi yuboriladi.

**Yangi magazin**
- Magazinlar → "+" → nomi, egasi, telefon, manzil. "Mening joyim" tugmasi GPS nuqtani oladi (magazin ichida turib bosing).
- Shunga o'xshash magazin bor bo'lsa ogohlantirish chiqadi — dublikat qo'shmang.

**Kuzatish:** Buyurtmalar → holat (Yangi → Yig'ilmoqda → Yo'lda → Yetkazildi). Yo'ldagi buyurtmada kuryer xaritada ko'rinadi. Magazin sahifasida — qarz, to'lovlar, chek.

## 2. Omborchi — `/ombor/`

**Navbat:** yetkazish sanasi bo'yicha buyurtmalar; yuqorida kunlik jami (qaysi mahsulotdan qancha).
1. **"Qabul qilib yig'ish"** → yig'ish ro'yxati. Har bir qatorni belgilang. Yetmasa — "Kamomad" (blok va dona alohida).
2. Hammasi yig'ilgach **"Tayyor"**.
3. **"Kuryerga berish"** → kuryerni tanlang. Nakladnoyni PDF qilib chiqarish mumkin.
- **Qoldiq:** "12+5" = 12 blok + 5 dona. Kirim yoki tuzatishni blok yoki donada kiriting (sabab bilan).
- Admin "Admin tasdig'i majburiy" ni yoqqan bo'lsa, navbatda "Admin tasdig'i yoqilgan" yozuvi chiqadi va faqat tasdiqlangan buyurtmalar ko'rinadi.

## 3. Kuryer — `/kuryer/`

- Birinchi ochilishda joylashuvga ruxsat bering (faqat ish vaqtida, "Ishdaman" holatida yuboriladi). "Dam" — joylashuv yuborilmaydi.
1. **Topshiriqlar:** buyurtmani oching → **"Surib qabul qiling"**.
2. **"Yo'lga chiqdim"** → magazinga boring ("Yo'l ko'rsatish" — xarita ilovasini ochadi).
3. **"Topshirish"**: olingan naqd summa (avtomatik to'ldirilgan), kerak bo'lsa rasm/imzo. Magazin kamroq olsa — blok/dona kamaytiriladi, summa qayta hisoblanadi. **"Surib topshiring"**.
4. **"Chek berish"** — chekni ko'rsatish, ulashish yoki chop etish.
- Topshirib bo'lmasa — **"Yetkazilmadi"** + sabab.
- **Kassa:** qo'lingizdagi naqd pul; kassaga topshirganingizda buxgalter qabul qiladi.

## 4. Admin / menejer — `/admin/`

- **Bosh sahifa:** bugungi savdo, buyurtmalar, qarzlar, ogohlantirishlar.
- **Buyurtmalar:** Kanban yoki jadval; buyurtmani ochib tasdiqlash, tahrirlash, rad etish. Holat faqat tugmalar orqali o'zgaradi — hammasi tarixga yoziladi.
- **Yetkazish:** buyurtmalarni kuryerlarga biriktirish (sudrab tashlash yoki belgilab).
- **Kuzatuv:** kuryerlar xaritada, yo'l tarixi.
- **Ombor:** navbat va qoldiq.
- **Mahsulotlar, Narxlar:** mahsulot qo'shish, rasm, blokdagi dona soni, narx turlari.
- **Magazinlar, Xarita:** magazinlar ro'yxati, agentga biriktirish, qarz limiti; xaritada hammasi.
- **Agentlar, Kuryerlar, Xodimlar:** xodim qo'shish (vaqtinchalik parol beriladi), o'chirish, rasm.
  - **Maxfiy kod** (Agent, Omborchi, Kuryer): xodim kartasida "Maxfiy kod" → "Avtomatik" yoki o'zingiz yozasiz → kod **faqat bir marta** ko'rinadi, xodimga ayting. "Kod yo'q" belgisi bor xodim ilovaga kira olmaydi. Yangi kod eskisini bekor qiladi.
  - **Murojaatlar** (sahifa tepasida, son bilan): kodni 3 marta xato kiritgan qurilmalar — "Blokdan ochish".
  - **Qurilmalar** (telefon ikonkasi): xodim kirgan telefonlar; yo'qolgan telefonni "Bekor qilish" — sessiya yopiladi.
- **Profilingiz:** Sozlamalar → qalam ikonkasi — rasm, ism, telefon; parol — "Parolni almashtirish" (joriy parol bilan).
- **Faoliyat, Hisobotlar:** kim nima qilgani, savdo hisobotlari (PDF / Excel).
- **Tizim sozlamalari:**
  - **Admin tasdig'i majburiy** — yoqilsa, ombor faqat admin tasdiqlagan buyurtmani oladi. O'chiq bo'lsa (standart) ombor darhol oladi.
  - Cheklar, rekvizitlar, Telegram bot.
  - **Telegram bot → Hodim kalitlari:** har bir tur (Admin, Agentlar, Omborchilar, Kuryerlar) uchun "Yaratish" → kalitni (ko'z ikonkasi bilan ko'ring, nusxalang) shu turdagi hodimlarga bering. Hodim botga `/start` yozadi, kalitni yuboradi va "Telefon raqamni yuborish" ni bosadi — raqami ilovadagi raqamiga mos bo'lsa ulanadi. Kalit begonaga o'tib ketsa — "Yangilash" (ulanganlar ulanganicha qoladi). **Ulangan hodimlar** ro'yxatidan istalganini uzish mumkin. **Shaxsiy xabarlar** jadvalida qaysi xabar kimga borishini yoqing/o'chiring. **Bot xabarlarini o'chirish** — oxirgi 47 soatdagi bot xabarlari (Telegram eskisini o'chirishga ruxsat bermaydi).
  - **Ma'lumotlarni yuklash** (faqat admin) — pastga qarang.

### Ishga tushirish: haqiqiy ma'lumotlarni yuklash

Tizim sozlamalari → **Ma'lumotlarni yuklash**.
1. **Mahsulotlar:** "Namuna faylni yuklab olish" → Excel'da to'ldiring (har qator — bitta mahsulot) → faylni tanlang → **"Tekshirish"**. Xato bo'lsa "5-qator · Narx: …" ko'rinishida yoziladi — faylni tuzatib qayta tanlang. Xato yo'q bo'lsa **"Yuklash"**.
   - Kod (SKU) bir xil bo'lsa — mahsulot yangilanadi, yangi kod — qo'shiladi.
2. **Magazinlar:** xuddi shunday. Telefon + nom bir xil bo'lsa — yangilanadi. "Agent telefoni" ustuni — magazinni agentga biriktiradi. Koordinata bo'lmasa, agent keyin xaritada belgilaydi.
3. **Sinov ma'lumotlarini tozalash:** "MOCK" deb belgilangan namunaviy buyurtmalar, to'lovlar, magazinlar, mahsulotlar va xodimlarni o'chiradi. Avval avtomatik zaxira nusxa olinadi. Tasdiqlash uchun `TOZALASH` deb yozing. Haqiqiy magazin va mahsulotlar, sozlamalar va obuna qoladi.

Tavsiya etilgan tartib: (1) tozalash → (2) mahsulotlar → (3) narxlarni tekshirish → (4) xodimlar (agentlar) → (5) magazinlar.

## 5. Buxgalter va direktor — `/admin/`

- **Moliya:** kassalar, to'lovlarni qabul qilish (naqd / o'tkazma), storno, qarzdorlar ro'yxati, xarajatlar, foyda, akt-sverka (PDF).
- Kuryer kassasidan pulni qabul qilish: Moliya → Kassalar → kuryer → "Qabul qilish".
- Direktor hamma hisobotlarni ko'radi, lekin xodim va sozlamalarni o'zgartira olmaydi.

## 6. SMY (tizim egasi) — `/smy/`

- **Obuna:** muddat, holat (faol / imtiyozli davr / to'xtatilgan), uzaytirish.
- Muddat tugashidan oldin barcha ilovalarda ogohlantirish chiqadi; imtiyozli davrdan keyin tizim to'xtaydi. Uzaytirilgach hammasi darhol ishlaydi, ma'lumotlar yo'qolmaydi.
- SMY zavodning savdo ma'lumotlarini ko'rmaydi — faqat foydalanish statistikasi.

## 7. Muammo bo'lsa

| Belgi | Nima qilish kerak |
| --- | --- |
| "Internet yo'q" | Kuting — ma'lumot telefonda saqlangan, o'zi yuboriladi |
| "Obuna to'xtatilgan" ekrani | Rahbariyatga / SMY ga murojaat qiling |
| Ilova eski ko'rinishda | Ilovani yopib qayta oching ("Yangilash" tugmasi chiqsa — bosing) |
| Xarita chiqmayapti | Ro'yxat va manzil ishlayveradi; admin Yandex kalitini tekshirsin |
| Ma'lumot yo'qoldi deb o'ylasangiz | Admin zaxiradan tiklaydi — `docs/ZAXIRA.md` |
