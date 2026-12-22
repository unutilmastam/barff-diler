import {
  ACCEPT_LATE_MIN,
  formatQty,
  formatUnits,
  DAILY_ADMIN_HOUR,
  DAILY_WAREHOUSE_HOUR,
  STALE_NEW_MIN,
  WAREHOUSE_TAB_STATUSES,
  formatMoney,
  tashkentDate,
} from '@barff/shared';
import { and, count, eq, gt, gte, inArray, isNull, lt, lte, ne, sql, sum } from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { esc } from '../../lib/telegram-api';
import { activityDigest } from '../board/activity';
import { groupChats, markOnce, notifyOrder, notifyQueued, notifyRoles, routesFor } from './hub';

/**
 * Kunlik hisobotlar va eslatmalar (cron, docs/12 §3, ROADMAP B16):
 * 30 daq tasdiqlanmagan NEW, 15 daq qabul qilinmagan ASSIGNED, qoldiq ogohlantirishi,
 * 20:00 — admin hisoboti, 08:00 — ombor yig'ish ro'yxati.
 */

const TZ_MS = 5 * 3600_000;

/** Toshkent kuni boshlanishi (UTC) va ISO sana. */
export function tashkentDay(now: Date): { start: Date; end: Date; iso: string; hour: number } {
  const c = tashkentDate(now);
  const start = new Date(Date.UTC(c.y, c.m - 1, c.d) - TZ_MS);
  const iso = `${String(c.y)}-${String(c.m).padStart(2, '0')}-${String(c.d).padStart(2, '0')}`;
  const hour = new Date(now.getTime() + TZ_MS).getUTCHours();
  return { start, end: new Date(start.getTime() + 24 * 3600_000), iso, hour };
}

/** `/bugun` va 20:00 hisoboti. */
export async function dailyAdminText(db: Db, now: Date): Promise<string> {
  const d = tashkentDay(now);
  const [created] = await db
    .select({ n: count(), total: sum(s.orders.total) })
    .from(s.orders)
    .where(
      and(
        gte(s.orders.createdAt, d.start),
        lt(s.orders.createdAt, d.end),
        isNull(s.orders.deletedAt),
      ),
    );
  const [delivered] = await db
    .select({ n: count(), total: sum(s.orders.total), cash: sum(s.orders.cashCollected) })
    .from(s.orders)
    .where(and(gte(s.orders.deliveredAt, d.start), lt(s.orders.deliveredAt, d.end)));
  const [onWay] = await db
    .select({ n: count() })
    .from(s.orders)
    .where(inArray(s.orders.status, ['ASSIGNED', 'ACCEPTED', 'ON_THE_WAY']));
  const [failed] = await db
    .select({ n: count() })
    .from(s.orderEvents)
    .where(
      and(
        eq(s.orderEvents.toStatus, 'FAILED'),
        ne(s.orderEvents.fromStatus, 'FAILED'),
        gte(s.orderEvents.createdAt, d.start),
        lt(s.orderEvents.createdAt, d.end),
      ),
    );
  const [waiting] = await db
    .select({ n: count() })
    .from(s.orders)
    .where(and(eq(s.orders.status, 'NEW'), isNull(s.orders.deletedAt)));
  const n = (v: string | number | null | undefined) => Number(v ?? 0);
  // Faoliyat (docs/15 §A1): eng faol dilerlar va yangi magazinlar.
  const act = await activityDigest(db, d.iso);
  const top = act.users
    .filter((u) => u.group === 'AGENT' && (u.metrics.amount ?? 0) > 0)
    .sort((a, b) => (b.metrics.amount ?? 0) - (a.metrics.amount ?? 0))
    .slice(0, 3)
    .map(
      (u, i) =>
        `${String(i + 1)}. ${esc(u.name)} — ${String(u.metrics.orders ?? 0)} ta · ${formatMoney(u.metrics.amount ?? 0)}`,
    );
  return [
    `<b>Bugungi hisobot · ${d.iso.split('-').reverse().join('.')}</b>`,
    `Yangi buyurtmalar: ${String(created?.n ?? 0)} ta · ${formatMoney(n(created?.total))}`,
    `Yetkazildi: ${String(delivered?.n ?? 0)} ta · ${formatMoney(n(delivered?.total))}`,
    `Naqd olindi: ${formatMoney(n(delivered?.cash))}`,
    `Yo'lda: ${String(onWay?.n ?? 0)} ta`,
    `Yetkazilmadi: ${String(failed?.n ?? 0)} ta`,
    `Tasdiq kutmoqda: ${String(waiting?.n ?? 0)} ta`,
    `Yangi magazinlar: ${String(act.totals.newShops)} ta`,
    ...(top.length > 0 ? ['', '<b>Eng faol dilerlar</b>', ...top] : []),
  ].join('\n');
}

/** `/navbat` — yig'ish navbati. */
export async function warehouseQueueText(db: Db): Promise<string> {
  const rows = await db
    .select({
      number: s.orders.number,
      status: s.orders.status,
      shop: s.shops.name,
      date: s.orders.deliveryDate,
      slot: s.orders.deliverySlot,
    })
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .where(
      and(inArray(s.orders.status, [...WAREHOUSE_TAB_STATUSES.pick]), isNull(s.orders.deletedAt)),
    )
    .orderBy(s.orders.deliveryDate, s.orders.deliverySlot)
    .limit(25);
  if (rows.length === 0) return "Yig'ish navbati bo'sh.";
  return [
    `<b>Yig'ish navbati: ${String(rows.length)} ta</b>`,
    ...rows.map(
      (r) =>
        `${esc(r.number)} · ${esc(r.shop)} · ${r.date.slice(8)}.${r.date.slice(5, 7)} ${esc(r.slot)}`,
    ),
  ].join('\n');
}

/** 08:00 — bugun yetkaziladigan buyurtmalar bo'yicha mahsulotlar (blok + dona). */
export async function dailyWarehouseText(db: Db, now: Date): Promise<string> {
  const d = tashkentDay(now);
  const rows = await db
    .select({
      snap: s.orderItems.productSnapshot,
      packs: s.orderItems.qtyPacks,
      loose: s.orderItems.qtyLoose,
    })
    .from(s.orderItems)
    .innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
    .where(
      and(
        eq(s.orders.deliveryDate, d.iso),
        inArray(s.orders.status, ['NEW', 'CONFIRMED', 'PICKING', 'PICK_ISSUE']),
        isNull(s.orders.deletedAt),
      ),
    );
  if (rows.length === 0) return "Bugun yig'iladigan buyurtma yo'q.";
  const byName = new Map<string, { packs: number; loose: number }>();
  for (const r of rows) {
    const cur = byName.get(r.snap.nameUz) ?? { packs: 0, loose: 0 };
    byName.set(r.snap.nameUz, { packs: cur.packs + r.packs, loose: cur.loose + r.loose });
  }
  const all = [...byName.values()];
  const total = formatQty(
    all.reduce((a, b) => a + b.packs, 0),
    all.reduce((a, b) => a + b.loose, 0),
  );
  return [
    `<b>Kunlik yig'ish ro'yxati · ${d.iso.split('-').reverse().join('.')}</b>`,
    ...[...byName.entries()]
      .sort((a, b) => b[1].packs - a[1].packs)
      .map(([name, q]) => `• ${esc(name)} — ${formatQty(q.packs, q.loose)}`),
    `Jami: ${total}`,
  ].join('\n');
}

async function toGroups(
  db: Db,
  event: 'DAILY_ADMIN' | 'DAILY_WAREHOUSE' | 'LOW_STOCK',
  text: string,
) {
  const chats = await groupChats(db, await routesFor(db, event));
  if (chats.length === 0) return 0;
  await db.insert(s.telegramOutbox).values(chats.map((chatId) => ({ chatId, text })));
  notifyQueued();
  return chats.length;
}

export interface ReminderResult {
  stale: number;
  acceptLate: number;
  lowStock: number;
  daily: string[];
}

/** Cron (har daqiqa) — har bir eslatma bir marta (`notification_marks`). */
export async function runNotifyReminders(db: Db, now = new Date()): Promise<ReminderResult> {
  const out: ReminderResult = { stale: 0, acceptLate: 0, lowStock: 0, daily: [] };
  const dayAgo = new Date(now.getTime() - 24 * 3600_000);

  const stale = await db
    .select({ id: s.orders.id })
    .from(s.orders)
    .where(
      and(
        eq(s.orders.status, 'NEW'),
        lte(s.orders.createdAt, new Date(now.getTime() - STALE_NEW_MIN * 60_000)),
        gt(s.orders.createdAt, dayAgo),
        isNull(s.orders.deletedAt),
      ),
    )
    .limit(50);
  for (const o of stale) {
    if (!(await markOnce(db, `STALE:${String(o.id)}`))) continue;
    await notifyOrder(db, 'ORDER_STALE', o.id, { extra: { minutes: STALE_NEW_MIN } });
    out.stale += 1;
  }

  const late = await db
    .select({ id: s.orders.id, at: s.orders.assignedAt })
    .from(s.orders)
    .where(
      and(
        eq(s.orders.status, 'ASSIGNED'),
        lte(s.orders.assignedAt, new Date(now.getTime() - ACCEPT_LATE_MIN * 60_000)),
        gt(s.orders.assignedAt, dayAgo),
      ),
    )
    .limit(50);
  for (const o of late) {
    if (!(await markOnce(db, `ACCEPT:${String(o.id)}:${String(o.at?.getTime() ?? 0)}`))) continue;
    await notifyOrder(db, 'ACCEPT_LATE', o.id, { extra: { minutes: ACCEPT_LATE_MIN } });
    out.acceptLate += 1;
  }

  const d = tashkentDay(now);
  const low = await db
    .select({
      productId: s.stock.productId,
      name: s.products.nameUz,
      available: sql<number>`${s.stock.onHand} - ${s.stock.reserved}`.mapWith(Number),
      min: s.stock.minLevel,
      packSize: s.products.packSize,
    })
    .from(s.stock)
    .innerJoin(s.products, eq(s.products.id, s.stock.productId))
    .where(
      and(
        gt(s.stock.minLevel, 0),
        sql`${s.stock.onHand} - ${s.stock.reserved} <= ${s.stock.minLevel}`,
      ),
    );
  for (const p of low) {
    if (!(await markOnce(db, `LOW:${String(p.productId)}:${d.iso}`))) continue;
    const title = `Qoldiq kam: ${p.name}`;
    const body = `Mavjud ${formatUnits(p.available, p.packSize)} (chegara ${formatUnits(p.min, p.packSize)}).`;
    await notifyRoles(
      db,
      ['ADMIN', 'MANAGER', 'WAREHOUSE'],
      'LOW_STOCK',
      () => ({ title, body }),
      false,
    );
    await toGroups(db, 'LOW_STOCK', `<b>${esc(title)}</b>\n${esc(body)}`);
    out.lowStock += 1;
  }

  if (d.hour >= DAILY_ADMIN_HOUR && (await markOnce(db, `DAILY_ADMIN:${d.iso}`))) {
    await toGroups(db, 'DAILY_ADMIN', await dailyAdminText(db, now));
    out.daily.push('DAILY_ADMIN');
  }
  if (
    d.hour >= DAILY_WAREHOUSE_HOUR &&
    d.hour < DAILY_ADMIN_HOUR &&
    (await markOnce(db, `DAILY_WAREHOUSE:${d.iso}`))
  ) {
    await toGroups(db, 'DAILY_WAREHOUSE', await dailyWarehouseText(db, now));
    out.daily.push('DAILY_WAREHOUSE');
  }
  return out;
}
