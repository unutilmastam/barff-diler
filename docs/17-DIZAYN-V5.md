# 17 — Dizayn v5: mijozning master dizayn hujjati (2026-12-14)

**Manba:** `docs/mijoz-materiallari/2026-12-14-dizayn-v5-master.txt` (to'liq, o'zgartirilmagan) + namunalar `docs/design-refs/`.
**Ustunlik:** dizayn masalalarida bu hujjat `docs/05`, `docs/16 §1` va `design/tokens.css` (v4) dan ustun. Funksional masalalarda `docs/00` va `docs/16` o'z kuchida.
**Bajariladi:** `ROADMAP.md` → **B22** (dizayn v5). Boshqa bosqichlarda yangi ekran qo'shilsa — shu hujjat bo'yicha.

Belgilar: **[T]** — mijoz talabi · **[Qaror]** — mavjud tizim va qoidalar bilan moslashtirish.

---

## 1. Nima qabul qilinadi (to'liq)

| Bo'lim | Talab | Qaerda |
|---|---|---|
| Ranglar (yorug') | §2 dagi barcha hex qiymatlar: fon `#F5F7FC`, sirt `#FFFFFF`, asosiy ko'k `#1877F2` / hover `#1166D5`, matn `#172033` / `#64748B` / `#94A3B8`, chegara `#E8EDF5`, success/warning/danger/purple/cyan + light/text, grafik ranglari | `design/tokens.css` |
| Ranglar (qorong'u) | §3 dagi barcha qiymatlar; yorug'ni teskari qilish emas, sirtlar alohida, soyalar yumshoq | `design/tokens.css` `[data-theme=dark]` |
| Shisha yo'q | `backdrop-filter`, shaffof oq sirt, yaltiroq gradient tugma, ambient nur — **hammasi olib tashlanadi** | tokens + `packages/ui` |
| Tipografiya | Inter; Display 32/40/700, Sahifa 26/34/700, Bo'lim 19/27/650, Karta 15/22/600, Matn 14/21/400, Kichik 12/18/400, Tugma 14/20/600, Menyu 14/20/500, Jadval sarlavhasi 12/18/600 | tokens + Tailwind theme |
| Ikonkalar | faqat `lucide-react`, outline, stroke 1.8–2, round cap/join; o'lchamlar 16/18/20/22/24/28; §5 dagi nom ↔ ikonka xaritasi | `packages/ui` `Icon` komponenti |
| Tugmalar | primary/secondary/soft/success/danger/icon; balandlik 42, radius 11, padding 18, 600; icon 40×40; loading/disabled/hover/active/focus | `Button`, `IconButton` |
| Kartalar | oq, 1px `#E8EDF5`, radius 17, padding 20, juda yengil soya; hover — biroz kuchliroq soya | `Card` |
| Statistika kartasi | doira ikonka + nom + katta raqam + % o'zgarish + trend belgisi + mini SVG sparkline; ko'k/yashil/binafsha/amber variant | `StatCard` |
| Jadval | oq, yumaloq konteyner, yengil chegara, qator hover, sticky sarlavha; holat belgisi nuqta bilan (yashil/amber/qizil/ko'k soft) | `DataTable`, `StatusBadge` |
| Forma | input 44px, radius 10, chegara `#E3E9F2`, fokus — ko'k chegara + yumshoq halqa | `Input`, `Select`, ... |
| Modal | oq, radius 18, yumshoq soya, sarlavha + yopish ikonkasi; telefonda pastdan chiqadigan sheet | `Dialog`, `Sheet` |
| Animatsiya | 150–200 ms, nozik; `prefers-reduced-motion` | tokens |
| Admin layout | sidebar 250 / yig'ilgan 76, topbar 72 (qidiruv, bildirishnoma, til, tema, profil), kontent padding 24, 12 ustunli grid; planshet — yig'iladigan sidebar; telefon — pastki menyu + drawer | `apps/admin` |
| Qurilmalar | Admin: hammasi · Agent: telefon+planshet · Ombor: kompyuter+telefon · Kuryer: **faqat telefon** | har bir ilova |
| Tema | global almashtirgich, tanlov saqlanadi | `packages/ui` theme |
| Til | o'zbek lotin asosiy; rus va o'zbek kirill saqlanadi | i18n |

## 2. Moslashtirish qarorlari

1. **[Qaror] 4 emas, 5 ta ilova.** Hujjatda 4 ilova (Admin, Agent, Ombor, Kuryer). `apps/smy` va SmyMark saqlanadi (CLAUDE.md qoida 17) — u ham shu dizaynda.
2. **[Qaror] Yangi biznes modullari bu bosqichga kirmaydi.** §10, §12, §14 dagi *Ishlab chiqarish, Ishlab chiqarish rejalari, Xomashyo, Partiyalar, Inventarizatsiya, Omborlararo o'tkazmalar, Yaroqlilik muddati, Xarajatlar (zavod), sifat nazorati* — tizimda bunday ma'lumot (jadval, API, jarayon) yo'q. Bo'sh yoki soxta sahifa qo'yish hujjatning o'zi taqiqlaydi (§22, §23: "No empty white pages", "Do not pretend that mock data is real"). Menyuda faqat **ishlaydigan** bo'limlar bo'ladi. Bu modullar mijoz tasdig'idan keyin alohida bosqich (B29+) sifatida — SAVOLLAR 142.
3. **[Qaror] Menyu nomlari hujjat lug'atiga moslanadi**, mavjud bo'lim saqlangan holda: "Magazinlar" → agent ilovasida pastki menyu "Mijozlar"; "Dashboard" → "Boshqaruv paneli"; Kuryer pastki menyusi: Bosh sahifa · Buyurtmalar · Xarita · Tarix · Profil (bor bo'limlar shunga ko'chiriladi).
4. **[Qaror] Grafiklar — Recharts emas, o'zimizning yengil SVG.** Recharts ~100 KB gzip; diler/admin boshlang'ich JS allaqachon 180 KB chegarasida (CLAUDE.md 18, SAVOLLAR 122) va mijozning eng katta shikoyati — sekinlik (docs/16 R6). Ko'rinish §16 bo'yicha: silliq egri, xira grid, yumaloq tooltip, token ranglari, donut, bar, area. Kerak bo'lsa Recharts faqat lazy chunk sifatida.
5. **[Qaror] Framer Motion o'rniga CSS transition** (150–200 ms). Motion ~35 KB; hujjatning o'zi "faqat foydali joyda" deydi. Sheet/drawer/toast animatsiyalari CSS bilan.
6. **[Qaror] Valyuta — so'm**, `1 250 000 so'm` (CLAUDE.md 6). Namunadagi `$` va ismlar — MOCK.
7. **[Qaror] Kuryer sariq kartasi (docs/16 R22)** — yangi rang o'ylab topilmaydi: `--warning` `#F5A623` oilasidan `--courier-card` tokeni; matn `#172033` (kontrast ~8:1). Ish — `--success`, Dam — `--danger`, matn + ikonka bilan (faqat rang emas).
8. **[Qaror] Agent buyurtma oqimi** (§11): mijoz → mahsulot → miqdor → summa → to'lov turi → tasdiq — mavjud oqim shu tartibda. **"Chegirma qo'llash"** tizimda yo'q — SAVOLLAR 143 (default: qo'shilmaydi, narx admin belgilagan narx).
9. **[Qaror] Kuryer oqimi** (§13): "Yetib keldim" alohida holat emas — holat mashinasiga yangi holat qo'shilmaydi (CLAUDE.md qoida 5). "Yo'lda" → "Topshirish" tugmasi saqlanadi — SAVOLLAR 144.
10. **[Qaror] Ombor "Tez skanerlash"** (§12): shtrix-kod mahsulotlarda yo'q — SAVOLLAR 145. Default: tugma qidiruv maydoniga fokus beradi; kamera skaneri keyin.
11. **[Qaror] Mahsulotlar ro'yxati** (§14: Olma, Apelsin, Anor, ...) — haqiqiy assortiment emas, mavjud katalog (admin kiritadi) ishlatiladi (CLAUDE.md 15).
12. **[Qaror] Kod tuzilishi** (§21): taklif qilingan `src/applications/...` tuzilmasi o'rniga mavjud monorepo saqlanadi (`apps/*` + `packages/ui|core|shared`) — hujjatning o'zi "mavjud loyihani saqla" deydi. Dizayn tizimi markazi: `design/tokens.css` + `packages/ui`.

## 3. Qabul mezonlari (B22)

- `design/tokens.css` da §2/§3 ranglari; kodda qattiq hex yo'q (lint/grep tekshiruvi).
- `backdrop-filter`, `glass` utilitalari va ambient nur kodda qolmaydi.
- Barcha ikonkalar `lucide-react` (+ `design/icons/` maxsus SVG), bir xil stroke.
- 5 ilova: yorug' va qorong'u rejim, 360/390/768/1024/1280/1440 skrinshot (kuryer — faqat telefon kengligi).
- Har ekranda 4 holat (skeleton, bo'sh, xato, ma'lumot) — mavjudlari saqlanadi.
- size-limit yashil (≤ 180 KB gzip), e2e yashil, WCAG AA kontrast.
