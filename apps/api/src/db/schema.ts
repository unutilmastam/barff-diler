/**
 * Baza sxemasi — docs/03-MALUMOTLAR-BAZASI.md + v2 o'zgarishlari (docs/00 §6).
 * Enum qiymatlari packages/shared/src/enums.ts dan.
 * Kodlash: utf8mb4_unicode_ci (migratsiyada jadval darajasida).
 */
import {
  ACTIVITY_ACTIONS,
  COURIER_STATUSES,
  GEO_PRECISIONS,
  LEDGER_ENTRY_TYPES,
  LOCALES,
  ORDER_FILE_KINDS,
  ORDER_SOURCES,
  ORDER_STATUS_VALUES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  ROLE_VALUES,
  SHOP_CHANGE_REQUEST_STATUSES,
  SHOP_STATUSES,
  STOCK_MOVEMENT_TYPES,
  SUBSCRIPTION_EVENT_TYPES,
  RECEIPT_KINDS,
  RECEIPT_METHODS,
  SUBSCRIPTION_PAYMENT_METHODS,
  TRIP_STATUSES,
  CHAT_PURPOSES,
  CASH_ACCOUNT_TYPES,
  CASH_MOVEMENT_TYPES,
  EXPENSE_ICONS,
  TELEGRAM_BOT_STATUSES,
  TELEGRAM_CHAT_PURPOSES,
  TELEGRAM_KEY_ROLES,
  PERSONAL_TARGETS,
  ACCESS_CODE_APPS,
  DEVICE_STATUSES,
  type ReceiptSnapshot,
  type UserPrefs,
} from '@barff/shared';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  date,
  decimal,
  index,
  primaryKey,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  smallint,
  text,
  tinyint,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/mysql-core';
import { fk, id, money, publicId, softDelete, timestamps, utc } from './columns';

/** Manzil nusxasi — buyurtmada saqlanadi (manzil keyin o'zgarsa ham). */
export interface AddressSnapshot {
  label: string;
  addressText: string;
  landmark: string | null;
  lat: number;
  lng: number;
  contactName: string | null;
  contactPhone: string | null;
}

export interface ProductSnapshot {
  slug: string;
  nameUz: string;
  nameRu: string;
  volumeMl: number;
  /** B30: 'g' — og'irlik; yo'q bo'lsa (eski buyurtmalar) — 'ml'. */
  measureUnit?: 'ml' | 'g';
  imageUrl: string;
}

const DELIVERY_STATES = ['PENDING', 'SENT', 'SKIPPED', 'FAILED'] as const;
const OUTBOX_STATUSES = ['PENDING', 'SENT', 'FAILED'] as const;

const latLng = (name: string) => decimal(name, { precision: 9, scale: 6, mode: 'number' });

/* ------------------------------------------------------------------ foydalanuvchilar */

export const users = mysqlTable(
  'users',
  {
    id: id(),
    publicId: publicId(),
    /** Ixtiyoriy (telefonsiz xodim login bilan kiradi); kamida bittasi bo'ladi — ilova tekshiradi. */
    phone: varchar('phone', { length: 16 }).unique(),
    /** Admin bergan login (kichik harf, `LOGIN_NAME_RE`). */
    login: varchar('login', { length: 32 }).unique(),
    /** B61: parolni tiklash uchun elektron pochta (kichik harf). Admin o'zi qo'yadi. */
    email: varchar('email', { length: 254 }).unique(),
    passwordHash: varchar('password_hash', { length: 72 }).notNull(),
    fullName: varchar('full_name', { length: 120 }).notNull(),
    role: mysqlEnum('role', ROLE_VALUES).notNull(),
    avatarUrl: varchar('avatar_url', { length: 255 }),
    /** B73: akkaunt sozlamalari (`userPrefsSchema`). */
    prefs: json('prefs').$type<UserPrefs>(),
    locale: mysqlEnum('locale', LOCALES).notNull().default('uz'),
    telegramChatId: bigint('telegram_chat_id', { mode: 'number' }),
    telegramUsername: varchar('telegram_username', { length: 64 }),
    /** B27: bog'langan paytdagi Telegram raqami (kalit orqali); ilova havolasi bilan — null. */
    telegramPhone: varchar('telegram_phone', { length: 16 }),
    telegramLinkedAt: utc('telegram_linked_at'),
    isActive: boolean('is_active').notNull().default(true),
    /** docs/07: admin parolni tiklasa — birinchi kirishda almashtirish majburiy. */
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    lastSeenAt: utc('last_seen_at'),
    vehicle: varchar('vehicle', { length: 60 }),
    courierStatus: mysqlEnum('courier_status', COURIER_STATUSES),
    /** Kuryer joylashuvni kuzatishga rozilik bergan vaqt (docs/11 §9, B15). */
    trackingConsentAt: utc('tracking_consent_at'),
    /**
     * B25: maxfiy kirish kodi (5 raqam) — HMAC-SHA256 (server kaliti bilan), xom kod saqlanmaydi.
     * Unique: kod bo'yicha hodim topiladi (kod oynasi login'dan oldin).
     */
    accessCodeHash: char('access_code_hash', { length: 64 }).unique(),
    accessCodeSetAt: utc('access_code_set_at'),
    ...timestamps,
    /** Admin xodimni o'chirdi: ro'yxatda yo'q, kira olmaydi; tarixdagi yozuvlar saqlanadi. */
    ...softDelete,
  },
  (t) => [index('users_role_idx').on(t.role)],
);

/**
 * B61: parolni pochta orqali tiklash havolalari. Xom token saqlanmaydi — faqat SHA-256.
 * Bir marta ishlatiladi, 30 daqiqa amal qiladi; yangisi so'ralsa eskilari bekor bo'ladi.
 */
/**
 * B66: kirish urinishlari hisoblagichi (login, maxfiy kod, parol tiklash) — bazada, shuning uchun
 * server qayta ishga tushsa yoki bir nechta jarayon bo'lsa ham saqlanadi. Kalit — xesh
 * (IP/telefon ochiq saqlanmaydi).
 */
export const authThrottle = mysqlTable(
  'auth_throttle',
  {
    keyHash: char('key_hash', { length: 64 }).primaryKey(),
    fails: int('fails').notNull().default(0),
    windowStart: utc('window_start').notNull(),
    blockedUntil: utc('blocked_until'),
    updatedAt: utc('updated_at').notNull(),
  },
  (t) => [index('auth_throttle_updated_idx').on(t.updatedAt)],
);

export const passwordResets = mysqlTable(
  'password_resets',
  {
    id: id(),
    userId: fk('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: char('token_hash', { length: 64 }).notNull().unique(),
    ip: varchar('ip', { length: 45 }),
    expiresAt: utc('expires_at').notNull(),
    usedAt: utc('used_at'),
    ...timestamps,
  },
  (t) => [index('password_resets_user_idx').on(t.userId)],
);

export const refreshTokens = mysqlTable(
  'refresh_tokens',
  {
    id: id(),
    userId: fk('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: char('token_hash', { length: 64 }).notNull().unique(),
    userAgent: varchar('user_agent', { length: 255 }),
    ip: varchar('ip', { length: 45 }),
    expiresAt: utc('expires_at').notNull(),
    revokedAt: utc('revoked_at'),
    /** B25: qaysi qurilmadan kirilgan — qurilma bekor qilinsa sessiya ham yopiladi. */
    deviceId: fk('device_id').references(() => staffDevices.id, { onDelete: 'cascade' }),
    /**
     * B62: bitta kirishdan (login) boshlangan zanjir — almashtirishlarda saqlanadi. O'g'irlik
     * gumonida faqat shu zanjir (shu qurilma) yopiladi, foydalanuvchining boshqa qurilmalari emas.
     */
    familyId: char('family_id', { length: 32 }),
    /** B62: qaysi tokendan almashtirilgan (javob yetib bormagan holatni tanish uchun). */
    parentId: fk('parent_id'),
    ...timestamps,
  },
  (t) => [
    index('refresh_tokens_user_idx').on(t.userId),
    index('refresh_tokens_expires_idx').on(t.expiresAt),
    index('refresh_tokens_family_idx').on(t.familyId),
    index('refresh_tokens_parent_idx').on(t.parentId),
  ],
);

/**
 * B25: hodim qurilmasi (docs/16 §6). Token faqat qurilmada; bazada SHA-256 xeshi.
 * PENDING — kod kutilmoqda, ACTIVE — hodimga bog'langan, BLOCKED — 3 xato (admin ochadi),
 * REVOKED — admin bekor qildi.
 */
export const staffDevices = mysqlTable(
  'staff_devices',
  {
    id: id(),
    publicId: publicId(),
    tokenHash: char('token_hash', { length: 64 }).notNull().unique(),
    app: mysqlEnum('app', ACCESS_CODE_APPS).notNull(),
    status: mysqlEnum('status', DEVICE_STATUSES).notNull().default('PENDING'),
    userId: fk('user_id').references(() => users.id, { onDelete: 'cascade' }),
    failedAttempts: tinyint('failed_attempts').notNull().default(0),
    userAgent: varchar('user_agent', { length: 255 }),
    ip: varchar('ip', { length: 45 }),
    appealName: varchar('appeal_name', { length: 120 }),
    appealPhone: varchar('appeal_phone', { length: 16 }),
    appealNote: varchar('appeal_note', { length: 300 }),
    appealAt: utc('appeal_at'),
    blockedAt: utc('blocked_at'),
    unlockedAt: utc('unlocked_at'),
    lastUsedAt: utc('last_used_at'),
    ...timestamps,
  },
  (t) => [
    index('staff_devices_status_idx').on(t.status),
    index('staff_devices_user_idx').on(t.userId),
  ],
);

/* ------------------------------------------------------------------ narx turlari */

export const priceLists = mysqlTable('price_lists', {
  id: id(),
  name: varchar('name', { length: 60 }).notNull().unique(),
  isDefault: boolean('is_default').notNull().default(false),
  ...timestamps,
});

/* ------------------------------------------------------------------ magazinlar (v2) */

/** Yandex geokoder manzil komponentlari (docs/13 §7) — ko'rsatish uchun emas, qayta formatlash uchun. */
export interface AddressComponent {
  kind: string;
  name: string;
}

/**
 * Magazin (docs/00 §6): login yo'q, Diler (AGENT) ro'yxatdan o'tkazadi.
 * Asosiy manzil shu jadvalda; qo'shimcha manzillar — `addresses`.
 */
export const shops = mysqlTable(
  'shops',
  {
    id: id(),
    publicId: publicId(),
    /** "Mehrob market". */
    name: varchar('name', { length: 160 }).notNull(),
    ownerFullName: varchar('owner_full_name', { length: 120 }).notNull(),
    ownerPhone: varchar('owner_phone', { length: 16 }).notNull(),
    extraPhone: varchar('extra_phone', { length: 16 }),
    /** "Denov, Amir Temur ko'chasi, 11-uy". */
    addressText: varchar('address_text', { length: 255 }).notNull(),
    addressComponents: json('address_components').$type<AddressComponent[]>(),
    landmark: varchar('landmark', { length: 160 }),
    /** Joylashuvi hali belgilanmagan magazin (admin yoki eski ma'lumot) — null. */
    lat: latLng('lat'),
    lng: latLng('lng'),
    geoPrecision: mysqlEnum('geo_precision', GEO_PRECISIONS),
    region: varchar('region', { length: 60 }).notNull(),
    district: varchar('district', { length: 60 }).notNull(),
    /** Fasad rasmi — fayl kaliti (`shops/<ulid>.webp`), B09. */
    photoKey: varchar('photo_key', { length: 100 }),
    /** B67: magazin egasining rasmi. */
    ownerPhotoKey: varchar('owner_photo_key', { length: 100 }),
    inn: varchar('inn', { length: 14 }),
    priceListId: fk('price_list_id')
      .notNull()
      .references(() => priceLists.id),
    creditLimit: money('credit_limit').notNull().default(0),
    /** Admin "Qarzga" usulini yopgan (B17, docs/10 §A3). */
    creditBlocked: boolean('credit_blocked').notNull().default(false),
    balance: money('balance').notNull().default(0),
    minOrderAmount: money('min_order_amount'),
    status: mysqlEnum('status', SHOP_STATUSES).notNull().default('ACTIVE'),
    /** Ro'yxatdan o'tkazgan Diler (AGENT); admin qo'shgan bo'lsa — admin. */
    createdBy: fk('created_by').references(() => users.id),
    assignedAgentId: fk('assigned_agent_id').references(() => users.id),
    notes: text('notes'),
    lastOrderAt: utc('last_order_at'),
    /** Offline outbox identifikatori (docs/13 §9, B09) — bir xil `client_id` ikki marta yaratilmaydi. */
    clientId: char('client_id', { length: 26 }).unique(),
    ...timestamps,
    ...softDelete,
  },
  (t) => [
    index('shops_lat_lng_idx').on(t.lat, t.lng),
    index('shops_updated_idx').on(t.updatedAt),
    index('shops_owner_phone_idx').on(t.ownerPhone),
    index('shops_status_idx').on(t.status),
    index('shops_district_idx').on(t.region, t.district),
    index('shops_price_list_idx').on(t.priceListId),
    index('shops_created_by_idx').on(t.createdBy),
    index('shops_agent_idx').on(t.assignedAgentId),
    // FULLTEXT (name, owner_full_name) — migratsiyada qo'lda (drizzle-kit qo'llamaydi)
  ],
);

/**
 * Diler boshqa dilerning magazinini tahrirlasa — admin tasdig'iga so'rov (docs/13 §6, §11).
 * `changes` — shopPatchSchema bo'yicha tekshirilgan maydonlar.
 */
export const shopChangeRequests = mysqlTable(
  'shop_change_requests',
  {
    id: id(),
    publicId: publicId(),
    shopId: fk('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    requestedBy: fk('requested_by')
      .notNull()
      .references(() => users.id),
    changes: json('changes').$type<Record<string, unknown>>().notNull(),
    status: mysqlEnum('status', SHOP_CHANGE_REQUEST_STATUSES).notNull().default('PENDING'),
    reviewedBy: fk('reviewed_by').references(() => users.id),
    reviewedAt: utc('reviewed_at'),
    reviewComment: varchar('review_comment', { length: 255 }),
    ...timestamps,
  },
  (t) => [
    index('shop_change_requests_shop_idx').on(t.shopId),
    index('shop_change_requests_status_idx').on(t.status, t.createdAt),
  ],
);

/* ------------------------------------------------------------------ geokoder (docs/13 §7.1) */

/**
 * Yandex Geocoder javoblari keshi (90 kun): `r:<lat>,<lng>` (~10 m ga yaxlitlangan) yoki
 * `s:<so'rov>@<lat>,<lng>`. Bir joy ikki marta so'ralmaydi — bepul kalit limiti tejaladi.
 */
export const geoCache = mysqlTable(
  'geo_cache',
  {
    id: id(),
    cacheKey: varchar('cache_key', { length: 191 }).notNull().unique(),
    response: json('response').$type<unknown>().notNull(),
    ...timestamps,
  },
  (t) => [index('geo_cache_created_idx').on(t.createdAt)],
);

/** Kunlik geokoder sarfi (Toshkent kuni). `warned_at` — 80% ogohlantirishi bir marta. */
export const geoUsage = mysqlTable('geo_usage', {
  day: date('day', { mode: 'string' }).primaryKey(),
  count: int('count', { unsigned: true }).notNull().default(0),
  warnedAt: utc('warned_at'),
  ...timestamps,
});

/* ------------------------------------------------------------------ qo'shimcha manzillar */

export const addresses = mysqlTable(
  'addresses',
  {
    id: id(),
    shopId: fk('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    label: varchar('label', { length: 60 }).notNull(),
    addressText: varchar('address_text', { length: 255 }).notNull(),
    landmark: varchar('landmark', { length: 160 }),
    lat: latLng('lat').notNull(),
    lng: latLng('lng').notNull(),
    contactName: varchar('contact_name', { length: 120 }),
    contactPhone: varchar('contact_phone', { length: 16 }),
    isDefault: boolean('is_default').notNull().default(false),
    ...timestamps,
  },
  (t) => [index('addresses_shop_idx').on(t.shopId)],
);

/* ------------------------------------------------------------------ katalog */

export const categories = mysqlTable('categories', {
  id: id(),
  slug: varchar('slug', { length: 60 }).notNull().unique(),
  nameUz: varchar('name_uz', { length: 80 }).notNull(),
  nameRu: varchar('name_ru', { length: 80 }).notNull(),
  sort: int('sort').notNull().default(0),
  icon: varchar('icon', { length: 40 }),
  ...timestamps,
});

export const products = mysqlTable(
  'products',
  {
    id: id(),
    publicId: publicId(),
    slug: varchar('slug', { length: 80 }).notNull().unique(),
    categoryId: fk('category_id')
      .notNull()
      .references(() => categories.id),
    nameUz: varchar('name_uz', { length: 120 }).notNull(),
    nameUzCyrl: varchar('name_uz_cyrl', { length: 120 }).notNull(),
    nameRu: varchar('name_ru', { length: 120 }).notNull(),
    flavor: varchar('flavor', { length: 40 }).notNull(),
    /** Miqdor asosiy birlikda: `measure_unit` = ml → ml, g → gramm (B30). */
    volumeMl: int('volume_ml').notNull(),
    measureUnit: mysqlEnum('measure_unit', ['ml', 'g']).notNull().default('ml'),
    packSize: int('pack_size').notNull(),
    /** Blok tannarxi (B17, ixtiyoriy) — kiritilmasa foyda taxmin qilinmaydi. */
    costPrice: money('cost_price'),
    packWeightG: int('pack_weight_g'),
    sku: varchar('sku', { length: 40 }).unique(),
    barcode: varchar('barcode', { length: 32 }),
    imageUrl: varchar('image_url', { length: 255 }).notNull(),
    shelfLifeDays: int('shelf_life_days'),
    isActive: boolean('is_active').notNull().default(true),
    sort: int('sort').notNull().default(0),
    isMock: boolean('is_mock').notNull().default(false),
    ...timestamps,
    ...softDelete,
  },
  (t) => [
    index('products_category_idx').on(t.categoryId),
    index('products_active_sort_idx').on(t.isActive, t.sort),
  ],
);

export const priceListItems = mysqlTable(
  'price_list_items',
  {
    id: id(),
    priceListId: fk('price_list_id')
      .notNull()
      .references(() => priceLists.id, { onDelete: 'cascade' }),
    productId: fk('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    /** 1 blok narxi, so'm. */
    packPrice: money('pack_price').notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('price_list_items_list_product_uq').on(t.priceListId, t.productId),
    index('price_list_items_product_idx').on(t.productId),
  ],
);

/* ------------------------------------------------------------------ ombor */

export const stock = mysqlTable('stock', {
  productId: fk('product_id')
    .primaryKey()
    .references(() => products.id, { onDelete: 'cascade' }),
  /** DONADA (0014 migratsiyasidan beri). available = on_hand − reserved. */
  onHand: int('on_hand').notNull().default(0),
  reserved: int('reserved').notNull().default(0),
  minLevel: int('min_level').notNull().default(0),
  location: varchar('location', { length: 20 }),
  ...timestamps,
});

/* ------------------------------------------------------------------ buyurtmalar */

export const deliveryTrips = mysqlTable(
  'delivery_trips',
  {
    id: id(),
    publicId: publicId(),
    courierId: fk('courier_id')
      .notNull()
      .references(() => users.id),
    date: date('date', { mode: 'string' }).notNull(),
    status: mysqlEnum('status', TRIP_STATUSES).notNull().default('PLANNED'),
    startedAt: utc('started_at'),
    finishedAt: utc('finished_at'),
    cashTotal: money('cash_total').notNull().default(0),
    cashHandedOver: boolean('cash_handed_over').notNull().default(false),
    handedOverAt: utc('handed_over_at'),
    /** Haqiqatda qabul qilingan naqd (B17); farq bo'lsa izoh majburiy. */
    cashCounted: money('cash_counted'),
    handoverNote: varchar('handover_note', { length: 255 }),
    handedOverBy: fk('handed_over_by').references(() => users.id),
    ...timestamps,
  },
  (t) => [index('delivery_trips_courier_date_idx').on(t.courierId, t.date)],
);

/**
 * Kuryerning oxirgi ma'lum joylashuvi (docs/11 §3; B14 — telefondan, B15 — GPS qurilma ham).
 * Har nuqtada yangilanadi; jonli xarita faqat shu kichik jadvaldan o'qiydi.
 */
export const courierLive = mysqlTable('courier_live', {
  courierId: fk('courier_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  lat: latLng('lat').notNull(),
  lng: latLng('lng').notNull(),
  accuracyM: int('accuracy_m'),
  source: mysqlEnum('source', ['DEVICE', 'PHONE']).notNull().default('PHONE'),
  recordedAt: utc('recorded_at').notNull(),
  speedKmh: smallint('speed_kmh', { unsigned: true }),
  course: smallint('course', { unsigned: true }),
  /** Shu nuqtadan beri `STOP_RADIUS_M` ichida turibdi (null — harakatda). */
  stoppedSince: utc('stopped_since'),
  ...timestamps,
});

/** Joylashuv tarixi (B15, docs/11 §5). 90 kundan eskisi cron bilan o'chadi. */
export const positions = mysqlTable(
  'positions',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    courierId: fk('courier_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    source: mysqlEnum('source', ['DEVICE', 'PHONE']).notNull().default('PHONE'),
    recordedAt: utc('recorded_at').notNull(),
    lat: latLng('lat').notNull(),
    lng: latLng('lng').notNull(),
    speedKmh: smallint('speed_kmh', { unsigned: true }),
    course: smallint('course', { unsigned: true }),
    accuracyM: int('accuracy_m'),
    receivedAt: utc('received_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => [
    index('positions_courier_time_idx').on(t.courierId, t.recordedAt),
    index('positions_recorded_idx').on(t.recordedAt),
  ],
);

export const TRACKING_ALERT_TYPES = [
  'SIGNAL_LOST',
  'LONG_STOP',
  'OVERSPEED',
  'GEOFENCE_ARRIVED',
] as const;

/** Ogohlantirishlar (docs/11 §4): admin xaritasi yonida ko'rinadi. */
export const trackingAlerts = mysqlTable(
  'tracking_alerts',
  {
    id: id(),
    courierId: fk('courier_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: mysqlEnum('type', TRACKING_ALERT_TYPES).notNull(),
    orderId: fk('order_id').references(() => orders.id, { onDelete: 'set null' }),
    meta: json('meta').$type<Record<string, unknown>>(),
    resolvedAt: utc('resolved_at'),
    ...timestamps,
  },
  (t) => [index('tracking_alerts_open_idx').on(t.resolvedAt, t.createdAt)],
);

/** Geofence (docs/11 §8): har bosqich bir marta yoziladi. */
export const orderTracking = mysqlTable('order_tracking', {
  orderId: fk('order_id')
    .primaryKey()
    .references(() => orders.id, { onDelete: 'cascade' }),
  approachAt: utc('approach_at'),
  arrivedAt: utc('arrived_at'),
  ...timestamps,
});

export const orders = mysqlTable(
  'orders',
  {
    id: id(),
    publicId: publicId(),
    number: varchar('number', { length: 20 }).notNull().unique(),
    /** B77: nakladnoy tartib raqami (1, 2, 3 ...) — yaratilganda beriladi, o'zgarmaydi. */
    invoiceNo: int('invoice_no', { unsigned: true }).unique(),
    shopId: fk('shop_id')
      .notNull()
      .references(() => shops.id),
    /** Buyurtmani olgan Diler (AGENT). Admin yaratsa — null. */
    agentId: fk('agent_id').references(() => users.id),
    source: mysqlEnum('source', ORDER_SOURCES).notNull().default('AGENT'),
    /** Rasmiylashtirilgan joy (GPS) va magazingacha masofa — "magazindan uzoqda" belgisi. */
    createdLat: latLng('created_lat'),
    createdLng: latLng('created_lng'),
    createdDistanceM: int('created_distance_m'),
    /** Offline olingan bo'lsa — qurilmadagi haqiqiy vaqt. */
    offlineCreatedAt: utc('offline_created_at'),
    /** Ommaviy chek havolasi `/c/:code` (docs/14). */
    receiptCode: char('receipt_code', { length: 10 }).unique(),
    /** Qurilmada yaratilgan ULID — idempotentlik (`Idempotency-Key`, offline outbox). */
    clientId: char('client_id', { length: 26 }).unique(),
    createdBy: fk('created_by')
      .notNull()
      .references(() => users.id),
    status: mysqlEnum('status', ORDER_STATUS_VALUES).notNull().default('NEW'),
    /** Qo'shimcha manzil tanlangan bo'lsa; asosiy (magazin) manzili — null. */
    addressId: fk('address_id').references(() => addresses.id),
    addressSnapshot: json('address_snapshot').$type<AddressSnapshot>().notNull(),
    deliveryDate: date('delivery_date', { mode: 'string' }).notNull(),
    deliverySlot: varchar('delivery_slot', { length: 11 }).notNull(),
    paymentMethod: mysqlEnum('payment_method', PAYMENT_METHODS).notNull(),
    paymentStatus: mysqlEnum('payment_status', PAYMENT_STATUSES).notNull().default('UNPAID'),
    subtotal: money('subtotal').notNull(),
    discount: money('discount').notNull().default(0),
    total: money('total').notNull(),
    paidAmount: money('paid_amount').notNull().default(0),
    comment: varchar('comment', { length: 500 }),
    adminNote: varchar('admin_note', { length: 500 }),
    rejectReason: varchar('reject_reason', { length: 255 }),
    courierId: fk('courier_id').references(() => users.id),
    tripId: fk('trip_id').references(() => deliveryTrips.id),
    confirmedAt: utc('confirmed_at'),
    readyAt: utc('ready_at'),
    assignedAt: utc('assigned_at'),
    acceptedAt: utc('accepted_at'),
    departedAt: utc('departed_at'),
    deliveredAt: utc('delivered_at'),
    cashCollected: money('cash_collected'),
    /** B57: qarz to'lov muddati (uzaytirilgan bo'lsa); null — yetkazilgan + `creditTermDays`. */
    debtDueOn: date('debt_due_on', { mode: 'string' }),
    /** Optimistik bloklash (If-Match). */
    version: int('version').notNull().default(1),
    ...timestamps,
    ...softDelete,
  },
  (t) => [
    index('orders_status_date_idx').on(t.status, t.deliveryDate),
    index('orders_shop_created_idx').on(t.shopId, t.createdAt),
    index('orders_agent_created_idx').on(t.agentId, t.createdAt),
    index('orders_courier_status_idx').on(t.courierId, t.status),
    index('orders_updated_idx').on(t.updatedAt),
  ],
);

export const orderItems = mysqlTable(
  'order_items',
  {
    id: id(),
    orderId: fk('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: fk('product_id')
      .notNull()
      .references(() => products.id),
    productSnapshot: json('product_snapshot').$type<ProductSnapshot>().notNull(),
    qtyPacks: int('qty_packs').notNull(),
    /** Blokdan ortiq dona (0 … pack_size−1), SAVOLLAR #128. */
    qtyLoose: int('qty_loose').notNull().default(0),
    packSize: int('pack_size').notNull(),
    /** 1 blok narxi (dona narxi = unit_price ÷ pack_size, yaxlitlangan). */
    unitPrice: money('unit_price').notNull(),
    lineTotal: money('line_total').notNull(),
    pickedQty: int('picked_qty'),
    pickedLoose: int('picked_loose'),
    pickNote: varchar('pick_note', { length: 255 }),
    /** B75: bonus qatori — narxi 0, server qoida bo'yicha qo'shadi. */
    isBonus: boolean('is_bonus').notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index('order_items_order_idx').on(t.orderId),
    index('order_items_product_idx').on(t.productId),
  ],
);

/** BRF-YYMMDD-NNNN uchun kunlik hisoblagich (Toshkent kuni): atomik `seq = LAST_INSERT_ID(seq + 1)`. */
/** B77: umumiy hisoblagichlar (`invoice` — nakladnoy raqami). */
export const docCounters = mysqlTable('doc_counters', {
  name: varchar('name', { length: 32 }).primaryKey(),
  seq: int('seq', { unsigned: true }).notNull().default(0),
});

export const orderCounters = mysqlTable('order_counters', {
  day: date('day', { mode: 'string' }).primaryKey(),
  seq: int('seq', { unsigned: true }).notNull().default(0),
});

/** O'zgarmas jurnal — faqat INSERT (UPDATE/DELETE kodda taqiqlangan). */
export const orderEvents = mysqlTable(
  'order_events',
  {
    id: id(),
    orderId: fk('order_id')
      .notNull()
      .references(() => orders.id),
    fromStatus: mysqlEnum('from_status', ORDER_STATUS_VALUES),
    toStatus: mysqlEnum('to_status', ORDER_STATUS_VALUES).notNull(),
    actorId: fk('actor_id').references(() => users.id),
    actorRole: mysqlEnum('actor_role', ROLE_VALUES),
    note: varchar('note', { length: 500 }),
    lat: latLng('lat'),
    lng: latLng('lng'),
    meta: json('meta').$type<Record<string, unknown>>(),
    ...timestamps,
  },
  (t) => [index('order_events_order_created_idx').on(t.orderId, t.createdAt)],
);

export const orderFiles = mysqlTable(
  'order_files',
  {
    id: id(),
    orderId: fk('order_id')
      .notNull()
      .references(() => orders.id),
    kind: mysqlEnum('kind', ORDER_FILE_KINDS).notNull(),
    path: varchar('path', { length: 255 }).notNull(),
    uploadedBy: fk('uploaded_by').references(() => users.id),
    ...timestamps,
  },
  (t) => [index('order_files_order_idx').on(t.orderId)],
);

export const stockMovements = mysqlTable(
  'stock_movements',
  {
    id: id(),
    productId: fk('product_id')
      .notNull()
      .references(() => products.id),
    type: mysqlEnum('type', STOCK_MOVEMENT_TYPES).notNull(),
    /** Donada, ishorali (+ kirim / − chiqim). */
    qty: int('qty').notNull(),
    orderId: fk('order_id').references(() => orders.id),
    userId: fk('user_id').references(() => users.id),
    note: varchar('note', { length: 255 }),
    ...timestamps,
  },
  (t) => [
    index('stock_movements_product_created_idx').on(t.productId, t.createdAt),
    index('stock_movements_order_idx').on(t.orderId),
  ],
);

/**
 * B52: ombor kamomadi haqida xabar (adminga ma'lumot). Mahsulotlar — yuborilgan paytdagi nomi
 * bilan JSON snapshot; `status` — admin ko'rdimi.
 */
export const shortageReports = mysqlTable(
  'shortage_reports',
  {
    id: id(),
    publicId: publicId(),
    createdBy: fk('created_by')
      .notNull()
      .references(() => users.id),
    items: json('items').$type<{ productId: string; name: string; qtyPacks: number }[]>().notNull(),
    note: varchar('note', { length: 1000 }),
    status: mysqlEnum('status', ['NEW', 'SEEN']).notNull().default('NEW'),
    seenBy: fk('seen_by').references(() => users.id),
    seenAt: utc('seen_at'),
    ...timestamps,
  },
  (t) => [index('shortage_reports_status_created_idx').on(t.status, t.createdAt)],
);

/**
 * B54: ichki chat. `thread_key` — `all` | `role:<ROL>` | `dm:<publicIdA>:<publicIdB>`
 * (packages/shared/src/chat.ts). Xabar o'zgarmaydi; o'qilganlik — `chat_reads` da.
 */
export const chatMessages = mysqlTable(
  'chat_messages',
  {
    id: id(),
    threadKey: varchar('thread_key', { length: 64 }).notNull(),
    senderId: fk('sender_id')
      .notNull()
      .references(() => users.id),
    body: varchar('body', { length: 1000 }).notNull(),
    ...timestamps,
  },
  (t) => [
    index('chat_messages_thread_idx').on(t.threadKey, t.id),
    index('chat_messages_sender_idx').on(t.senderId, t.threadKey),
  ],
);

/** B54: har bir xodim har bir suhbatda qaysi xabargacha o'qigan. */
export const chatReads = mysqlTable(
  'chat_reads',
  {
    userId: fk('user_id')
      .notNull()
      .references(() => users.id),
    threadKey: varchar('thread_key', { length: 64 }).notNull(),
    lastReadId: bigint('last_read_id', { mode: 'number', unsigned: true }).notNull().default(0),
    updatedAt: utc('updated_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`)
      .$onUpdateFn(() => new Date()),
  },
  (t) => [primaryKey({ columns: [t.userId, t.threadKey] })],
);

/** B57: qarz o'zgarishlari (to'lov — `ledger_entries` da; bu yerda muddat uzaytirish). */
export const debtEvents = mysqlTable(
  'debt_events',
  {
    id: id(),
    shopId: fk('shop_id')
      .notNull()
      .references(() => shops.id),
    orderId: fk('order_id').references(() => orders.id),
    type: mysqlEnum('type', ['EXTEND']).notNull(),
    dueFrom: date('due_from', { mode: 'string' }),
    dueTo: date('due_to', { mode: 'string' }),
    note: varchar('note', { length: 255 }),
    createdBy: fk('created_by')
      .notNull()
      .references(() => users.id),
    ...timestamps,
  },
  (t) => [index('debt_events_shop_created_idx').on(t.shopId, t.createdAt)],
);

/* ------------------------------------------------------------------ moliya */

export const ledgerEntries = mysqlTable(
  'ledger_entries',
  {
    id: id(),
    shopId: fk('shop_id')
      .notNull()
      .references(() => shops.id),
    orderId: fk('order_id').references(() => orders.id),
    type: mysqlEnum('type', LEDGER_ENTRY_TYPES).notNull(),
    /** + to'lov / − qarz. */
    amount: money('amount').notNull(),
    note: varchar('note', { length: 255 }),
    /** To'lov qaysi kassaga tushdi (B17); kuryer naqdi — null (reys topshirilganda kassaga). */
    cashAccountId: fk('cash_account_id').references(() => cashAccounts.id),
    /** Storno yozuvi uchun — asl yozuv (B17). */
    reversalOfId: fk('reversal_of_id'),
    /** Asl yozuv storno qilingan vaqt (ikki marta storno bo'lmasin). */
    reversedAt: utc('reversed_at'),
    createdBy: fk('created_by').references(() => users.id),
    /** B64: xodim (agent) qo'lidagi naqd kassaga topshirilgan — `staff_handovers`. */
    handoverId: fk('handover_id'),
    ...timestamps,
  },
  (t) => [
    index('ledger_entries_shop_created_idx').on(t.shopId, t.createdAt),
    index('ledger_entries_held_idx').on(t.createdBy, t.handoverId),
    index('ledger_entries_order_idx').on(t.orderId),
    index('ledger_entries_type_created_idx').on(t.type, t.createdAt),
  ],
);

/* ------------------------------------------------------------------ B64: xodim naqdi va qarzi */

/** Agent (kuryerdan boshqa xodim) qo'lidagi naqdni kassaga topshirish. */
export const staffHandovers = mysqlTable(
  'staff_handovers',
  {
    id: id(),
    publicId: publicId(),
    userId: fk('user_id')
      .notNull()
      .references(() => users.id),
    expected: money('expected').notNull(),
    counted: money('counted').notNull(),
    note: varchar('note', { length: 255 }),
    createdBy: fk('created_by').references(() => users.id),
    ...timestamps,
  },
  (t) => [index('staff_handovers_user_idx').on(t.userId)],
);

/**
 * Xodim qarzi: naqd topshirishda kam berilgan summa (kuryer reysi yoki agent naqdi).
 * `paid` — qaytarilgan qismi; `amount - paid` — qoldiq.
 */
export const staffDebts = mysqlTable(
  'staff_debts',
  {
    id: id(),
    publicId: publicId(),
    userId: fk('user_id')
      .notNull()
      .references(() => users.id),
    amount: money('amount').notNull(),
    paid: money('paid').notNull().default(0),
    note: varchar('note', { length: 255 }).notNull(),
    tripId: fk('trip_id').references(() => deliveryTrips.id),
    handoverId: fk('handover_id').references(() => staffHandovers.id),
    settledAt: utc('settled_at'),
    createdBy: fk('created_by').references(() => users.id),
    ...timestamps,
  },
  (t) => [index('staff_debts_user_idx').on(t.userId, t.settledAt)],
);

/* ------------------------------------------------------------------ moliya: kassalar (B17, docs/10 §A4) */

export const cashAccounts = mysqlTable('cash_accounts', {
  id: id(),
  name: varchar('name', { length: 80 }).notNull(),
  type: mysqlEnum('type', CASH_ACCOUNT_TYPES).notNull(),
  isActive: boolean('is_active').notNull().default(true),
  /** Kesh: SUM(cash_movements.amount) — o'sha tranzaksiyada yangilanadi. */
  balance: money('balance').notNull().default(0),
  sortOrder: int('sort_order').notNull().default(0),
  ...timestamps,
});

export const expenseCategories = mysqlTable('expense_categories', {
  id: id(),
  name: varchar('name', { length: 60 }).notNull(),
  icon: mysqlEnum('icon', EXPENSE_ICONS).notNull().default('circle'),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: int('sort_order').notNull().default(0),
  ...timestamps,
});

export const expenses = mysqlTable(
  'expenses',
  {
    id: id(),
    categoryId: fk('category_id')
      .notNull()
      .references(() => expenseCategories.id),
    cashAccountId: fk('cash_account_id')
      .notNull()
      .references(() => cashAccounts.id),
    amount: money('amount').notNull(),
    spentAt: date('spent_at', { mode: 'string' }).notNull(),
    note: varchar('note', { length: 255 }),
    /** Chek rasmi kaliti (`expenses/<ULID>.<ext>`). */
    receiptKey: varchar('receipt_key', { length: 100 }),
    createdBy: fk('created_by').references(() => users.id),
    /** Bekor qilingan (o'chirish yo'q — teskari kassa harakati bilan). */
    cancelledAt: utc('cancelled_at'),
    cancelReason: varchar('cancel_reason', { length: 255 }),
    ...timestamps,
  },
  (t) => [
    index('expenses_spent_idx').on(t.spentAt),
    index('expenses_category_idx').on(t.categoryId, t.spentAt),
  ],
);

export const cashMovements = mysqlTable(
  'cash_movements',
  {
    id: id(),
    cashAccountId: fk('cash_account_id')
      .notNull()
      .references(() => cashAccounts.id),
    type: mysqlEnum('type', CASH_MOVEMENT_TYPES).notNull(),
    /** + kirim / − chiqim. */
    amount: money('amount').notNull(),
    ledgerEntryId: fk('ledger_entry_id').references(() => ledgerEntries.id),
    expenseId: fk('expense_id').references(() => expenses.id),
    tripId: fk('trip_id').references(() => deliveryTrips.id),
    /** O'tkazmaning ikki tomoni bir-biriga bog'lanadi. */
    transferPeerId: fk('transfer_peer_id'),
    note: varchar('note', { length: 255 }),
    createdBy: fk('created_by').references(() => users.id),
    ...timestamps,
  },
  (t) => [
    index('cash_movements_account_created_idx').on(t.cashAccountId, t.createdAt),
    index('cash_movements_ledger_idx').on(t.ledgerEntryId),
    index('cash_movements_trip_idx').on(t.tripId),
  ],
);

/** To'lovni buyurtmalarga taqsimlash (FIFO yoki qo'lda). Storno — manfiy satr. */
export const paymentAllocations = mysqlTable(
  'payment_allocations',
  {
    id: id(),
    ledgerEntryId: fk('ledger_entry_id')
      .notNull()
      .references(() => ledgerEntries.id),
    orderId: fk('order_id')
      .notNull()
      .references(() => orders.id),
    amount: money('amount').notNull(),
    ...timestamps,
  },
  (t) => [
    index('payment_allocations_ledger_idx').on(t.ledgerEntryId),
    index('payment_allocations_order_idx').on(t.orderId),
  ],
);

/** Kunlik kassa yopilishi (Z-hisobot). Kassa+sana bo'yicha bitta. */
export const cashClosings = mysqlTable(
  'cash_closings',
  {
    id: id(),
    cashAccountId: fk('cash_account_id')
      .notNull()
      .references(() => cashAccounts.id),
    date: date('date', { mode: 'string' }).notNull(),
    opening: money('opening').notNull(),
    totalIn: money('total_in').notNull(),
    totalOut: money('total_out').notNull(),
    closing: money('closing').notNull(),
    counted: money('counted').notNull(),
    diff: money('diff').notNull(),
    note: varchar('note', { length: 255 }),
    closedBy: fk('closed_by').references(() => users.id),
    ...timestamps,
  },
  (t) => [uniqueIndex('cash_closings_account_date_uq').on(t.cashAccountId, t.date)],
);

/* ------------------------------------------------------------------ bildirishnomalar */

export const pushSubscriptions = mysqlTable(
  'push_subscriptions',
  {
    id: id(),
    userId: fk('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: varchar('endpoint', { length: 500 }).notNull().unique(),
    p256dh: varchar('p256dh', { length: 120 }).notNull(),
    auth: varchar('auth', { length: 60 }).notNull(),
    userAgent: varchar('user_agent', { length: 255 }),
    lastUsedAt: utc('last_used_at'),
    ...timestamps,
  },
  (t) => [index('push_subscriptions_user_idx').on(t.userId)],
);

export const notifications = mysqlTable(
  'notifications',
  {
    id: id(),
    userId: fk('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 40 }).notNull(),
    title: varchar('title', { length: 160 }).notNull(),
    body: varchar('body', { length: 500 }),
    orderId: fk('order_id').references(() => orders.id),
    readAt: utc('read_at'),
    /** Web-push yuborish holati (B16). Push obunasi yo'q bo'lsa — SKIPPED. */
    pushState: mysqlEnum('push_state', DELIVERY_STATES).notNull().default('PENDING'),
    /** Shaxsiy Telegram (B16). Hisob ulanmagan yoki rolga kerak emas — SKIPPED. */
    tgState: mysqlEnum('tg_state', DELIVERY_STATES).notNull().default('PENDING'),
    ...timestamps,
  },
  (t) => [
    index('notifications_user_read_idx').on(t.userId, t.readAt, t.createdAt),
    index('notifications_push_idx').on(t.pushState, t.createdAt),
    index('notifications_tg_idx').on(t.tgState, t.createdAt),
  ],
);

/** Bir martalik hodisalar (eslatma, kunlik hisobot) — takror yuborilmasin. */
export const notificationMarks = mysqlTable('notification_marks', {
  key: varchar('key', { length: 80 }).primaryKey(),
  createdAt: utc('created_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`),
});

/* ------------------------------------------------------------------ Telegram bot (docs/12 §5) */

/** Zavod boti — bitta qator (id = 1). Token AES-256-GCM bilan shifrlangan (base64). */
export const telegramBot = mysqlTable('telegram_bot', {
  id: int('id', { unsigned: true }).primaryKey(),
  botId: bigint('bot_id', { mode: 'number' }),
  username: varchar('username', { length: 64 }),
  name: varchar('name', { length: 128 }),
  tokenEnc: varchar('token_enc', { length: 255 }),
  tokenLast4: char('token_last4', { length: 4 }),
  webhookSecretHash: char('webhook_secret_hash', { length: 64 }),
  status: mysqlEnum('status', TELEGRAM_BOT_STATUSES).notNull().default('DISCONNECTED'),
  lastError: varchar('last_error', { length: 255 }),
  lastUpdateAt: utc('last_update_at'),
  connectedBy: fk('connected_by').references(() => users.id),
  connectedAt: utc('connected_at'),
  ...timestamps,
});

export const telegramChats = mysqlTable(
  'telegram_chats',
  {
    id: id(),
    chatId: bigint('chat_id', { mode: 'number' }).notNull().unique(),
    type: mysqlEnum('type', ['PRIVATE', 'GROUP', 'SUPERGROUP']).notNull(),
    title: varchar('title', { length: 128 }),
    purpose: mysqlEnum('purpose', TELEGRAM_CHAT_PURPOSES).notNull(),
    userId: fk('user_id').references(() => users.id, { onDelete: 'cascade' }),
    linkedAt: utc('linked_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (t) => [index('telegram_chats_purpose_idx').on(t.purpose, t.isActive)],
);

export const telegramLinkCodes = mysqlTable('telegram_link_codes', {
  code: varchar('code', { length: 24 }).primaryKey(),
  purpose: mysqlEnum('purpose', TELEGRAM_CHAT_PURPOSES).notNull(),
  userId: fk('user_id').references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: utc('expires_at').notNull(),
  usedAt: utc('used_at'),
  createdAt: utc('created_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`),
});

export const telegramOutbox = mysqlTable(
  'telegram_outbox',
  {
    id: id(),
    chatId: bigint('chat_id', { mode: 'number' }).notNull(),
    text: text('text').notNull(),
    replyMarkup: json('reply_markup').$type<unknown>(),
    notificationId: fk('notification_id').references(() => notifications.id, {
      onDelete: 'set null',
    }),
    status: mysqlEnum('status', OUTBOX_STATUSES).notNull().default('PENDING'),
    attempts: smallint('attempts', { unsigned: true }).notNull().default(0),
    nextTryAt: utc('next_try_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    sentAt: utc('sent_at'),
    tgMessageId: bigint('tg_message_id', { mode: 'number' }),
    /** B27: admin "xabarlarni o'chirish" — Telegramdan o'chirilgan vaqt. */
    deletedAt: utc('deleted_at'),
    error: varchar('error', { length: 255 }),
    ...timestamps,
  },
  (t) => [
    index('telegram_outbox_status_idx').on(t.status, t.nextTryAt),
    index('telegram_outbox_chat_idx').on(t.chatId, t.sentAt),
  ],
);

/** Inline tugma nonce'lari — bir martalik (docs/12 §4). */
export const telegramActions = mysqlTable('telegram_actions', {
  nonce: varchar('nonce', { length: 24 }).primaryKey(),
  orderId: fk('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  kind: mysqlEnum('kind', ['ORDER_NEW', 'COURIER_ASSIGNED']).notNull(),
  usedAt: utc('used_at'),
  usedBy: fk('used_by').references(() => users.id),
  result: varchar('result', { length: 160 }),
  createdAt: utc('created_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`),
});

/** Hodisa → guruh (admin sozlamasi). Qator yo'q bo'lsa — DEFAULT_EVENT_ROUTES. */
export const telegramEventRoutes = mysqlTable(
  'telegram_event_routes',
  {
    event: varchar('event', { length: 30 }).notNull(),
    purpose: mysqlEnum('purpose', CHAT_PURPOSES).notNull(),
    enabled: boolean('enabled').notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.event, t.purpose] })],
);

/**
 * B27: hodim turi kaliti (docs/16 §8). Kalit AES-256-GCM bilan (admin qayta ko'radi),
 * qidirish — SHA-256 xeshi bo'yicha.
 */
export const telegramRoleKeys = mysqlTable('telegram_role_keys', {
  role: mysqlEnum('role', TELEGRAM_KEY_ROLES).primaryKey(),
  keyEnc: varchar('key_enc', { length: 255 }).notNull(),
  keyHash: char('key_hash', { length: 64 }).notNull().unique(),
  rotatedBy: fk('rotated_by').references(() => users.id, { onDelete: 'set null' }),
  rotatedAt: utc('rotated_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`),
  ...timestamps,
});

/** B27: shaxsiy chatdagi kalit holati — kalit qabul qilindi, telefon kutilmoqda; xato urinishlar. */
export const telegramKeySessions = mysqlTable('telegram_key_sessions', {
  chatId: bigint('chat_id', { mode: 'number' }).primaryKey(),
  role: mysqlEnum('role', TELEGRAM_KEY_ROLES),
  expiresAt: utc('expires_at'),
  failedAttempts: tinyint('failed_attempts', { unsigned: true }).notNull().default(0),
  blockedUntil: utc('blocked_until'),
  ...timestamps,
});

/** B27 (R27): hodisa → hodim turi (shaxsiy Telegram). Qator yo'q bo'lsa — defaultPersonalRoute. */
export const telegramPersonalRoutes = mysqlTable(
  'telegram_personal_routes',
  {
    event: varchar('event', { length: 30 }).notNull(),
    target: mysqlEnum('target', PERSONAL_TARGETS).notNull(),
    enabled: boolean('enabled').notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.event, t.target] })],
);

/* ------------------------------------------------------------------ tizim */

export const settings = mysqlTable('settings', {
  key: varchar('key', { length: 60 }).primaryKey(),
  value: json('value').$type<unknown>().notNull(),
  ...timestamps,
});

export const auditLogs = mysqlTable(
  'audit_logs',
  {
    id: id(),
    userId: fk('user_id').references(() => users.id),
    action: varchar('action', { length: 60 }).notNull(),
    entity: varchar('entity', { length: 40 }).notNull(),
    entityId: varchar('entity_id', { length: 40 }),
    before: json('before').$type<unknown>(),
    after: json('after').$type<unknown>(),
    ip: varchar('ip', { length: 45 }),
    ...timestamps,
  },
  (t) => [
    index('audit_logs_entity_idx').on(t.entity, t.entityId),
    index('audit_logs_created_idx').on(t.createdAt),
    index('audit_logs_user_idx').on(t.userId),
  ],
);

/* ------------------------------------------------------------------ obuna (docs/09 §5) */

/**
 * Oylik obuna — doim bitta qator (id = 1). `paid_until`, `plan`, `install_id` LICENSE_SECRET bilan
 * HMAC-SHA256 imzolanadi (lib/license.ts): qo'lda o'zgartirilsa — SUSPENDED + TAMPER_DETECTED.
 */
export const subscription = mysqlTable('subscription', {
  id: int('id').primaryKey(),
  installId: char('install_id', { length: 26 }).notNull(),
  clientName: varchar('client_name', { length: 160 }).notNull(),
  plan: varchar('plan', { length: 40 }).notNull(),
  monthlyFee: money('monthly_fee').notNull(),
  paidUntil: utc('paid_until').notNull(),
  graceDays: tinyint('grace_days', { unsigned: true }).notNull().default(3),
  manualLock: boolean('manual_lock').notNull().default(false),
  lockReason: varchar('lock_reason', { length: 255 }),
  signature: char('signature', { length: 64 }).notNull(),
  ...timestamps,
});

export const subscriptionPayments = mysqlTable(
  'subscription_payments',
  {
    id: id(),
    publicId: publicId(),
    amount: money('amount').notNull(),
    months: tinyint('months', { unsigned: true }).notNull(),
    method: mysqlEnum('method', SUBSCRIPTION_PAYMENT_METHODS).notNull(),
    paidAt: utc('paid_at').notNull(),
    periodFrom: date('period_from', { mode: 'string' }).notNull(),
    periodTo: date('period_to', { mode: 'string' }).notNull(),
    note: varchar('note', { length: 500 }),
    createdBy: fk('created_by')
      .notNull()
      .references(() => users.id),
    receiptFileId: varchar('receipt_file_id', { length: 120 }),
    ...timestamps,
  },
  (t) => [index('subscription_payments_paid_idx').on(t.paidAt)],
);

export const subscriptionEvents = mysqlTable(
  'subscription_events',
  {
    id: id(),
    type: mysqlEnum('type', SUBSCRIPTION_EVENT_TYPES).notNull(),
    meta: json('meta').$type<Record<string, unknown>>(),
    actorId: fk('actor_id').references(() => users.id),
    ...timestamps,
  },
  (t) => [index('subscription_events_type_idx').on(t.type, t.createdAt)],
);

/* ------------------------------------------------------------------ faoliyat (docs/15 §A2) */

export const activityLog = mysqlTable(
  'activity_log',
  {
    id: id(),
    userId: fk('user_id').references(() => users.id),
    role: mysqlEnum('role', ROLE_VALUES),
    action: mysqlEnum('action', ACTIVITY_ACTIONS).notNull(),
    entity: varchar('entity', { length: 40 }).notNull(),
    entityId: varchar('entity_id', { length: 40 }).notNull(),
    summary: varchar('summary', { length: 255 }).notNull(),
    amount: money('amount'),
    lat: latLng('lat'),
    lng: latLng('lng'),
    ...timestamps,
  },
  (t) => [
    index('activity_log_user_created_idx').on(t.userId, t.createdAt),
    index('activity_log_created_idx').on(t.createdAt),
  ],
);

/* ------------------------------------------------------------------ cheklar (docs/14 §5) */

export const receipts = mysqlTable(
  'receipts',
  {
    id: id(),
    publicId: publicId(),
    orderId: fk('order_id')
      .notNull()
      .references(() => orders.id),
    kind: mysqlEnum('kind', RECEIPT_KINDS).notNull(),
    code: char('code', { length: 10 }).notNull().unique(),
    snapshot: json('snapshot').$type<ReceiptSnapshot>().notNull(),
    createdBy: fk('created_by')
      .notNull()
      .references(() => users.id),
    method: mysqlEnum('method', RECEIPT_METHODS),
    printedCount: int('printed_count', { unsigned: true }).notNull().default(0),
    ...timestamps,
  },
  (t) => [index('receipts_order_idx').on(t.orderId, t.kind)],
);

/* ------------------------------------------------------------------ B98: passkey (Face ID) */

/**
 * B98: WebAuthn passkey — SMY Control'ga Face ID / Touch ID bilan kirish (faqat VENDOR).
 * Maxfiy kalit qurilmada qoladi; bazada faqat ochiq kalit (base64url) va hisoblagich.
 */
export const passkeys = mysqlTable(
  'passkeys',
  {
    id: id(),
    publicId: publicId(),
    userId: fk('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    credentialId: varchar('credential_id', { length: 255 }).notNull().unique(),
    publicKey: text('public_key').notNull(),
    counter: int('counter', { unsigned: true }).notNull().default(0),
    transports: json('transports').$type<string[]>(),
    label: varchar('label', { length: 120 }).notNull(),
    lastUsedAt: utc('last_used_at'),
    ...timestamps,
  },
  (t) => [index('passkeys_user_idx').on(t.userId)],
);
