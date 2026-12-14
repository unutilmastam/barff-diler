# CLAUDE.md — BARFF DILER: Claude Code uchun qoidalar

Bu fayl har bir sessiyada birinchi o'qiladi. Kod yozishdan oldin quyidagilarni o'qi:

0. **`docs/00-V2-OZGARISHLAR.md` — v2 (mijoz talabi). Boshqa hujjatlar bilan zid kelsa, SHU USTUN.**
0a. **`docs/16-QOSHIMCHA-TALABLAR.md` — 2026-12-13 mijoz qo'shimcha talablari (dizayn, xavfsizlik, Telegram, xarita). `docs/design-refs/` namunalari bilan birga o'qi. 16 — 00 dan keyingi eng yangi qaror. Bosqichlar ROADMAP da B22–B28 (tartib: B25 → B27 → B22 → B23 → B24 → B26 → B28). Har biri alohida; `docs/16` dagi "Mavjud holat" ishlari qayta qilinmaydi.**
0b. **`docs/17-DIZAYN-V5.md` — 2026-12-14 mijozning master dizayn hujjati (ko'k #1877F2, shisha yo'q). Dizayn bo'yicha eng yangi qaror: `docs/05` va `docs/16 §1` dan ustun. Asl matn: `docs/mijoz-materiallari/2026-12-14-dizayn-v5-master.txt`.**
1. `docs/01-ARXITEKTURA.md` — tizim tuzilishi, stek, hosting
2. `docs/02-JARAYON-VA-ROLLAR.md` — buyurtma holatlari, ruxsatlar
3. `docs/03-MALUMOTLAR-BAZASI.md` — jadvallar
4. `docs/04-API.md` — endpointlar
5. `docs/05-DIZAYN-TIZIMI.md` + `design/tokens.css` + `design/preview.html` — vizual til
6. `docs/06-EKRANLAR.md` — har bir rol ekranlari
7. `docs/07-XAVFSIZLIK-DEPLOY.md` — xavfsizlik, deploy
8. `docs/08-PWA-IPHONE.md` — iPhone bosh ekranida mukammal ishlash talablari
9. `docs/09-OBUNA-LITSENZIYA.md` — oylik obuna: muddat tugasa tizim to'xtaydi
10. `docs/10-MOLIYA-VA-XARITA.md` — admin Moliya bo'limi va Mijozlar xaritasi
11. `docs/11-JONLI-KUZATUV-GPS.md` — kuryerlarni jonli kuzatish: mashina GPS qurilmasi + telefon
12. `docs/12-TELEGRAM-BOT.md` — Telegram bot: token admin ilovasidan ulanadi
13. `docs/13-DILER-ILOVASI.md` — **asosiy ilova**: diler magazinlardan buyurtma oladi
14. `docs/14-CHEK.md` — Diler va Kuryer cheklari (ixtiyoriy)
15. `docs/15-HISOBOT-SMY-TEZLIK.md` — faoliyat hisoboti, SMY belgisi, tezlik talablari
16. `ROADMAP.md` — bosqichlar. **Faqat foydalanuvchi aytgan bosqichni bajar.**

## Ish tartibi

- Bir vaqtda **bitta bosqich** (`ROADMAP.md` dagi `B01`, `B02` ...). Keyingisiga o'zing o'tma.
- Bosqich oxirida: `pnpm lint && pnpm typecheck && pnpm test && pnpm build` — hammasi yashil bo'lishi shart.
- Har bosqich oxirida `docs/PROGRESS.md` ga yoz: nima qilindi, nima qoldi, ochiq savollar.
- Noaniq narsa bo'lsa — taxmin qilma, `docs/SAVOLLAR.md` ga yoz va xavfsiz default tanla.
- Commit xabarlari: `B03: buyurtma holat mashinasi` ko'rinishida.
- **Main ga avtomatik:** bosqich tugab, tekshiruvlar yashil bo'lsa — ishni `main` ga merge qilib push qil, ruxsat so'rama. Agar `main` ga to'g'ridan-to'g'ri push qilib bo'lmasa, o'z branchingga push qil: `.github/workflows/auto-merge.yml` CI yashil bo'lgach uni `main` ga o'zi qo'shadi.
- Yangi bosqichni boshlashdan oldin `git pull origin main` — oldingi bosqichlar `main` da.
- **Push qilishdan oldin** `git fetch origin main && git merge origin/main` qil va konfliktlarni o'zing hal qil (ayniqsa `docs/PROGRESS.md`, `docs/SAVOLLAR.md` — ikkala tomonni saqla). Aks holda avtomatik merge ishlamaydi.
- Foydalanuvchi kompyutersiz, telefondan ishlaydi: lokal ishga tushirish ko'rsatmalarini emas, **GitHub Actions orqali build/deploy** ni asos qil.

## Qat'iy qoidalar

0. **5 ta alohida PWA ilova** (`apps/admin`, `apps/diler`, `apps/ombor`, `apps/kuryer`, `apps/smy`) + bitta API. Diler ilovasi — asosiy, sifat talabi eng yuqori (docs/13). Umumiy kod faqat `packages/ui`, `packages/core`, `packages/shared` da — ilovalar bir-biridan import qilmaydi.

1. **Til:** interfeys — o'zbek (lotin) asosiy, rus va o'zbek (kirill) qo'shimcha. Kod, o'zgaruvchi, jadval nomlari — ingliz tilida.
2. **TypeScript strict.** `any` taqiqlangan. Barcha kirish ma'lumotlari Zod bilan tekshiriladi.
3. **Umumiy sxema:** Zod sxemalari, turlar, holat mashinasi, konstantalar faqat `packages/shared` da. Frontend va backend ikkalasi shu yerdan import qiladi.
4. **Ruxsat (RBAC) faqat serverda tekshiriladi.** Tugmani yashirish — xavfsizlik emas.
5. **Holat o'zgarishi faqat** `packages/shared/src/order-machine.ts` orqali. To'g'ridan-to'g'ri `status = ...` yozish taqiqlangan. Har bir o'tish `order_events` jadvaliga yoziladi.
6. **Pul** — butun son, tiyinsiz so'm (`BIGINT`), float ishlatilmaydi. Format: `1 250 000 so'm`.
7. **Vaqt** — bazada UTC, ekranda `Asia/Tashkent`.
8. **Ikonkalar:** faqat SVG. `lucide-react` + `design/icons/` dagi maxsus BARFF ikonkalari. Emoji ikonka sifatida ishlatilmaydi. PNG ikonka taqiqlangan.
9. **Rang/o'lcham qiymatlari** kod ichida qattiq yozilmaydi — faqat `design/tokens.css` dagi CSS o'zgaruvchilari va Tailwind tokenlari.
10. **Har bir ekran** 4 holatga ega bo'lishi shart: yuklanmoqda (skeleton), bo'sh (empty state + ikonka), xato (qayta urinish tugmasi), ma'lumot bor.
11. **iPhone PWA:** har bir ekran `docs/08-PWA-IPHONE.md` talablariga mos (standalone, safe-area, 16px input, `100dvh`).
12. **Moslashuvchanlik:** 360px (Android), 390px (iPhone), 768/1024px (iPad), 1280px+ (kompyuter). iPhone `safe-area-inset` hisobga olinadi. Bosiladigan element ≥ 44×44px.
13. **Kirish imkoniyati:** kontrast WCAG AA, `focus-visible` halqa, `aria-label`, `prefers-reduced-motion`.
14. **Native modul yo'q** (sharp, argon2, bcrypt, Prisma engine) — hosting cPanel shared. Faqat sof JS kutubxonalar: `bcryptjs`, `mysql2`, `drizzle-orm`.
15. **Haqiqiy faktlarni o'ylab topma:** narxlar, mahsulot assortimenti, manzillar, rekvizitlar — seed ma'lumotlarda `MOCK` deb belgilanadi.
16. **Obuna:** har bir yangi API endpoint obuna middleware'i orqasida bo'ladi (istisnolar faqat docs/09 §3 dagilar). VENDOR roli zavod ma'lumotlarini ko'rmaydi.
17. **SMY belgisi** — 2026-12-14 (B35) ilova yaratuvchisi qarori bilan barcha ilovalardan olib tashlandi. Uning o'rniga har bir ilovada Sozlamalar → "Ilova haqida" (xato haqida xabar berish, yaratuvchi Telegrami). Belgini qayta qo'shmang.
18. **Tezlik** (docs/15 §C): bundle ≤ 180 KB gzip, INP ≤ 100 ms (Diler), 60 fps; og'ir kutubxonalar (xarita, grafik, PDF) faqat lazy. CI'dagi size-limit qizil bo'lsa — bosqich tugamagan hisoblanadi.
19. **Maxfiy ma'lumotlar** (`.env`, kalitlar) repoga tushmaydi. Faqat `.env.example`.

## Brend aktivlari

- `assets/brand/barff-logo-white.png` — qorong'i fon uchun, `barff-logo-dark.png` — oq fon uchun.
- `assets/products/<slug>/` — mahsulot rasmlari (3D maket, `MOCK`).
- `qulupnay-ananas` rasmi yorlig'ida noto'g'ri yozuv bor — BARFF tasdiqlamaguncha ishlatilmaydi.
- Vektor logo (SVG) hali yo'q — `docs/SAVOLLAR.md` da ochiq savol.
