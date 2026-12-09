# 11 — Kuryerlarni jonli kuzatish (GPS)

> **v2:** bu hujjatda "diler/mijoz o'zi buyurtma beradi" deb yozilgan joylar eskirgan. Diler — savdo agenti (`AGENT`), mijoz — magazin (`shops`, login yo'q). Zid kelsa `docs/00-V2-OZGARISHLAR.md` ustun.

Maqsad:
- **Admin** barcha kuryerlar hozir qayerda ketayotganini xaritada jonli ko'radi.
- **Diler** o'z buyurtmasi "Yo'lda" bo'lganda kuryer qayerda ekanini, qancha qolganini va yetib kelganini ko'radi.

> **B15 qarori (mijoz, SAVOLLAR #96):** hozircha **faqat kuryer telefoni** (ilovaning o'zi). Mashina GPS qurilmasi, `/gps/*` ingest va qurilmalar sahifasi **qilinmadi** — kerak bo'lsa keyin qo'shiladi (`positions.source = 'DEVICE'` maydoni shu uchun saqlangan). Telefon: «Ishdaman» yoqilganda ~10 s / 30 m da (turib qolsa daqiqada bir) nuqta; «Dam» da hech narsa yuborilmaydi va server qabul qilmaydi. Quyidagi qurilma bo'limlari — kelajak uchun reja.

## 1. Joylashuv manbalari (ikkalasi ham)

| Manba | Qachon ishlaydi | Afzallik | Cheklov |
|---|---|---|---|
| **A. Mashinadagi GPS qurilma** (asosiy) | har doim, mashina yoqilgan bo'lsa | telefon yopiq yoki o'chiq bo'lsa ham ishlaydi; aniq; tezlik, o't oldirish holati | qurilma va SIM karta kerak (oylik internet) |
| **B. Kuryer telefoni** (zaxira) | Kuryer ilovasi ochiq bo'lsa | qo'shimcha xarajat yo'q | iPhone/Android PWA fonda (ilova yopiq) joylashuv yubormaydi |

**Tanlash qoidasi** (`packages/shared/src/tracking.ts` → `pickPosition()`):
1. Qurilma nuqtasi ≤ 60 s eski bo'lsa → **qurilma**.
2. Aks holda telefon nuqtasi ≤ 60 s eski bo'lsa → **telefon**.
3. Aks holda oxirgi ma'lum nuqta + "5 daqiqa oldin" belgisi (kulrang marker).

Xaritada manba belgisi ko'rinadi: GPS qurilma ikonkasi yoki telefon ikonkasi.

## 2. GPS qurilma — hostingga moslik (muhim)

Oddiy tayyor trekerlar (Concox GT06, Teltonika FMB, Sinotrack va boshqalar) ma'lumotni **o'z TCP protokoli** bilan maxsus portga yuboradi. **cPanel shared hosting maxsus TCP port ocha olmaydi.** Shuning uchun quyidagi 3 yo'ldan biri tanlanadi:

| Variant | Qanday | Qachon tanlash |
|---|---|---|
| **1. O'zimiz yasagan ESP32 treker** ⭐ | ESP32 + GPS modul + 4G modul → **HTTPS POST** to'g'ridan-to'g'ri `/api/v1/gps/ingest` ga | eng arzon, to'liq nazorat, hozirgi hostingda ishlaydi. ITcoDe o'zi yig'adi va sotadi |
| **2. HTTP (OsmAnd protokol) qo'llaydigan treker** | trekerda server manzili sifatida `https://diler.barff.uz/api/v1/gps/osmand` ko'rsatiladi | tayyor qurilma kerak bo'lsa (sotib olishdan oldin "HTTP/OsmAnd protocol" borligini tekshirish) |
| **3. Har qanday treker + Traccar** | treker → Traccar server (alohida kichik VPS yoki tayyor xizmat) → Traccar "event/position forwarding" orqali bizning API'ga | allaqachon trekerlar o'rnatilgan bo'lsa |

API uchala variantni ham qabul qiladi. Ichkarida hammasi bitta formatga keltiriladi.

### 2.1 ESP32 treker (variant 1) — tarkib
| Qism | Misol | Vazifa |
|---|---|---|
| Mikrokontroller | ESP32-WROOM-32 / ESP32-S3 | boshqaruv |
| GPS | u-blox NEO-M8N yoki ATGM336H + tashqi antenna | joylashuv |
| Mobil internet | **4G LTE Cat-1** modul: SIMCom A7670E / SIM7600 | HTTPS orqali yuborish (2G modullardan qochish) |
| Quvvat | 12V → 5V/4V DC-DC (keng kirish 9–36V), sug'urta | mashina akkumulyatoridan |
| Zaxira | kichik Li-ion 18650 + zaryad moduli | akkumulyator uzilsa ham 1–2 soat ishlaydi, "quvvat uzildi" signali |
| Kirish | o't oldirish (ACC) simi → optopara | dvigatel yoqilgan/o'chiq |
| Korpus | ABS, ko'rinmas joyga | |

**Mikrodastur** (`firmware/gps-tracker/`, Arduino/PlatformIO):
- Harakatda **har 10 s**, to'xtaganda har 2 daqiqa, burilishda (kurs > 30°) darhol yuboradi.
- Internet bo'lmasa nuqtalarni xotirada saqlaydi (≤ 2000 ta) va internet qaytganda paket bilan yuboradi.
- So'rov: `POST /api/v1/gps/ingest`, sarlavha `X-Device-Key: <qurilma kaliti>`, tanasi:
  `{"points":[{"t":1733650000,"lat":38.2671,"lng":67.8987,"spd":42,"crs":180,"acc":4.5,"sat":9,"ign":1,"bat":3.9,"ext":12.6}]}`
- Masofadan sozlash: javobda `{"interval":10}` kelsa — oraliqni o'zgartiradi.
- OTA yangilash (ixtiyoriy).

## 3. Kuryer telefoni (manba B)
- Kuryer ilovasida **"Ishdaman"** yoqilgan va ilova ochiq bo'lsa, `navigator.geolocation.watchPosition` (yuqori aniqlik) ishlaydi va `POST /api/v1/courier/location` ga **har 10 s** yoki 30 m dan ortiq siljiganda yuboriladi.
- Ruxsat so'rash faqat "Ishdaman" bosilganda. Rad etilsa — ogohlantirish banneri.
- "Dam" holatida yoki smena tugaganda **kuzatuv to'xtaydi** (shaxsiy hayot).
- Ekran o'chmasligi uchun `navigator.wakeLock` (qo'llansa) — faqat "Yo'lda" holatida.
- Fonda ishlash (ilova yopiq) — faqat B21+ dagi Capacitor ilovada mumkin. Shuning uchun asosiy manba — GPS qurilma.

## 4. Admin: jonli xarita (`/admin/kuzatuv`)
- To'liq ekran Yandex xarita. **Har bir kuryer — o'q shaklidagi marker** harakat yo'nalishiga buriladi. Rangi:
  - yashil — yo'lda (buyurtma bilan);
  - ko'k — bo'sh, harakatda;
  - kulrang — to'xtagan > 5 daqiqa;
  - qizil halqa — signal yo'q > 5 daqiqa;
  - sariq — tezlik chegarasidan oshdi (sozlanadi, masalan 90 km/soat).
- Marker yonida: ism, tezlik, manba ikonkasi.
- Yangilanish **har 5 s** (yengil endpoint). Marker ikki nuqta orasida **silliq siljiydi** (interpolatsiya), sakramaydi.
- **O'ng panel — kuryerlar ro'yxati:** holat, joriy buyurtma, keyingi manzil, taxminiy yetib borish vaqti, oxirgi signal, telefon. Bosilsa xarita unga yaqinlashadi va "kuzatib borish" rejimi yoqiladi.
- Kuryerning faol buyurtmalari manzillari va **marshrut chizig'i** (Yandex marshrut).
- **Bugungi iz:** kuryer bugun yurgan yo'l chizig'i. **Tarix pleyeri:** sana tanlanadi, iz ×10 / ×30 tezlikda qayta ko'rsatiladi, to'xtash joylari va davomiyligi bilan.
- **Ogohlantirishlar:** signal yo'qoldi, uzoq to'xtash (> 15 daq marshrutdan tashqarida), tezlik oshishi, treker quvvati uzildi. Push va Telegram orqali keladi.
- Hisobot: kuryer bo'yicha kunlik masofa (km), harakat va to'xtash vaqti, yetkazishlar soni.
- **GPS qurilmalar boshqaruvi** (`/admin/kuzatuv/qurilmalar`): qurilma qo'shish (IMEI/ID, nom, mashina raqami), kalit generatsiya, kuryer/mashinaga biriktirish, oxirgi signal, quvvat, holat.

## 5. Diler: buyurtma panelida jonli kuzatuv
Faqat **o'z buyurtmasi** `ON_THE_WAY` holatida bo'lganda (`ACCEPTED` da — "Kuryer yo'lga chiqishga tayyorlanmoqda", xaritasiz).

`/mijoz/orders/:id` dagi holat kartasi xaritaga aylanadi:
- Kuryer markeri (mashina ikonkasi) silliq harakatlanadi, yangilanish har 5 s.
- Diler manzili markeri (do'kon ikonkasi) va **marshrut chizig'i**.
- Katta raqamlar: **"2,4 km · ~6 daqiqa"** (Yandex marshrut bo'yicha, har 30 s qayta hisoblanadi).
- Holat matni: "Yo'lda" → **"Yaqinlashmoqda"** (≤ 1 km) → **"Yetib keldi"** (≤ 150 m, geofence).
- **Push bildirishnomalar:** "Kuryer yo'lga chiqdi", "Kuryer 1 km yaqinlashdi", "Kuryer yetib keldi".
- Kuryer ismi, mashina, qo'ng'iroq tugmasi.
- Signal yo'q bo'lsa: "Oxirgi joylashuv 3 daqiqa oldin" (kulrang).
- Telefonda xarita karta ichida 260px. Bosilsa to'liq ekran.

**Maxfiylik:** diler kuryerni faqat o'z buyurtmasi yo'lda bo'lgan vaqtda ko'radi. Yetkazilgandan keyin kuzatuv yopiladi. Kuryer boshqa dilerlarga borayotganini (boshqa manzillarni) diler ko'rmaydi: faqat kuryer nuqtasi va o'z manzili. Agar kuryer avval boshqa manzilga borsa — "Sizdan oldin 1 ta yetkazish bor".

## 6. Ma'lumotlar bazasi
- `gps_devices`: `id, name, imei varchar(20) unique, device_key_hash, vehicle_plate, courier_id null, protocol enum(ESP32_HTTP, OSMAND, TRACCAR), is_active, last_seen_at, last_battery, last_ext_power`
- `positions`: `id BIGINT, courier_id, source enum(DEVICE, PHONE), device_id null, recorded_at datetime(3), lat decimal(9,6), lng decimal(9,6), speed_kmh smallint, course smallint, accuracy_m smallint, ignition bool null, received_at` — indeks `(courier_id, recorded_at)`. **90 kundan eskilari cron bilan o'chiriladi** (sozlanadi).
- `courier_live`: `courier_id PK, lat, lng, speed_kmh, course, source, recorded_at, moving bool, stopped_since null` — har bir nuqtada yangilanadi. Jonli xarita **faqat shu kichik jadvaldan** o'qiydi (tez).
- `tracking_alerts`: `id, courier_id, type enum(SIGNAL_LOST, LONG_STOP, OVERSPEED, POWER_CUT, GEOFENCE_ARRIVED), order_id null, meta json, created_at, resolved_at`
- `order_tracking`: `order_id PK, approach_notified bool, arrived_notified bool, arrived_at null, last_eta_sec null`

## 7. API
| Metod | Yo'l | Kim | Izoh |
|---|---|---|---|
| POST | `/gps/ingest` | qurilma (`X-Device-Key`) | ESP32 formati, paket ≤ 500 nuqta |
| GET/POST | `/gps/osmand` | qurilma (`id` = IMEI + kalit) | OsmAnd protokol (`lat, lon, timestamp, speed, bearing`) |
| POST | `/gps/traccar` | Traccar (`X-Traccar-Key`) | Traccar position forwarding (JSON) |
| POST | `/courier/location` | COURIER | telefon: `{lat,lng,accuracy,speed,heading,t}` faqat "Ishdaman" holatida |
| GET | `/admin/tracking/live` | ADMIN, MANAGER, OWNER | barcha kuryerlar `courier_live` + joriy buyurtma (≤ 2 KB javob) |
| GET | `/admin/tracking/:courierId/trail?date=` | ADMIN, MANAGER, OWNER | iz (Douglas-Peucker bilan soddalashtirilgan) + to'xtashlar |
| GET | `/admin/tracking/report?from&to` | ADMIN, MANAGER, OWNER | km, harakat/to'xtash vaqti |
| CRUD | `/admin/gps-devices` | ADMIN | qurilmalar, kalit generatsiya (bir marta ko'rsatiladi) |
| GET | `/orders/:id/tracking` | buyurtma egasi (DEALER) | **faqat ON_THE_WAY da**: `{courier:{lat,lng,course,updatedAt,source}, eta, distance, stage}`, aks holda 404 |

Ingest himoyasi: qurilma kaliti (sha256 hash bazada), rate limit (qurilmaga 1 so'rov/2 s), koordinata tekshiruvi (O'zbekiston chegarasi ± zaxira, aql bovar qilmaydigan sakrash > 200 km/soat — tashlanadi).

**Yuklama hisobi:** 10 kuryer × har 10 s = ~1 so'rov/s yozish; admin va dilerlar har 5 s o'qish. Shared hosting uchun yetarli, chunki o'qish faqat `courier_live` dan. Kuryerlar 30+ bo'lsa, VPS'ga ko'chish tavsiya etiladi.

## 8. Geofence va ETA
- Har bir yangi nuqtada (server tomonda) kuryerning `ON_THE_WAY` buyurtmalari uchun masofa hisoblanadi (haversine).
  - ≤ 1000 m → bir marta "yaqinlashdi" push.
  - ≤ 150 m → "yetib keldi" push, `arrived_at` yoziladi (kuryer "Topshirdim" bosishi baribir shart).
- ETA brauzerda Yandex marshrut (`multiRouter`) bilan hisoblanadi va 30 s keshlanadi. Server faqat to'g'ri chiziq masofasi bilan taxminiy ETA beradi (zaxira).

## 9. Kuryerga ogohlantirish
Kuryer ilovasida "Ishdaman" bosilganda bir marta: "Ish vaqtida joylashuvingiz va mashina GPS'i zavod admini tomonidan ko'riladi. Buyurtma yo'lda bo'lganda diler ham sizni xaritada ko'radi." → "Tushundim". Tasdiq sanasi saqlanadi.
