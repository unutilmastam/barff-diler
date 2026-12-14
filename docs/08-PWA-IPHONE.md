# 08 — PWA: iPhone/iPad bosh ekranida mukammal ishlash

Maqsad: 4 ta ilovaning har biri iPhone'da "Bosh ekranga qo'shish"dan keyin **App Store ilovasidan farqsiz** ko'rinishi va ishlashi: Safari paneli yo'q, to'liq ekran, o'z ikonkasi, splash ekran, push bildirishnoma.
Barcha yordamchilar `packages/core/src/pwa/` da, 4 ilova ham ishlatadi.

## 1. `index.html` `<head>` — har bir ilovada

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="BARFF Kuryer">   <!-- ilova nomi, ≤ 12 belgi -->
<meta name="theme-color" content="#F5F7F3" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#070F0A" media="(prefers-color-scheme: dark)">
<meta name="format-detection" content="telephone=no">
<link rel="apple-touch-icon" href="/kuryer/icons/apple-touch-icon-180.png">
<link rel="manifest" href="/kuryer/manifest.webmanifest">
<!-- splash ekranlar: §3 -->
```

## 2. Manifest — har bir ilovada o'ziniki

```json
{
  "id": "/kuryer/",
  "name": "BARFF Kuryer",
  "short_name": "BARFF Kuryer",
  "start_url": "/kuryer/?source=pwa",
  "scope": "/kuryer/",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#F5F7F3",
  "theme_color": "#2EB66A",
  "lang": "uz",
  "icons": [
    { "src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ],
  "shortcuts": [{ "name": "Faol topshiriqlar", "url": "/kuryer/?tab=active" }]
}
```

| Ilova | `orientation` | Ikonka belgisi |
|---|---|---|
| BARFF Agent | `portrait` | magazin, yashil fon |
| Admin | `any` (iPad albom) | doska, to'q fon |
| Ombor | `any` | ombor, sariq fon |
| Kuryer | `portrait` | yuk mashinasi, ko'k fon |
| SMY Control | `portrait` | qalqon, binafsha fon |

Tayyor: `node scripts/gen-app-icons.mjs` → `apps/<ilova>/public/icons/` (icon-192/512, maskable-512, apple-touch-icon-180, favicon.svg). Rasmlar repoda; belgini o'zgartirsangiz skriptni qayta ishga tushiring.

Ikonkalar: oq BARFF logo + ilova belgisi, `--grad-brand` fon, iOS uchun **shaffof emas** (iOS shaffof joyni qora qiladi), burchaklarni iOS o'zi yumaloqlaydi — rasmda yumaloqlash yo'q. Generatsiya: `@vite-pwa/assets-generator` (B19).

## 3. Splash ekranlar (iOS)
iOS manifestdan splash yasamaydi — `apple-touch-startup-image` kerak, aks holda ochilishda oq ekran chiqadi.
- `@vite-pwa/assets-generator` bilan iPhone SE → 16 Pro Max va iPad o'lchamlari uchun (yorug' va qorong'i) generatsiya.
- Dizayn: markazda logo + ilova nomi, fon `--bg` / qorong'ida `#070F0A`.

## 4. Ekran va ko'rinish qoidalari

| Muammo iPhone'da | Yechim |
|---|---|
| Notch / Dynamic Island ostida kontent | `padding-top: env(safe-area-inset-top)` sarlavhada; `black-translucent` status bar |
| Pastki "home indicator" tugmalarni yopadi | tab bar: `padding-bottom: max(12px, env(safe-area-inset-bottom))` |
| `100vh` noto'g'ri | faqat `100dvh` / `min-height: 100dvh` |
| Input bosilganda ekran kattalashadi (zoom) | barcha input, select, textarea **≥ 16px** shrift |
| Sahifa "rezina" kabi tortiladi | `html, body { overscroll-behavior: none }`; ichki skroll konteynerlarda `overscroll-behavior: contain` |
| Uzoq bosishda matn belgilanadi / menyu | UI elementlarda `-webkit-user-select: none; -webkit-touch-callout: none` (matn maydonlarida emas) |
| Bosilganda kulrang "flash" | `-webkit-tap-highlight-color: transparent` + o'zimizning `:active` holati |
| Klaviatura ochilganda pastki tugma yashirinadi | `visualViewport` resize kuzatuvi → `--kb-height` o'zgaruvchisi; Sheet ichidagi asosiy tugma klaviatura ustida |
| Tashqi havola ilovani "buzadi" | tashqi havolalar `target="_blank"` (Safari'da ochiladi); ichki o'tishlar faqat router orqali — `scope` dan chiqmaslik |
| Orqaga qaytish tugmasi yo'q | har bir ichki sahifada sarlavhada "orqaga" tugmasi + chapdan surish (swipe-back) |
| Ilovaga qaytganda eski ma'lumot | `visibilitychange` → darhol `/sync` so'rovi |

## 5. Imkoniyatlar

| Imkoniyat | iPhone'dagi holat va yechim |
|---|---|
| **O'rnatish** | iOS'da avtomatik taklif yo'q. `isIOS && !isStandalone` bo'lsa — chiroyli pastki banner: "Ulashish ⬆ → Bosh ekranga qo'shish" (rasmli, "keyinroq" bilan, 7 kunda bir). Android'da `beforeinstallprompt` → "O'rnatish" tugmasi |
| **Standalone aniqlash** | `matchMedia('(display-mode: standalone)').matches \|\| navigator.standalone` |
| **Push bildirishnoma** | faqat iOS 16.4+ va **faqat bosh ekranga o'rnatilgandan keyin**. Ruxsat so'rash faqat tugma bosilganda ("Bildirishnomalarni yoqish"), sahifa ochilishi bilan emas. O'rnatilmagan bo'lsa — avval o'rnatishga yo'naltirish. Badge soni: `navigator.setAppBadge(n)` |
| **Ovoz (kuryer, admin)** | iOS foydalanuvchi bosmaguncha ovozni bloklaydi → kirishda bir marta "Ovozli signalni yoqish" bosilganda `AudioContext` ochiladi |
| **Tebranish** | iOS'da `navigator.vibrate` yo'q → shunchaki o'tkazib yuboriladi (xato bermasin) |
| **Kamera (dalil rasmi)** | `<input type="file" accept="image/*" capture="environment">` — iOS'da ishonchli; rasm brauzerda siqiladi |
| **Geolokatsiya** | faqat foydalanuvchi harakatida so'raladi; fonda (ilova yopiq) kuzatuv iOS PWA'da mumkin emas — kuryer joylashuvi faqat ilova ochiqligida yuboriladi |
| **Yandex Navigator** | standalone rejimda `window.location.href = 'yandexnavi://...'` ishlaydi; ilova o'rnatilmagan bo'lsa (1.5 s da sahifa ko'rinib tursa) — **o'rnatish oynasi** (App Store / Google Play). B26 (docs/16 R20): agent va kuryer uchun brauzer xaritasi ochilmaydi; admin ilovasida eski xatti-harakat (Yandex Maps veb) |
| **Qo'ng'iroq** | `<a href="tel:+998...">` |
| **Saqlash** | iOS uzoq ishlatilmagan PWA ma'lumotini o'chirishi mumkin → muhim narsa faqat serverda; savat va sozlamalar localStorage'da (yo'qolsa ham zarar yo'q); `navigator.storage.persist()` so'raladi |
| **Login saqlanishi** | refresh token httpOnly cookie — standalone ilova Safari'dan alohida cookie saqlaydi, shuning uchun o'rnatgandan keyin **bir marta qayta login** kerak bo'ladi — buni o'rnatish yo'riqnomasida aytib qo'yish |
| **Yangilanish** | yangi versiya chiqsa: "Yangilanish tayyor — Yangilash" toast (vite-plugin-pwa `prompt` rejimi), avtomatik qayta yuklash emas (kuryer forma to'ldirayotgan bo'lishi mumkin) |
| **Offline** | ilova qobig'i va oxirgi ma'lumotlar keshdan ochiladi; "Internet yo'q" banneri; kuryer harakatlari navbatga yoziladi va internet qaytganda yuboriladi |

## 6. Tekshiruv ro'yxati (B19 da har bir ilova uchun)

- [ ] iPhone Safari → Ulashish → Bosh ekranga: to'g'ri nom va ikonka
- [ ] Ochilganda splash ekran, keyin Safari paneli **yo'q**
- [ ] Status bar va Dynamic Island ostida kontent yashirinmaydi
- [ ] Pastki tab bar home indicator'dan yuqorida
- [ ] Inputga bosganda zoom bo'lmaydi
- [ ] Klaviatura ochilganda asosiy tugma ko'rinadi
- [ ] Yorug'/qorong'i tema iPhone sozlamasiga ergashadi
- [ ] Push ruxsati → buyurtma holati o'zgarganda bildirishnoma keladi, bosilsa buyurtma ochiladi
- [ ] Ikonkada badge soni
- [ ] Kuryer: "Qabul qilish" → Yandex Navigator ochiladi va marshrut quriladi
- [ ] Kamera orqali rasm yuklanadi
- [ ] Ilovani yopib-ochganda login saqlangan
- [ ] Samolyot rejimida ochiladi, "Internet yo'q" ko'rinadi
- [ ] iPad: Admin va Ombor albom rejimida to'g'ri joylashadi
- [ ] 4 ta ilova bitta telefonda yonma-yon o'rnatilganda bir-biriga xalaqit bermaydi
