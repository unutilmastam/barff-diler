import {
  type DebtDetail,
  type DebtHistoryItem,
  type DebtList,
  type DebtorRow,
  type OpenDebt,
  type Role,
  type debtExtendInputSchema,
  type debtListQuerySchema,
  type debtPayInputSchema,
  DEBT_SOON_DAYS,
  RECEIVE_LEDGER_TYPE,
  allocateFifo,
  debtDueOn,
  debtOf,
  formatMoney,
  isDebtCashier,
  isoDaysBetween,
  tashkentIsoDay,
} from '@barff/shared';
import { and, asc, desc, eq, gt, inArray, isNull, like, lt, or, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { z } from 'zod';
import type { Db, DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { shopScope } from '../../lib/scope';
import type { AuthContext } from '../../plugins/auth';
import { logActivity } from '../activity/log';
import { agentCanSeeAllShops } from '../catalog/service';
import { applyToOrder, financeSettings, moveCash } from '../finance/common';
import { shopAgents } from '../finance/payments';
import { notifyRoles, notifyUsers } from '../notify/hub';

/** B57: "Qarzlar" — qarzdorlar ro'yxati, to'liq ma'lumot, to'lov va muddatni uzaytirish. */

const agent = alias(s.users, 'debt_agent');
const author = alias(s.users, 'debt_author');
const courier = alias(s.users, 'debt_courier');

function escapeLike(v: string): string {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Agent — faqat o'z magazinlari; qolganlar — hammasi. */
async function scopeOf(db: DbExecutor, auth: AuthContext): Promise<SQL | undefined> {
  return and(
    isNull(s.shops.deletedAt),
    auth.role === 'AGENT' ? shopScope(auth, await agentCanSeeAllShops(db)) : undefined,
  );
}

async function findShop(db: DbExecutor, auth: AuthContext, publicId: string, lock = false) {
  const q = db
    .select()
    .from(s.shops)
    .where(and(eq(s.shops.publicId, publicId), await scopeOf(db, auth)));
  const [shop] = lock ? await q.for('update') : await q;
  if (!shop) throw AppError.notFound('Magazin topilmadi');
  return shop;
}

interface OpenRow {
  id: number;
  publicId: string;
  shopId: number;
  number: string;
  createdAt: Date;
  deliveredAt: Date | null;
  debtDueOn: string | null;
  total: number;
  paid: number;
  authorName: string | null;
  authorRole: Role | null;
  courierName: string | null;
  courierRole: Role | null;
}

/** Ochiq qarzlar (yetkazilgan, to'liq to'lanmagan) — eskidan yangiga. */
async function openRows(db: DbExecutor, shopIds: readonly number[]): Promise<OpenRow[]> {
  if (shopIds.length === 0) return [];
  return db
    .select({
      id: s.orders.id,
      publicId: s.orders.publicId,
      shopId: s.orders.shopId,
      number: s.orders.number,
      createdAt: s.orders.createdAt,
      deliveredAt: s.orders.deliveredAt,
      debtDueOn: s.orders.debtDueOn,
      total: s.orders.total,
      paid: s.orders.paidAmount,
      authorName: author.fullName,
      authorRole: author.role,
      courierName: courier.fullName,
      courierRole: courier.role,
    })
    .from(s.orders)
    .leftJoin(author, eq(author.id, s.orders.createdBy))
    .leftJoin(courier, eq(courier.id, s.orders.courierId))
    .where(
      and(
        inArray(s.orders.shopId, [...shopIds]),
        eq(s.orders.status, 'DELIVERED'),
        isNull(s.orders.deletedAt),
        gt(s.orders.total, s.orders.paidAmount),
      ),
    )
    .orderBy(asc(s.orders.deliveredAt), asc(s.orders.id));
}

function toOpen(r: OpenRow, termDays: number, today: string): OpenDebt {
  const dueOn = debtDueOn(r.deliveredAt, r.createdAt, r.debtDueOn, termDays);
  const daysLeft = isoDaysBetween(today, dueOn);
  return {
    orderId: r.publicId,
    number: r.number,
    createdAt: r.createdAt.toISOString(),
    deliveredAt: r.deliveredAt?.toISOString() ?? null,
    createdBy: r.authorName && r.authorRole ? { name: r.authorName, role: r.authorRole } : null,
    courier: r.courierName && r.courierRole ? { name: r.courierName, role: r.courierRole } : null,
    total: r.total,
    paid: r.paid,
    due: r.total - r.paid,
    dueOn,
    daysLeft,
    overdue: daysLeft < 0,
    extended: r.debtDueOn !== null,
  };
}

/** Eng yaqin muddat bo'yicha: muddati o'tganlar, keyin yaqinlari. */
function earliest(open: readonly OpenDebt[]): OpenDebt | undefined {
  let best: OpenDebt | undefined;
  for (const o of open) if (!best || o.dueOn < best.dueOn) best = o;
  return best;
}

export async function listDebts(
  db: Db,
  auth: AuthContext,
  q: z.output<typeof debtListQuerySchema>,
  now = new Date(),
): Promise<DebtList> {
  const conds: (SQL | undefined)[] = [lt(s.shops.balance, 0), await scopeOf(db, auth)];
  if (q.q) {
    const p = `%${escapeLike(q.q)}%`;
    const digits = q.q.replace(/\D/g, '');
    conds.push(
      or(
        like(s.shops.name, p),
        like(s.shops.ownerFullName, p),
        digits.length >= 3 ? like(s.shops.ownerPhone, `%${digits}%`) : undefined,
      ),
    );
  }
  const shops = await db
    .select({
      id: s.shops.id,
      publicId: s.shops.publicId,
      name: s.shops.name,
      owner: s.shops.ownerFullName,
      phone: s.shops.ownerPhone,
      balance: s.shops.balance,
      agentName: agent.fullName,
    })
    .from(s.shops)
    .leftJoin(agent, eq(agent.id, s.shops.assignedAgentId))
    .where(and(...conds))
    .limit(1000);
  const cfg = await financeSettings(db);
  const today = tashkentIsoDay(now);
  const open = await openRows(
    db,
    shops.map((x) => x.id),
  );
  const byShop = new Map<number, OpenDebt[]>();
  for (const r of open) {
    const list = byShop.get(r.shopId) ?? [];
    list.push(toOpen(r, cfg.creditTermDays, today));
    byShop.set(r.shopId, list);
  }
  let items: DebtorRow[] = shops.map((x) => {
    const list = byShop.get(x.id) ?? [];
    const first = earliest(list);
    return {
      shopId: x.publicId,
      shopName: x.name,
      ownerName: x.owner,
      phone: x.phone,
      agentName: x.agentName,
      debt: debtOf(x.balance),
      dueOn: first?.dueOn ?? null,
      daysLeft: first?.daysLeft ?? null,
      overdue: list.some((o) => o.overdue),
      openCount: list.length,
    };
  });
  const totalDebt = items.reduce((n, i) => n + i.debt, 0);
  const overdueDebt = items.filter((i) => i.overdue).reduce((n, i) => n + i.debt, 0);
  if (q.filter === 'overdue') items = items.filter((i) => i.overdue);
  if (q.filter === 'soon') {
    items = items.filter((i) => !i.overdue && i.daysLeft !== null && i.daysLeft <= DEBT_SOON_DAYS);
  }
  items.sort(
    (a, b) =>
      Number(b.overdue) - Number(a.overdue) ||
      (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999') ||
      b.debt - a.debt,
  );
  return { items, totalDebt, overdueDebt, count: items.length };
}

const KIND_OF: Record<string, DebtHistoryItem['kind']> = {
  ORDER_DEBIT: 'DEBT',
  PAYMENT_CASH: 'PAYMENT',
  PAYMENT_TRANSFER: 'PAYMENT',
  PAYMENT_ONLINE: 'PAYMENT',
  REVERSAL: 'REVERSAL',
  ADJUSTMENT: 'ADJUSTMENT',
  REFUND: 'ADJUSTMENT',
};

const METHOD_OF: Record<string, string> = {
  PAYMENT_CASH: 'CASH',
  PAYMENT_TRANSFER: 'TRANSFER',
  PAYMENT_ONLINE: 'ONLINE',
};

async function history(db: DbExecutor, shopId: number): Promise<DebtHistoryItem[]> {
  const ledgerOrder = alias(s.orders, 'debt_ledger_order');
  const [entries, events] = await Promise.all([
    db
      .select({
        id: s.ledgerEntries.id,
        type: s.ledgerEntries.type,
        amount: s.ledgerEntries.amount,
        note: s.ledgerEntries.note,
        at: s.ledgerEntries.createdAt,
        accountName: s.cashAccounts.name,
        orderNumber: ledgerOrder.number,
        byName: author.fullName,
        byRole: author.role,
      })
      .from(s.ledgerEntries)
      .leftJoin(author, eq(author.id, s.ledgerEntries.createdBy))
      .leftJoin(s.cashAccounts, eq(s.cashAccounts.id, s.ledgerEntries.cashAccountId))
      .leftJoin(ledgerOrder, eq(ledgerOrder.id, s.ledgerEntries.orderId))
      .where(eq(s.ledgerEntries.shopId, shopId))
      .orderBy(desc(s.ledgerEntries.createdAt), desc(s.ledgerEntries.id))
      .limit(100),
    db
      .select({
        id: s.debtEvents.id,
        dueFrom: s.debtEvents.dueFrom,
        dueTo: s.debtEvents.dueTo,
        note: s.debtEvents.note,
        at: s.debtEvents.createdAt,
        orderNumber: s.orders.number,
        byName: author.fullName,
        byRole: author.role,
      })
      .from(s.debtEvents)
      .leftJoin(author, eq(author.id, s.debtEvents.createdBy))
      .leftJoin(s.orders, eq(s.orders.id, s.debtEvents.orderId))
      .where(eq(s.debtEvents.shopId, shopId))
      .orderBy(desc(s.debtEvents.createdAt), desc(s.debtEvents.id))
      .limit(100),
  ]);
  // To'lov qaysi buyurtma(lar) qarziga ketgan.
  const payIds = entries.filter((e) => KIND_OF[e.type] === 'PAYMENT').map((e) => e.id);
  const allocs = payIds.length
    ? await db
        .select({ entryId: s.paymentAllocations.ledgerEntryId, number: s.orders.number })
        .from(s.paymentAllocations)
        .innerJoin(s.orders, eq(s.orders.id, s.paymentAllocations.orderId))
        .where(inArray(s.paymentAllocations.ledgerEntryId, payIds))
    : [];
  const numbersOf = new Map<number, string[]>();
  for (const a of allocs) {
    const list = numbersOf.get(a.entryId) ?? [];
    list.push(a.number);
    numbersOf.set(a.entryId, list);
  }
  const items: DebtHistoryItem[] = [
    ...entries.map<DebtHistoryItem>((e) => {
      const kind = KIND_OF[e.type] ?? 'ADJUSTMENT';
      const numbers = numbersOf.get(e.id);
      return {
        id: `l${String(e.id)}`,
        kind,
        amount: Math.abs(e.amount),
        orderNumber: numbers?.join(', ') ?? e.orderNumber,
        method:
          kind === 'PAYMENT'
            ? `${METHOD_OF[e.type] ?? 'CASH'}${e.accountName ? `:${e.accountName}` : ''}`
            : null,
        note: e.note,
        by: e.byName && e.byRole ? { name: e.byName, role: e.byRole } : null,
        at: e.at.toISOString(),
        dueFrom: null,
        dueTo: null,
      };
    }),
    ...events.map<DebtHistoryItem>((e) => ({
      id: `e${String(e.id)}`,
      kind: 'EXTEND',
      amount: null,
      orderNumber: e.orderNumber,
      method: null,
      note: e.note,
      by: e.byName && e.byRole ? { name: e.byName, role: e.byRole } : null,
      at: e.at.toISOString(),
      dueFrom: e.dueFrom,
      dueTo: e.dueTo,
    })),
  ];
  items.sort((a, b) => b.at.localeCompare(a.at));
  return items.slice(0, 100);
}

export async function debtDetail(
  db: DbExecutor,
  auth: AuthContext,
  shopPublicId: string,
  now = new Date(),
): Promise<DebtDetail> {
  const shop = await findShop(db, auth, shopPublicId);
  const cfg = await financeSettings(db);
  const today = tashkentIsoDay(now);
  const [open, hist, agentRow, accounts] = await Promise.all([
    openRows(db, [shop.id]),
    history(db, shop.id),
    shop.assignedAgentId
      ? db
          .select({ name: s.users.fullName })
          .from(s.users)
          .where(eq(s.users.id, shop.assignedAgentId))
      : Promise.resolve([]),
    isDebtCashier(auth.role)
      ? db
          .select({ id: s.cashAccounts.id, name: s.cashAccounts.name })
          .from(s.cashAccounts)
          .where(eq(s.cashAccounts.isActive, true))
          .orderBy(asc(s.cashAccounts.sortOrder), asc(s.cashAccounts.id))
      : Promise.resolve([]),
  ]);
  const list = open.map((r) => toOpen(r, cfg.creditTermDays, today));
  const first = earliest(list);
  return {
    shopId: shop.publicId,
    shopName: shop.name,
    ownerName: shop.ownerFullName,
    phone: shop.ownerPhone,
    address: shop.addressText,
    agentName: agentRow[0]?.name ?? null,
    debt: debtOf(shop.balance),
    advance: Math.max(shop.balance, 0),
    creditLimit: shop.creditLimit,
    dueOn: first?.dueOn ?? null,
    overdue: list.some((o) => o.overdue),
    open: list,
    history: hist,
    accounts,
  };
}

/**
 * Qarzga pul qabul qilish: olingan summa yopiladi, qolgani qarz bo'lib qoladi.
 * `orderId` — avval shu buyurtma, ortgani eng eskisidan. Admin/menejer/buxgalter — kassaga;
 * omborchi va agent — o'z qo'lida (keyin topshiradi), adminga xabar boradi.
 */
export async function payDebt(
  db: Db,
  auth: AuthContext,
  shopPublicId: string,
  input: z.output<typeof debtPayInputSchema>,
): Promise<DebtDetail> {
  const cashier = isDebtCashier(auth.role);
  if (cashier && input.accountId === undefined) throw AppError.badRequest('Kassani tanlang');
  const accountId = cashier ? input.accountId : undefined;
  await db.transaction(async (tx) => {
    const shop = await findShop(tx, auth, shopPublicId, true);
    const debt = debtOf(shop.balance);
    if (debt === 0) throw AppError.conflict('Bu magazinning qarzi yo‘q');
    if (input.amount > debt) {
      throw AppError.badRequest(`Summa qarzdan ko‘p (qarz: ${formatMoney(debt)})`);
    }
    const open = await openRows(tx, [shop.id]);
    const rows = open.map((r) => ({ id: r.id, orderId: r.publicId, due: r.total - r.paid }));
    let target = rows;
    if (input.orderId) {
      const first = rows.find((r) => r.orderId === input.orderId);
      if (!first) throw AppError.badRequest('Buyurtma qarzi topilmadi');
      target = [first, ...rows.filter((r) => r !== first)];
    }
    const { allocations } = allocateFifo(target, input.amount);
    const [me] = await tx
      .select({ name: s.users.fullName })
      .from(s.users)
      .where(eq(s.users.id, auth.userId));
    const held = cashier ? null : `${me?.name ?? ''} qo‘lida`;
    const note = [input.note, held].filter(Boolean).join(' · ') || null;
    const firstOrder = input.orderId ? target[0]?.id : undefined;
    const [res] = await tx.insert(s.ledgerEntries).values({
      shopId: shop.id,
      orderId: firstOrder ?? null,
      type: RECEIVE_LEDGER_TYPE[input.method],
      amount: input.amount,
      note,
      cashAccountId: accountId ?? null,
      createdBy: auth.userId,
    });
    const entryId = res.insertId;
    if (accountId !== undefined) {
      await moveCash(tx, {
        accountId,
        type: 'IN_PAYMENT',
        amount: input.amount,
        userId: auth.userId,
        ledgerEntryId: entryId,
        note: shop.name,
      });
    }
    const idOf = new Map(rows.map((r) => [r.orderId, r.id]));
    for (const a of allocations) {
      const orderId = idOf.get(a.orderId);
      if (orderId === undefined) continue;
      await tx
        .insert(s.paymentAllocations)
        .values({ ledgerEntryId: entryId, orderId, amount: a.amount });
      await applyToOrder(tx, orderId, a.amount);
    }
    await tx
      .update(s.shops)
      .set({ balance: shop.balance + input.amount })
      .where(eq(s.shops.id, shop.id));
    const left = debt - input.amount;
    const summary = `${shop.name} — qarzga ${formatMoney(input.amount)}, qoldi ${formatMoney(left)}`;
    await logActivity(tx, auth, {
      action: 'PAYMENT_RECEIVED',
      entity: 'shop',
      entityId: shop.publicId,
      summary,
      amount: input.amount,
    });
    const agents = (await shopAgents(tx, shop)).filter((id) => id !== auth.userId);
    const body = left > 0 ? `Qolgan qarz: ${formatMoney(left)}` : 'Qarz to‘liq yopildi';
    await notifyUsers(
      tx,
      agents,
      'PAYMENT_RECEIVED',
      { title: `${shop.name}: ${formatMoney(input.amount)} qabul qilindi`, body },
      true,
    );
    if (!cashier) {
      // Pul xodim qo'lida — admin/menejer bilsin (kassaga topshirilishi kerak).
      await notifyRoles(
        tx,
        ['ADMIN', 'MANAGER'],
        'DEBT_COLLECTED',
        (l) => ({
          title:
            l === 'ru'
              ? `${me?.name ?? ''} принял ${formatMoney(input.amount)} (${shop.name})`
              : l === 'uz-Cyrl'
                ? `${me?.name ?? ''} ${formatMoney(input.amount)} олди (${shop.name})`
                : `${me?.name ?? ''} ${formatMoney(input.amount)} oldi (${shop.name})`,
          body,
        }),
        false,
      );
    }
  });
  return debtDetail(db, auth, shopPublicId);
}

/** Muddatni uzaytirish (bitta buyurtma yoki hammasi); har biri tarixga yoziladi. */
export async function extendDebt(
  db: Db,
  auth: AuthContext,
  shopPublicId: string,
  input: z.output<typeof debtExtendInputSchema>,
  now = new Date(),
): Promise<DebtDetail> {
  const today = tashkentIsoDay(now);
  if (input.dueOn < today) throw AppError.badRequest('Muddat bugundan oldin bo‘lishi mumkin emas');
  await db.transaction(async (tx) => {
    const shop = await findShop(tx, auth, shopPublicId, true);
    const cfg = await financeSettings(tx);
    const open = await openRows(tx, [shop.id]);
    const target = input.orderId ? open.filter((o) => o.publicId === input.orderId) : open;
    if (target.length === 0) throw AppError.badRequest('Ochiq qarz topilmadi');
    for (const o of target) {
      const from = debtDueOn(o.deliveredAt, o.createdAt, o.debtDueOn, cfg.creditTermDays);
      await tx.update(s.orders).set({ debtDueOn: input.dueOn }).where(eq(s.orders.id, o.id));
      await tx.insert(s.debtEvents).values({
        shopId: shop.id,
        orderId: o.id,
        type: 'EXTEND',
        dueFrom: from,
        dueTo: input.dueOn,
        note: input.note && input.note.length > 0 ? input.note : null,
        createdBy: auth.userId,
      });
    }
    await logActivity(tx, auth, {
      action: 'DEBT_EXTENDED',
      entity: 'shop',
      entityId: shop.publicId,
      summary: `${shop.name} — qarz muddati ${input.dueOn} gacha (${String(target.length)} ta)`,
    });
  });
  return debtDetail(db, auth, shopPublicId, now);
}
