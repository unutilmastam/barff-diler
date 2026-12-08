/**
 * Baza sxemasi — docs/03-MALUMOTLAR-BAZASI.md (yagona manba).
 * Enum qiymatlari packages/shared/src/enums.ts dan.
 * Kodlash: utf8mb4_unicode_ci (migratsiyada jadval darajasida).
 */
import {
  APPLICATION_STATUSES,
  COURIER_STATUSES,
  DEALER_STATUSES,
  LEDGER_ENTRY_TYPES,
  LOCALES,
  ORDER_FILE_KINDS,
  ORDER_STATUS_VALUES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  ROLE_VALUES,
  STOCK_MOVEMENT_TYPES,
  TRIP_STATUSES,
} from '@barff/shared';
import {
  bigint,
  boolean,
  char,
  date,
  decimal,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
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
  imageUrl: string;
}

const latLng = (name: string) => decimal(name, { precision: 9, scale: 6, mode: 'number' });

/* ------------------------------------------------------------------ foydalanuvchilar */

export const users = mysqlTable(
  'users',
  {
    id: id(),
    publicId: publicId(),
    phone: varchar('phone', { length: 16 }).notNull().unique(),
    passwordHash: varchar('password_hash', { length: 72 }).notNull(),
    fullName: varchar('full_name', { length: 120 }).notNull(),
    role: mysqlEnum('role', ROLE_VALUES).notNull(),
    avatarUrl: varchar('avatar_url', { length: 255 }),
    locale: mysqlEnum('locale', LOCALES).notNull().default('uz'),
    telegramChatId: bigint('telegram_chat_id', { mode: 'number' }),
    isActive: boolean('is_active').notNull().default(true),
    /** docs/07: admin parolni tiklasa — birinchi kirishda almashtirish majburiy. */
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    lastSeenAt: utc('last_seen_at'),
    vehicle: varchar('vehicle', { length: 60 }),
    courierStatus: mysqlEnum('courier_status', COURIER_STATUSES),
    ...timestamps,
  },
  (t) => [index('users_role_idx').on(t.role)],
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
    ...timestamps,
  },
  (t) => [
    index('refresh_tokens_user_idx').on(t.userId),
    index('refresh_tokens_expires_idx').on(t.expiresAt),
  ],
);

/* ------------------------------------------------------------------ narx turlari */

export const priceLists = mysqlTable('price_lists', {
  id: id(),
  name: varchar('name', { length: 60 }).notNull().unique(),
  isDefault: boolean('is_default').notNull().default(false),
  ...timestamps,
});

/* ------------------------------------------------------------------ dilerlar */

export const dealers = mysqlTable(
  'dealers',
  {
    id: id(),
    publicId: publicId(),
    companyName: varchar('company_name', { length: 160 }).notNull(),
    inn: varchar('inn', { length: 14 }),
    contactName: varchar('contact_name', { length: 120 }).notNull(),
    contactPhone: varchar('contact_phone', { length: 16 }).notNull(),
    region: varchar('region', { length: 60 }).notNull(),
    district: varchar('district', { length: 60 }).notNull(),
    priceListId: fk('price_list_id')
      .notNull()
      .references(() => priceLists.id),
    creditLimit: money('credit_limit').notNull().default(0),
    balance: money('balance').notNull().default(0),
    minOrderAmount: money('min_order_amount'),
    status: mysqlEnum('status', DEALER_STATUSES).notNull().default('PENDING'),
    notes: text('notes'),
    ...timestamps,
    ...softDelete,
  },
  (t) => [
    index('dealers_status_idx').on(t.status),
    index('dealers_district_idx').on(t.region, t.district),
    index('dealers_price_list_idx').on(t.priceListId),
  ],
);

export const dealerMembers = mysqlTable(
  'dealer_members',
  {
    id: id(),
    dealerId: fk('dealer_id')
      .notNull()
      .references(() => dealers.id, { onDelete: 'cascade' }),
    userId: fk('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    isOwner: boolean('is_owner').notNull().default(false),
    ...timestamps,
  },
  (t) => [index('dealer_members_dealer_idx').on(t.dealerId)],
);

export const addresses = mysqlTable(
  'addresses',
  {
    id: id(),
    dealerId: fk('dealer_id')
      .notNull()
      .references(() => dealers.id, { onDelete: 'cascade' }),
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
  (t) => [index('addresses_dealer_idx').on(t.dealerId)],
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
    volumeMl: int('volume_ml').notNull(),
    packSize: int('pack_size').notNull(),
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
    /** 1 yashik narxi, so'm. */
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
  /** Yashik. available = on_hand − reserved. */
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
    ...timestamps,
  },
  (t) => [index('delivery_trips_courier_date_idx').on(t.courierId, t.date)],
);

export const orders = mysqlTable(
  'orders',
  {
    id: id(),
    publicId: publicId(),
    number: varchar('number', { length: 20 }).notNull().unique(),
    dealerId: fk('dealer_id')
      .notNull()
      .references(() => dealers.id),
    createdBy: fk('created_by')
      .notNull()
      .references(() => users.id),
    status: mysqlEnum('status', ORDER_STATUS_VALUES).notNull().default('NEW'),
    addressId: fk('address_id')
      .notNull()
      .references(() => addresses.id),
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
    /** Optimistik bloklash (If-Match). */
    version: int('version').notNull().default(1),
    ...timestamps,
    ...softDelete,
  },
  (t) => [
    index('orders_status_date_idx').on(t.status, t.deliveryDate),
    index('orders_dealer_created_idx').on(t.dealerId, t.createdAt),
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
    packSize: int('pack_size').notNull(),
    /** 1 yashik narxi. */
    unitPrice: money('unit_price').notNull(),
    lineTotal: money('line_total').notNull(),
    pickedQty: int('picked_qty'),
    pickNote: varchar('pick_note', { length: 255 }),
    ...timestamps,
  },
  (t) => [
    index('order_items_order_idx').on(t.orderId),
    index('order_items_product_idx').on(t.productId),
  ],
);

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
    /** Yashik, ishorali (+ kirim / − chiqim). */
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

/* ------------------------------------------------------------------ moliya */

export const ledgerEntries = mysqlTable(
  'ledger_entries',
  {
    id: id(),
    dealerId: fk('dealer_id')
      .notNull()
      .references(() => dealers.id),
    orderId: fk('order_id').references(() => orders.id),
    type: mysqlEnum('type', LEDGER_ENTRY_TYPES).notNull(),
    /** + to'lov / − qarz. */
    amount: money('amount').notNull(),
    note: varchar('note', { length: 255 }),
    createdBy: fk('created_by').references(() => users.id),
    ...timestamps,
  },
  (t) => [
    index('ledger_entries_dealer_created_idx').on(t.dealerId, t.createdAt),
    index('ledger_entries_order_idx').on(t.orderId),
  ],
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
    ...timestamps,
  },
  (t) => [index('notifications_user_read_idx').on(t.userId, t.readAt, t.createdAt)],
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

export const dealerApplications = mysqlTable(
  'dealer_applications',
  {
    id: id(),
    companyName: varchar('company_name', { length: 160 }).notNull(),
    contactName: varchar('contact_name', { length: 120 }).notNull(),
    phone: varchar('phone', { length: 16 }).notNull(),
    region: varchar('region', { length: 60 }).notNull(),
    message: varchar('message', { length: 1000 }),
    status: mysqlEnum('status', APPLICATION_STATUSES).notNull().default('NEW'),
    ...timestamps,
  },
  (t) => [index('dealer_applications_status_idx').on(t.status, t.createdAt)],
);
