import {
  DEFAULT_EVENT_ROUTES,
  EVENT_RULES,
  ORDER_ACTIONS,
  PERSONAL_TARGETS,
  appForRole,
  canTransition,
  defaultPersonalRoute,
  encodeOrderCallback,
  type ChatPurpose,
  type PersonalTarget,
  type Locale,
  type NotificationEvent,
  type OrderStatus,
  type Role,
} from '@barff/shared';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { randomBytes } from 'node:crypto';
import type { DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import type { InlineButton, InlineKeyboard } from '../../lib/telegram-api';
import {
  BOT,
  orderTelegram,
  orderText,
  yandexRoute,
  type EventExtra,
  type OrderBrief,
} from './texts';

/**
 * Bildirishnoma markazi (B16, docs/01 §8): buyurtma hodisasi → qabul qiluvchilar →
 * `notifications` (ilova + push navbati) va `telegram_outbox` (shaxsiy + guruhlar).
 * Holat o'zgarishi bilan BITTA tranzaksiyada yoziladi; yuborish — dispetcher (fon).
 */

let appUrl = 'http://localhost:5173';
/** buildApp chaqiradi (`APP_URL`): tugma havolalari uchun. */
export function setNotifyAppUrl(url: string): void {
  appUrl = url.replace(/\/$/, '');
}
export function publicAppUrl(): string {
  return appUrl;
}

/** Yangi yozuv paydo bo'ldi — dispetcherni tezroq uyg'otish (ixtiyoriy). */
let kick: (() => void) | null = null;
export function onNotifyQueued(fn: (() => void) | null): void {
  kick = fn;
}
export function notifyQueued(): void {
  kick?.();
}

/** Rol uchun buyurtma sahifasi (push va "Ilovada ochish"). */
export function orderPath(role: Role, orderPublicId: string | null): string {
  const app = appForRole(role);
  if (!app) return '/';
  if (!orderPublicId) return `${app.base}notifications`;
  switch (app.id) {
    case 'diler':
      return `${app.base}orders/${orderPublicId}`;
    case 'admin':
      return `${app.base}orders/${orderPublicId}`;
    case 'ombor':
      return `${app.base}pick/${orderPublicId}`;
    case 'kuryer':
      return `${app.base}task/${orderPublicId}`;
    default:
      return app.base;
  }
}

export function newNonce(): string {
  return randomBytes(12).toString('base64url');
}

export async function orderBrief(db: DbExecutor, orderId: number): Promise<OrderBrief | null> {
  const agent = alias(s.users, 'agent');
  const courier = alias(s.users, 'courier');
  const [row] = await db
    .select({
      o: s.orders,
      shopName: s.shops.name,
      agentName: agent.fullName,
      courierName: courier.fullName,
      courierPhone: courier.phone,
    })
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .leftJoin(agent, eq(agent.id, s.orders.agentId))
    .leftJoin(courier, eq(courier.id, s.orders.courierId))
    .where(eq(s.orders.id, orderId))
    .limit(1);
  if (!row) return null;
  const items = await db
    .select({
      snap: s.orderItems.productSnapshot,
      packs: s.orderItems.qtyPacks,
      loose: s.orderItems.qtyLoose,
    })
    .from(s.orderItems)
    .where(eq(s.orderItems.orderId, orderId));
  const a = row.o.addressSnapshot;
  return {
    id: row.o.id,
    publicId: row.o.publicId,
    number: row.o.number,
    shopName: row.shopName,
    address: a.addressText,
    landmark: a.landmark,
    lat: a.lat,
    lng: a.lng,
    total: row.o.total,
    paymentMethod: row.o.paymentMethod,
    deliveryDate: row.o.deliveryDate,
    deliverySlot: row.o.deliverySlot,
    agentName: row.agentName,
    courierName: row.courierName,
    courierPhone: row.courierPhone,
    rejectReason: row.o.rejectReason,
    items: items.map((i) => ({
      name: i.snap.nameUz,
      nameRu: i.snap.nameRu,
      packs: i.packs,
      loose: i.loose,
    })),
  };
}

export async function botConnected(db: DbExecutor): Promise<boolean> {
  const [bot] = await db
    .select({ status: s.telegramBot.status })
    .from(s.telegramBot)
    .where(eq(s.telegramBot.id, 1))
    .limit(1);
  return bot?.status === 'CONNECTED';
}

/** Hodisa → yoqilgan guruhlar (admin sozlamasi yoki standart). */
export async function routesFor(db: DbExecutor, event: NotificationEvent): Promise<ChatPurpose[]> {
  const rows = await db
    .select({ purpose: s.telegramEventRoutes.purpose, enabled: s.telegramEventRoutes.enabled })
    .from(s.telegramEventRoutes)
    .where(eq(s.telegramEventRoutes.event, event));
  const set = new Set<ChatPurpose>(DEFAULT_EVENT_ROUTES[event]);
  for (const r of rows) {
    if (r.enabled) set.add(r.purpose);
    else set.delete(r.purpose);
  }
  return [...set];
}

/** Shaxsiy Telegram: hodisa → yoqilgan hodim turlari (B27, R27). */
export async function personalTargetsFor(
  db: DbExecutor,
  event: NotificationEvent,
): Promise<Set<PersonalTarget>> {
  const rows = await db
    .select({
      target: s.telegramPersonalRoutes.target,
      enabled: s.telegramPersonalRoutes.enabled,
    })
    .from(s.telegramPersonalRoutes)
    .where(eq(s.telegramPersonalRoutes.event, event));
  const saved = new Map(rows.map((r) => [r.target, r.enabled]));
  const out = new Set<PersonalTarget>();
  for (const t of PERSONAL_TARGETS) {
    const d = defaultPersonalRoute(event, t);
    if (d !== null && (saved.get(t) ?? d)) out.add(t);
  }
  return out;
}

export function personalTargetOf(role: Role): PersonalTarget | null {
  if (role === 'ADMIN' || role === 'MANAGER') return 'ADMINS';
  if (role === 'AGENT' || role === 'WAREHOUSE' || role === 'COURIER') return role;
  return null;
}

export async function groupChats(
  db: DbExecutor,
  purposes: readonly ChatPurpose[],
): Promise<number[]> {
  if (purposes.length === 0) return [];
  const rows = await db
    .select({ chatId: s.telegramChats.chatId })
    .from(s.telegramChats)
    .where(
      and(inArray(s.telegramChats.purpose, [...purposes]), eq(s.telegramChats.isActive, true)),
    );
  return rows.map((r) => r.chatId);
}

interface Recipient {
  id: number;
  role: Role;
  locale: Locale;
  telegramChatId: number | null;
}

async function staffByRoles(db: DbExecutor, roles: readonly Role[]): Promise<Recipient[]> {
  return db
    .select({
      id: s.users.id,
      role: s.users.role,
      locale: s.users.locale,
      telegramChatId: s.users.telegramChatId,
    })
    .from(s.users)
    .where(
      and(inArray(s.users.role, [...roles]), eq(s.users.isActive, true), isNull(s.users.deletedAt)),
    );
}

async function userById(db: DbExecutor, id: number | null): Promise<Recipient[]> {
  if (id === null) return [];
  const rows = await db
    .select({
      id: s.users.id,
      role: s.users.role,
      locale: s.users.locale,
      telegramChatId: s.users.telegramChatId,
      isActive: s.users.isActive,
    })
    .from(s.users)
    .where(and(eq(s.users.id, id), isNull(s.users.deletedAt)))
    .limit(1);
  return rows.filter((r) => r.isActive);
}

const openButton = (l: Locale, path: string) => ({
  text: BOT.openApp(l),
  url: `${appUrl}${path}`,
});

const T = (l: Locale, uz: string, ru: string) => (l === 'ru' ? ru : uz);

/** Admin uchun "Tasdiqlash / Rad etish" (order-machine bo'yicha mumkin bo'lsa). */
function adminKeyboard(
  o: OrderBrief,
  status: OrderStatus,
  gate: boolean,
  nonce: string | null,
  l: Locale,
): InlineKeyboard {
  const row: InlineButton[] = [];
  if (nonce && canTransition(status, 'CONFIRMED', 'ADMIN', { requireAdminConfirmation: gate }))
    row.push({
      text: T(l, '✓ Tasdiqlash', '✓ Подтвердить'),
      callback_data: encodeOrderCallback({
        orderId: o.publicId,
        action: ORDER_ACTIONS.confirm,
        nonce,
      }),
    });
  if (nonce && canTransition(status, 'REJECTED', 'ADMIN'))
    row.push({
      text: T(l, '✕ Rad etish', '✕ Отклонить'),
      callback_data: encodeOrderCallback({
        orderId: o.publicId,
        action: ORDER_ACTIONS.reject,
        nonce,
      }),
    });
  const rows = row.length > 0 ? [row] : [];
  rows.push([openButton(l, orderPath('ADMIN', o.publicId))]);
  return { inline_keyboard: rows };
}

function courierKeyboard(o: OrderBrief, nonce: string, l: Locale): InlineKeyboard {
  return {
    inline_keyboard: [
      [
        {
          text: T(l, '✓ Qabul qilish', '✓ Принять'),
          callback_data: encodeOrderCallback({
            orderId: o.publicId,
            action: ORDER_ACTIONS.accept,
            nonce,
          }),
        },
        { text: T(l, 'Xaritada ochish', 'Открыть карту'), url: yandexRoute(o) },
      ],
      [openButton(l, orderPath('COURIER', o.publicId))],
    ],
  };
}

export interface NotifyOrderOptions {
  actorId?: number | null;
  extra?: EventExtra;
  /** `require_admin_confirmation` — tasdiqlash tugmasi uchun. */
  gate?: boolean;
  /** Bitta foydalanuvchiga (eslatmalar). */
  onlyUserIds?: readonly number[];
}

/**
 * Bitta buyurtma hodisasini navbatga qo'yadi. Hech narsa yubormaydi — faqat yozadi.
 * Qaytaradi: nechta ilova bildirishnomasi yaratildi.
 */
export async function notifyOrder(
  db: DbExecutor,
  event: NotificationEvent,
  orderId: number,
  opts: NotifyOrderOptions = {},
): Promise<number> {
  const brief = await orderBrief(db, orderId);
  if (!brief) return 0;
  const [orderRow] = await db
    .select({ status: s.orders.status, agentId: s.orders.agentId, courierId: s.orders.courierId })
    .from(s.orders)
    .where(eq(s.orders.id, orderId))
    .limit(1);
  if (!orderRow) return 0;
  const rule = EVENT_RULES[event];
  const extra = opts.extra ?? {};
  const gate = opts.gate ?? false;

  const recipients = new Map<number, Recipient>();
  for (const g of rule.to) {
    const list =
      g === 'AGENT'
        ? await userById(db, orderRow.agentId)
        : g === 'COURIER'
          ? await userById(db, orderRow.courierId)
          : g === 'ADMINS'
            ? await staffByRoles(db, ['ADMIN', 'MANAGER'])
            : await staffByRoles(db, ['WAREHOUSE']);
    for (const r of list) recipients.set(r.id, r);
  }
  if (opts.actorId) recipients.delete(opts.actorId);
  if (opts.onlyUserIds) {
    for (const id of [...recipients.keys()])
      if (!opts.onlyUserIds.includes(id)) recipients.delete(id);
  }

  const tgOn = await botConnected(db);
  // Bir martalik nonce'lar (tugmalar): yangi buyurtma — admin, biriktirildi — kuryer.
  let adminNonce: string | null = null;
  if (tgOn && event === 'ORDER_NEW') {
    adminNonce = newNonce();
    await db.insert(s.telegramActions).values({ nonce: adminNonce, orderId, kind: 'ORDER_NEW' });
  }
  let courierNonce: string | null = null;
  if (tgOn && event === 'COURIER_ASSIGNED' && orderRow.courierId !== null) {
    courierNonce = newNonce();
    await db
      .insert(s.telegramActions)
      .values({ nonce: courierNonce, orderId, kind: 'COURIER_ASSIGNED' });
  }

  const personal = tgOn ? await personalTargetsFor(db, event) : new Set<PersonalTarget>();
  let created = 0;
  for (const r of recipients.values()) {
    const text = orderText(event, brief, extra, r.locale);
    const isAdmin = r.role === 'ADMIN' || r.role === 'MANAGER';
    const target = personalTargetOf(r.role);
    const wantsTg = tgOn && r.telegramChatId !== null && target !== null && personal.has(target);
    const [res] = await db.insert(s.notifications).values({
      userId: r.id,
      type: event,
      title: text.title.slice(0, 160),
      body: text.body?.slice(0, 500) ?? null,
      orderId,
      tgState: wantsTg ? 'SENT' : 'SKIPPED',
    });
    created += 1;
    if (wantsTg && r.telegramChatId !== null) {
      const markup =
        event === 'ORDER_NEW' && isAdmin
          ? adminKeyboard(brief, orderRow.status, gate, adminNonce, r.locale)
          : event === 'COURIER_ASSIGNED' && r.role === 'COURIER' && courierNonce
            ? courierKeyboard(brief, courierNonce, r.locale)
            : { inline_keyboard: [[openButton(r.locale, orderPath(r.role, brief.publicId))]] };
      await db.insert(s.telegramOutbox).values({
        chatId: r.telegramChatId,
        text: orderTelegram(event, brief, extra, r.locale),
        replyMarkup: markup,
        notificationId: res.insertId,
      });
    }
  }

  // Guruhlar (Adminlar, Ombor, Kuryerlar, Moliya) — o'zbek tilida.
  if (tgOn && !opts.onlyUserIds) {
    for (const purpose of await routesFor(db, event)) {
      const chats = await groupChats(db, [purpose]);
      if (chats.length === 0) continue;
      const markup =
        event === 'ORDER_NEW' && purpose === 'ADMINS'
          ? adminKeyboard(brief, orderRow.status, gate, adminNonce, 'uz')
          : {
              inline_keyboard: [
                [
                  openButton(
                    'uz',
                    orderPath(
                      purpose === 'WAREHOUSE'
                        ? 'WAREHOUSE'
                        : purpose === 'COURIERS'
                          ? 'COURIER'
                          : 'ADMIN',
                      brief.publicId,
                    ),
                  ),
                ],
              ],
            };
      const text = orderTelegram(event, brief, extra, 'uz');
      await db
        .insert(s.telegramOutbox)
        .values(chats.map((chatId) => ({ chatId, text, replyMarkup: markup })));
    }
  }
  notifyQueued();
  return created;
}

/** Holat o'tishidan hodisalar (docs/01 §8). `steps` — avtomatik oraliq qadamlar bilan. */
export function eventsForTransition(
  from: OrderStatus,
  to: OrderStatus,
  steps: readonly { to: OrderStatus }[],
  gate: boolean,
): NotificationEvent[] {
  const out: NotificationEvent[] = [];
  const passes = (st: OrderStatus) => steps.some((x) => x.to === st);
  if (passes('CONFIRMED') && from === 'NEW') {
    out.push('ORDER_CONFIRMED');
    // Tasdiq majburiy bo'lsa — ombor topshirig'i shu paytda (aks holda yaratilganda).
    if (gate && to === 'CONFIRMED') out.push('WAREHOUSE_TASK');
  }
  if (to === 'REJECTED') out.push('ORDER_REJECTED');
  if (to === 'PICK_ISSUE') out.push('PICK_ISSUE');
  // ASSIGNED → READY (B31): kuryer rad etdi yoki qaytarib olindi — yana kuryer kerak.
  if (to === 'READY' && (from === 'PICKING' || from === 'ASSIGNED')) out.push('ORDER_READY');
  if (to === 'ASSIGNED') out.push('COURIER_ASSIGNED');
  if (to === 'ON_THE_WAY') out.push('ON_THE_WAY');
  if (to === 'DELIVERED') out.push('DELIVERED');
  if (to === 'FAILED') out.push('FAILED');
  return out;
}

/** Bir martalik belgi: true — birinchi marta (yuborish kerak). */
export async function markOnce(db: DbExecutor, key: string): Promise<boolean> {
  try {
    await db.insert(s.notificationMarks).values({ key: key.slice(0, 80) });
    return true;
  } catch (e) {
    if (isDuplicate(e)) return false;
    throw e;
  }
}

function isDuplicate(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } };
  return err.code === 'ER_DUP_ENTRY' || err.cause?.code === 'ER_DUP_ENTRY';
}

/** Rol(lar)ga oddiy bildirishnoma (buyurtmasiz): qoldiq, hisobot. */
export async function notifyRoles(
  db: DbExecutor,
  roles: readonly Role[],
  type: string,
  render: (l: Locale) => { title: string; body: string | null },
  telegram: boolean,
): Promise<void> {
  const list = await staffByRoles(db, roles);
  if (list.length === 0) return;
  await db.insert(s.notifications).values(
    list.map((r) => {
      const t = render(r.locale);
      return {
        userId: r.id,
        type,
        title: t.title.slice(0, 160),
        body: t.body?.slice(0, 500) ?? null,
        tgState: telegram ? ('PENDING' as const) : ('SKIPPED' as const),
      };
    }),
  );
  notifyQueued();
}

/** Aniq foydalanuvchilarga oddiy bildirishnoma (B17: to'lov qabul qilindi, qarz eslatmasi). */
export async function notifyUsers(
  db: DbExecutor,
  userIds: readonly number[],
  type: string,
  msg: { title: string; body: string | null; orderId?: number | null },
  telegram: boolean,
): Promise<number> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return 0;
  await db.insert(s.notifications).values(
    ids.map((userId) => ({
      userId,
      type,
      title: msg.title.slice(0, 160),
      body: msg.body?.slice(0, 500) ?? null,
      orderId: msg.orderId ?? null,
      tgState: telegram ? ('PENDING' as const) : ('SKIPPED' as const),
    })),
  );
  notifyQueued();
  return ids.length;
}
