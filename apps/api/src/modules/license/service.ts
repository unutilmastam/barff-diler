/**
 * Oylik obuna xizmati (docs/09). Holat hisoblanadi (packages/shared getSubscriptionState),
 * bazadagi qator imzo bilan tekshiriladi, natija xotirada 60 s saqlanadi (§3.2).
 */
import {
  KONKURS_VIEW_ROLES,
  DEFAULT_GRACE_DAYS,
  SUBSCRIPTION_REMINDER_DAYS,
  extendPaidUntil,
  extensionPeriodFrom,
  formatCalendarDate,
  formatMoney,
  getSubscriptionState,
  isSystemOperational,
  tashkentDate,
  tashkentEndOfDay,
  addDays,
  type CalendarDate,
  parseDesignPolicy,
  type DesignPolicy,
  type ExtendSubscriptionInput,
  type LicenseStatus,
  type Role,
  type SubscriptionEventType,
  type SubscriptionPayment,
  type SubscriptionStatus,
  type UpdateSubscriptionInput,
  type VendorSubscription,
} from '@barff/shared';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Database, DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { signLicense, verifyLicense } from '../../lib/license';
import { ulid } from '../../lib/ulid';
import type { VendorNotifier } from '../../lib/vendor-telegram';
import { setupControls } from '../setup/controls';

export const SUBSCRIPTION_ROW_ID = 1;
/** Birinchi o'rnatishda (obuna qatori hali yo'q) — sinov muddati, kun (SAVOLLAR #48). */
export const INITIAL_TRIAL_DAYS = 30;
export const LICENSE_CACHE_MS = 60_000;

type SubscriptionRow = typeof s.subscription.$inferSelect;

export interface LicenseSnapshot {
  row: SubscriptionRow | null;
  signatureValid: boolean;
  status: SubscriptionStatus;
}

export interface LicenseServiceOptions {
  now?: () => Date;
  cacheMs?: number;
  notifier?: VendorNotifier;
  log?: (msg: string, meta?: Record<string, unknown>) => void;
}

/** B109: SMY litsenziyasidan olingan (imzosi tekshirilgan) obuna maydonlari. */
export interface RemoteLicense {
  installId: string;
  plan: string;
  monthlyFee: number;
  paidUntil: Date;
  graceDays: number;
  manualLock: boolean;
  lockReason: string | null;
}

export interface InitialSubscription {
  clientName?: string;
  plan?: string;
  monthlyFee?: number;
  days?: number;
}

const FEE_ROLES: readonly Role[] = ['ADMIN', 'OWNER', 'VENDOR'];
const ADMIN_ROLES = ['ADMIN', 'OWNER'] as const;
/** B64: SMY Control admin ilovasidagi "Obuna" tugmasini yashirgan (`settings`). */
const NAV_HIDDEN_KEY = 'subscription_nav_hidden';
/** B113: SMY Control ilovalarda yoqgan dizaynlar (`DesignPolicy`). */
export const DESIGN_POLICY_KEY = 'design_policy';

function signed(
  secret: string,
  row: Omit<SubscriptionRow, 'signature' | 'createdAt' | 'updatedAt'>,
) {
  return signLicense(secret, {
    installId: row.installId,
    plan: row.plan,
    paidUntil: row.paidUntil,
    graceDays: row.graceDays,
    manualLock: row.manualLock,
  });
}

/** Kalit tartibidan qat'i nazar solishtirish (MySQL JSON kalitlarni o'zi tartiblaydi). */
function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
}

function isoDay(d: CalendarDate): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.y}-${pad(d.m)}-${pad(d.d)}`;
}

/** "2027-02-08" (Toshkent) → shu kun 12:00 Toshkent (UTC instant). */
function tashkentNoon(ymd: string): Date {
  return new Date(`${ymd}T12:00:00+05:00`);
}

/**
 * Obuna qatorini yaratadi (agar yo'q bo'lsa). Seed va birinchi ishga tushish uchun.
 * Qaytaradi: yaratildimi.
 */
export async function initSubscription(
  db: DbExecutor,
  secret: string,
  now: Date,
  init: InitialSubscription = {},
): Promise<boolean> {
  const [existing] = await db
    .select({ id: s.subscription.id })
    .from(s.subscription)
    .where(eq(s.subscription.id, SUBSCRIPTION_ROW_ID))
    .limit(1);
  if (existing) return false;
  const base = {
    id: SUBSCRIPTION_ROW_ID,
    installId: ulid(now.getTime()),
    clientName: init.clientName ?? 'BARFF',
    plan: init.plan ?? 'Standart',
    monthlyFee: init.monthlyFee ?? 0,
    paidUntil: tashkentEndOfDay(addDays(tashkentDate(now), init.days ?? INITIAL_TRIAL_DAYS)),
    graceDays: DEFAULT_GRACE_DAYS,
    manualLock: false,
    lockReason: null,
  };
  const res = await db
    .insert(s.subscription)
    .ignore()
    .values({ ...base, signature: signed(secret, base) });
  if (res[0].affectedRows === 0) return false;
  await db.insert(s.subscriptionEvents).values({
    type: 'EXTENDED',
    meta: {
      initial: true,
      days: init.days ?? INITIAL_TRIAL_DAYS,
      paidUntil: base.paidUntil.toISOString(),
    },
  });
  return true;
}

export class LicenseService {
  private cache: { at: number; value: LicenseSnapshot } | null = null;
  private readonly now: () => Date;
  private readonly cacheMs: number;
  private readonly log: NonNullable<LicenseServiceOptions['log']>;

  constructor(
    private readonly database: Database,
    private readonly secret: string,
    private readonly opts: LicenseServiceOptions = {},
  ) {
    this.now = opts.now ?? (() => new Date());
    this.cacheMs = opts.cacheMs ?? LICENSE_CACHE_MS;
    this.log = opts.log ?? (() => undefined);
  }

  private get db() {
    return this.database.db;
  }

  invalidate() {
    this.cache = null;
  }

  /** Joriy holat (60 s kesh). `force` — bazadan qayta o'qish. */
  async snapshot(force = false): Promise<LicenseSnapshot> {
    const t = Date.now();
    if (!force && this.cache && t - this.cache.at < this.cacheMs) return this.cache.value;
    const value = await this.load();
    this.cache = { at: t, value };
    return value;
  }

  private async load(): Promise<LicenseSnapshot> {
    const now = this.now();
    let row = await this.readRow(this.db);
    if (!row) {
      const [anyEvent] = await this.db
        .select({ id: s.subscriptionEvents.id })
        .from(s.subscriptionEvents)
        .limit(1);
      if (!anyEvent) {
        // Birinchi o'rnatish: sinov muddati bilan boshlanadi (VENDOR keyin to'lov qayd etadi).
        await initSubscription(this.db, this.secret, now);
        row = await this.readRow(this.db);
      }
    }
    if (!row) {
      // Obuna bo'lgan, lekin qator o'chirilgan — soxtalashtirish.
      await this.reportTamper({ missing: true });
      const epoch = new Date(0);
      return {
        row: null,
        signatureValid: false,
        status: getSubscriptionState(now, {
          paidUntil: epoch,
          graceDays: 0,
          manualLock: true,
          signatureValid: false,
        }),
      };
    }
    const signatureValid = verifyLicense(
      this.secret,
      {
        installId: row.installId,
        plan: row.plan,
        paidUntil: row.paidUntil,
        graceDays: row.graceDays,
        manualLock: row.manualLock,
      },
      row.signature,
    );
    if (!signatureValid) {
      await this.reportTamper({
        signature: row.signature,
        paidUntil: row.paidUntil.toISOString(),
        manualLock: row.manualLock,
      });
    }
    return { row, signatureValid, status: getSubscriptionState(now, { ...row, signatureValid }) };
  }

  private async readRow(db: DbExecutor, forUpdate = false) {
    const q = db
      .select()
      .from(s.subscription)
      .where(eq(s.subscription.id, SUBSCRIPTION_ROW_ID))
      .limit(1);
    const [row] = forUpdate ? await q.for('update') : await q;
    return row ?? null;
  }

  /** TAMPER_DETECTED — bir xil buzilish uchun bir marta (audit + VENDOR'ga Telegram). */
  private async reportTamper(meta: Record<string, unknown>) {
    const [last] = await this.db
      .select({ meta: s.subscriptionEvents.meta })
      .from(s.subscriptionEvents)
      .where(eq(s.subscriptionEvents.type, 'TAMPER_DETECTED'))
      .orderBy(desc(s.subscriptionEvents.id))
      .limit(1);
    if (last && canonical(last.meta) === canonical(meta)) return;
    await this.db.insert(s.subscriptionEvents).values({ type: 'TAMPER_DETECTED', meta });
    await this.db.insert(s.auditLogs).values({
      action: 'subscription.tamper_detected',
      entity: 'subscription',
      entityId: String(SUBSCRIPTION_ROW_ID),
      after: meta,
    });
    this.log('Obuna imzosi buzilgan — tizim to‘xtatildi', meta);
    await this.opts.notifier?.send(
      '⚠️ BARFF: obuna ma’lumotlari bazada qo‘lda o‘zgartirilgan (imzo mos emas). Tizim to‘xtatildi.',
    );
  }

  // ── O'qish ───────────────────────────────────────────────────────────────

  async licenseStatus(role: Role): Promise<LicenseStatus> {
    const { row, status } = await this.snapshot();
    return {
      state: status.state,
      reason: status.reason,
      paidUntil: (row?.paidUntil ?? new Date(0)).toISOString(),
      daysLeft: status.daysLeft,
      graceEndsAt: status.graceEndsAt.toISOString(),
      graceDaysLeft: status.graceDaysLeft,
      fee: row && FEE_ROLES.includes(role) ? { monthlyFee: row.monthlyFee, plan: row.plan } : null,
      recentPayments: FEE_ROLES.includes(role) ? (await this.payments()).slice(0, 5) : null,
      subscriptionNavHidden: await this.navHidden(),
      designs: await this.designPolicy(),
      ...(await (async () => {
        const c = await setupControls(this.db);
        return {
          newYear: c.newYear,
          konkurs: c.konkurs && KONKURS_VIEW_ROLES.some((r) => r === role),
        };
      })()),
    };
  }

  /** B113: dizayn siyosati (`settings`; yo'q bo'lsa — hammasi yoqilgan). */
  async designPolicy(): Promise<DesignPolicy> {
    const [r] = await this.db
      .select({ value: s.settings.value })
      .from(s.settings)
      .where(eq(s.settings.key, DESIGN_POLICY_KEY))
      .limit(1);
    return parseDesignPolicy(r?.value);
  }

  /** B113: SMY sozlamasi — ilovalarda qaysi dizaynlar yoqilgan. */
  async applyDesignPolicy(policy: DesignPolicy): Promise<void> {
    const value = parseDesignPolicy(policy);
    await this.db
      .insert(s.settings)
      .values({ key: DESIGN_POLICY_KEY, value })
      .onDuplicateKeyUpdate({ set: { value } });
  }

  /** B64: admin ilovasidagi "Obuna" tugmasi yashirilganmi (`settings`). */
  private async navHidden(): Promise<boolean> {
    const [r] = await this.db
      .select({ value: s.settings.value })
      .from(s.settings)
      .where(eq(s.settings.key, NAV_HIDDEN_KEY))
      .limit(1);
    return r?.value === true;
  }

  /** B64: SMY Control — tugmani yashirish/ko'rsatish. Obunaning o'ziga ta'sir qilmaydi. */
  async setNavHidden(actorId: number, hidden: boolean, ip: string | null) {
    const before = await this.navHidden();
    await this.db.transaction(async (tx) => {
      await tx
        .insert(s.settings)
        .values({ key: NAV_HIDDEN_KEY, value: hidden })
        .onDuplicateKeyUpdate({ set: { value: hidden } });
      await this.audit(
        tx,
        actorId,
        hidden ? 'subscription.nav_hide' : 'subscription.nav_show',
        ip,
        { subscriptionNavHidden: before },
        { subscriptionNavHidden: hidden },
      );
    });
    return this.vendorView();
  }

  async payments(): Promise<SubscriptionPayment[]> {
    const rows = await this.db
      .select()
      .from(s.subscriptionPayments)
      .orderBy(desc(s.subscriptionPayments.paidAt), desc(s.subscriptionPayments.id));
    return rows.map((p) => ({
      id: p.publicId,
      amount: p.amount,
      months: p.months,
      method: p.method,
      paidAt: p.paidAt.toISOString(),
      periodFrom: p.periodFrom,
      periodTo: p.periodTo,
      note: p.note,
      createdAt: p.createdAt.toISOString(),
    }));
  }

  async payment(publicId: string) {
    const [p] = await this.db
      .select()
      .from(s.subscriptionPayments)
      .where(eq(s.subscriptionPayments.publicId, publicId))
      .limit(1);
    if (!p) throw AppError.notFound('To‘lov topilmadi');
    const { row } = await this.snapshot();
    return { payment: p, clientName: row?.clientName ?? 'BARFF', plan: row?.plan ?? '' };
  }

  async vendorView(): Promise<VendorSubscription> {
    const snap = await this.snapshot(true);
    const { row, status } = snap;
    if (!row) throw AppError.notFound('Obuna qatori yo‘q — "Uzaytirish" bilan qayta yarating');
    const events = await this.db
      .select()
      .from(s.subscriptionEvents)
      .orderBy(desc(s.subscriptionEvents.id))
      .limit(30);
    return {
      state: status.state,
      reason: status.reason,
      paidUntil: row.paidUntil.toISOString(),
      daysLeft: status.daysLeft,
      graceEndsAt: status.graceEndsAt.toISOString(),
      graceDaysLeft: status.graceDaysLeft,
      installId: row.installId,
      clientName: row.clientName,
      plan: row.plan,
      monthlyFee: row.monthlyFee,
      graceDays: row.graceDays,
      manualLock: row.manualLock,
      lockReason: row.lockReason,
      subscriptionNavHidden: await this.navHidden(),
      updatedAt: row.updatedAt.toISOString(),
      events: events.map((e) => ({
        id: String(e.id),
        type: e.type,
        meta: e.meta ?? null,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  }

  // ── VENDOR amallari ──────────────────────────────────────────────────────

  /**
   * To'lov qayd etish: `paid_until` = max(now, paid_until) + N oy (imzo buzilgan bo'lsa — bugundan),
   * to'lov yozuvi, imzo yangilanadi. SUSPENDED dan chiqsa — REACTIVATED.
   */
  async extend(actorId: number, input: ExtendSubscriptionInput, ip: string | null) {
    const now = this.now();
    const before = await this.snapshot(true);
    let newPaidUntil = now;
    await this.db.transaction(async (tx) => {
      let row = await this.readRow(tx, true);
      if (!row) {
        await initSubscription(tx, this.secret, now, { days: 0 });
        row = await this.readRow(tx, true);
        if (!row) throw AppError.serviceUnavailable();
      }
      const trustedBase = before.signatureValid && before.row ? row.paidUntil : now;
      newPaidUntil = extendPaidUntil(now, trustedBase, input.months);
      const periodFrom = extensionPeriodFrom(now, trustedBase);
      const next = { ...row, paidUntil: newPaidUntil };
      await tx
        .update(s.subscription)
        .set({ paidUntil: newPaidUntil, signature: signed(this.secret, next) })
        .where(eq(s.subscription.id, SUBSCRIPTION_ROW_ID));
      const publicId = ulid(now.getTime());
      await tx.insert(s.subscriptionPayments).values({
        publicId,
        amount: input.amount,
        months: input.months,
        method: input.method,
        paidAt: tashkentNoon(input.paidAt),
        periodFrom: isoDay(periodFrom),
        periodTo: isoDay(tashkentDate(newPaidUntil)),
        note: input.note ?? null,
        createdBy: actorId,
      });
      await tx.insert(s.subscriptionEvents).values({
        type: 'EXTENDED',
        actorId,
        meta: {
          months: input.months,
          amount: input.amount,
          paymentId: publicId,
          from: row.paidUntil.toISOString(),
          paidUntil: newPaidUntil.toISOString(),
        },
      });
      await this.audit(
        tx,
        actorId,
        'subscription.extend',
        ip,
        { paidUntil: row.paidUntil },
        {
          paidUntil: newPaidUntil,
          months: input.months,
          amount: input.amount,
        },
      );
    });
    this.invalidate();
    const after = await this.snapshot(true);
    if (!isSystemOperational(before.status.state) && isSystemOperational(after.status.state)) {
      await this.db
        .insert(s.subscriptionEvents)
        .values({ type: 'REACTIVATED', actorId, meta: { paidUntil: newPaidUntil.toISOString() } });
    }
    const until = formatCalendarDate(tashkentDate(newPaidUntil));
    await this.notifyUsers(
      ADMIN_ROLES,
      'subscription.extended',
      'Obuna uzaytirildi',
      `Obuna ${until} gacha uzaytirildi.`,
    );
    return this.vendorView();
  }

  async update(actorId: number, patch: UpdateSubscriptionInput, ip: string | null) {
    await this.mutateSigned(
      actorId,
      ip,
      'subscription.update',
      (row) => ({
        monthlyFee: patch.monthlyFee ?? row.monthlyFee,
        graceDays: patch.graceDays ?? row.graceDays,
        plan: patch.plan ?? row.plan,
      }),
      async (tx, row) => {
        if (patch.monthlyFee !== undefined && patch.monthlyFee !== row.monthlyFee) {
          await tx.insert(s.subscriptionEvents).values({
            type: 'FEE_CHANGED',
            actorId,
            meta: { from: row.monthlyFee, to: patch.monthlyFee },
          });
        }
      },
    );
    return this.vendorView();
  }

  async lock(actorId: number, reason: string, ip: string | null) {
    await this.mutateSigned(
      actorId,
      ip,
      'subscription.lock',
      () => ({ manualLock: true, lockReason: reason }),
      async (tx) => {
        await tx.insert(s.subscriptionEvents).values({ type: 'LOCKED', actorId, meta: { reason } });
      },
    );
    await this.opts.notifier?.send(`🔒 BARFF tizimi qo‘lda bloklandi. Sabab: ${reason}`);
    await this.notifyUsers(
      ADMIN_ROLES,
      'subscription.suspended',
      'Tizim to‘xtatildi',
      'Obuna bo‘yicha tizim vaqtincha to‘xtatildi. ITcoDe bilan bog‘laning.',
    );
    return this.vendorView();
  }

  async unlock(actorId: number, reason: string, ip: string | null) {
    await this.mutateSigned(
      actorId,
      ip,
      'subscription.unlock',
      () => ({ manualLock: false, lockReason: null }),
      async (tx) => {
        await tx
          .insert(s.subscriptionEvents)
          .values({ type: 'UNLOCKED', actorId, meta: { reason } });
      },
    );
    return this.vendorView();
  }

  /**
   * Imzolangan maydonlarni o'zgartirish. Imzo buzilgan bo'lsa — rad (aks holda soxta sana
   * qonuniylashib qolardi): avval "Uzaytirish" (u bugundan hisoblaydi).
   */
  private async mutateSigned(
    actorId: number,
    ip: string | null,
    action: string,
    change: (row: SubscriptionRow) => Partial<SubscriptionRow>,
    extra: (tx: DbExecutor, row: SubscriptionRow) => Promise<void>,
  ) {
    const snap = await this.snapshot(true);
    if (!snap.row || !snap.signatureValid) {
      throw AppError.conflict('Obuna imzosi buzilgan — avval to‘lovni qayd eting (Uzaytirish)', {
        reason: 'TAMPER',
      });
    }
    await this.db.transaction(async (tx) => {
      const row = await this.readRow(tx, true);
      if (!row) throw AppError.serviceUnavailable();
      const patch = change(row);
      const next = { ...row, ...patch };
      await tx
        .update(s.subscription)
        .set({ ...patch, signature: signed(this.secret, next) })
        .where(eq(s.subscription.id, SUBSCRIPTION_ROW_ID));
      await extra(tx, row);
      const pick = (r: SubscriptionRow) =>
        Object.fromEntries(Object.keys(patch).map((k) => [k, r[k as keyof SubscriptionRow]]));
      await this.audit(tx, actorId, action, ip, pick(row), pick(next));
    });
    this.invalidate();
  }

  private async audit(
    tx: DbExecutor,
    userId: number | null,
    action: string,
    ip: string | null,
    before: unknown,
    after: unknown,
  ) {
    await tx.insert(s.auditLogs).values({
      userId,
      action,
      entity: 'subscription',
      entityId: String(SUBSCRIPTION_ROW_ID),
      before,
      after,
      ip,
    });
  }

  /**
   * Bildirishnoma navbati (`notifications`). Push/Telegram yuborish — B15 (bildirishnomalar);
   * hozircha navbatga yoziladi va ilovada ko'rinadi.
   */
  private async notifyUsers(roles: readonly Role[], type: string, title: string, body: string) {
    const recipients = await this.db
      .select({ id: s.users.id })
      .from(s.users)
      .where(and(inArray(s.users.role, [...roles]), eq(s.users.isActive, true)));
    if (recipients.length === 0) return;
    await this.db
      .insert(s.notifications)
      .values(recipients.map((u) => ({ userId: u.id, type, title, body })));
  }

  // ── B109: SMY Control (markaziy boshqaruv) ───────────────────────────────

  /**
   * SMY imzolagan litsenziya (Ed25519, connector tekshirgan) bo'yicha mahalliy obuna qatori
   * yangilanadi va mahalliy imzo (LICENSE_SECRET) bilan qayta imzolanadi — mavjud himoya
   * (402, buzilish nazorati) o'zgarishsiz ishlaydi. Qaytaradi: o'zgardimi.
   */
  async applyRemote(remote: RemoteLicense): Promise<boolean> {
    const before = await this.snapshot(true);
    const flags: { changed: boolean; locked: boolean | null; extended: boolean } = {
      changed: false,
      locked: null,
      extended: false,
    };
    await this.db.transaction(async (tx) => {
      const row = await this.readRow(tx, true);
      const base = {
        id: SUBSCRIPTION_ROW_ID,
        installId: remote.installId,
        clientName: row?.clientName ?? 'BARFF',
        plan: remote.plan.slice(0, 40),
        monthlyFee: remote.monthlyFee,
        paidUntil: remote.paidUntil,
        graceDays: remote.graceDays,
        manualLock: remote.manualLock,
        lockReason: remote.manualLock ? (remote.lockReason?.slice(0, 255) ?? null) : null,
      };
      const signature = signed(this.secret, base);
      if (!row) {
        await tx.insert(s.subscription).values({ ...base, signature });
        flags.changed = true;
      } else {
        const same =
          row.installId === base.installId &&
          row.plan === base.plan &&
          row.monthlyFee === base.monthlyFee &&
          row.paidUntil.getTime() === base.paidUntil.getTime() &&
          row.graceDays === base.graceDays &&
          row.manualLock === base.manualLock &&
          row.lockReason === base.lockReason &&
          row.signature === signature;
        if (same) return;
        await tx
          .update(s.subscription)
          .set({
            installId: base.installId,
            plan: base.plan,
            monthlyFee: base.monthlyFee,
            paidUntil: base.paidUntil,
            graceDays: base.graceDays,
            manualLock: base.manualLock,
            lockReason: base.lockReason,
            signature,
          })
          .where(eq(s.subscription.id, SUBSCRIPTION_ROW_ID));
        flags.changed = true;
        if (row.paidUntil.getTime() !== base.paidUntil.getTime()) {
          flags.extended = base.paidUntil > row.paidUntil;
          await tx.insert(s.subscriptionEvents).values({
            type: 'EXTENDED',
            meta: {
              source: 'smy',
              from: row.paidUntil.toISOString(),
              paidUntil: base.paidUntil.toISOString(),
            },
          });
        }
        if (row.manualLock !== base.manualLock) {
          flags.locked = base.manualLock;
          await tx.insert(s.subscriptionEvents).values({
            type: base.manualLock ? 'LOCKED' : 'UNLOCKED',
            meta: { source: 'smy', reason: base.lockReason },
          });
        }
        if (row.monthlyFee !== base.monthlyFee) {
          await tx.insert(s.subscriptionEvents).values({
            type: 'FEE_CHANGED',
            meta: { source: 'smy', from: row.monthlyFee, to: base.monthlyFee },
          });
        }
      }
      const pick = (r: Partial<SubscriptionRow> | null) =>
        r && {
          paidUntil: r.paidUntil,
          graceDays: r.graceDays,
          manualLock: r.manualLock,
          monthlyFee: r.monthlyFee,
          plan: r.plan,
        };
      await this.audit(tx, null, 'subscription.smy_sync', null, pick(row), pick(base));
    });
    if (!flags.changed) return false;
    this.invalidate();
    const after = await this.snapshot(true);
    if (!isSystemOperational(before.status.state) && isSystemOperational(after.status.state)) {
      await this.db.insert(s.subscriptionEvents).values({
        type: 'REACTIVATED',
        meta: { source: 'smy', paidUntil: remote.paidUntil.toISOString() },
      });
    }
    if (flags.extended) {
      const until = formatCalendarDate(tashkentDate(remote.paidUntil));
      await this.notifyUsers(
        ADMIN_ROLES,
        'subscription.extended',
        'Obuna uzaytirildi',
        `Obuna ${until} gacha uzaytirildi.`,
      );
    }
    if (flags.locked === true) {
      await this.notifyUsers(
        ADMIN_ROLES,
        'subscription.suspended',
        'Tizim to‘xtatildi',
        'Obuna bo‘yicha tizim vaqtincha to‘xtatildi. ITcoDe bilan bog‘laning.',
      );
    }
    this.log('SMY: obuna yangilandi', { paidUntil: remote.paidUntil.toISOString() });
    return true;
  }

  /** SMY'dagi to'lovlar mahalliy ro'yxatga (admin ilovasida ko'rinadi); identifikator bo'yicha bir marta. */
  async mirrorPayments(items: SubscriptionPayment[]): Promise<number> {
    if (items.length === 0) return 0;
    // `created_by` majburiy: SMY yozgan to'lov — VENDOR (bo'lmasa birinchi foydalanuvchi) nomidan.
    const [owner] = await this.db
      .select({ id: s.users.id })
      .from(s.users)
      .orderBy(sql`${s.users.role} = 'VENDOR' DESC`, s.users.id)
      .limit(1);
    if (!owner) return 0;
    const [res] = await this.db
      .insert(s.subscriptionPayments)
      .ignore()
      .values(
        items.map((p) => ({
          publicId: p.id.slice(0, 26),
          amount: p.amount,
          months: p.months,
          method: p.method,
          paidAt: new Date(p.paidAt),
          periodFrom: p.periodFrom,
          periodTo: p.periodTo,
          note: p.note,
          createdBy: owner.id,
        })),
      );
    return res.affectedRows;
  }

  /** SMY'ga birinchi ulanishda yuboriladigan obuna holati va to'lovlar tarixi. */
  async exportForSmy() {
    const { row } = await this.snapshot(true);
    const payments = await this.payments();
    return {
      row,
      navHidden: await this.navHidden(),
      payments: payments.slice(0, 500).map((p) => ({
        id: p.id,
        amount: p.amount,
        months: p.months,
        method: p.method,
        paidAt: p.paidAt,
        periodFrom: p.periodFrom,
        periodTo: p.periodTo,
        note: p.note,
      })),
    };
  }

  /** SMY sozlamasi: admin ilovasidagi "Obuna" tugmasi (audit — tizim nomidan). */
  async applyNavHidden(hidden: boolean): Promise<void> {
    if ((await this.navHidden()) === hidden) return;
    await this.db
      .insert(s.settings)
      .values({ key: NAV_HIDDEN_KEY, value: hidden })
      .onDuplicateKeyUpdate({ set: { value: hidden } });
  }

  // ── Eslatmalar (cron, docs/09 §4) ────────────────────────────────────────

  /**
   * Soatiga bir chaqiriladi; har bir eslatma bir marta (kalit — tur + qolgan kun + muddat).
   * Qaytaradi: yuborilgan eslatma turlari.
   */
  async runReminders(): Promise<SubscriptionEventType[]> {
    const { row, status } = await this.snapshot(true);
    if (!row) return [];
    const paidUntil = row.paidUntil.toISOString();
    let plan: {
      type: SubscriptionEventType;
      key: string;
      vendor: boolean;
      title: string;
      body: string;
    } | null = null;
    const until = formatCalendarDate(tashkentDate(row.paidUntil));
    const fee = row.monthlyFee > 0 ? ` Oylik to‘lov: ${formatMoney(row.monthlyFee)}.` : '';
    if (
      status.state === 'EXPIRING' &&
      (SUBSCRIPTION_REMINDER_DAYS as readonly number[]).includes(status.daysLeft)
    ) {
      plan = {
        type: 'EXPIRING',
        key: `EXPIRING:${status.daysLeft}:${paidUntil}`,
        vendor: false,
        title: 'Obuna tugamoqda',
        body: `Obuna ${status.daysLeft} kundan keyin (${until}) tugaydi.${fee}`,
      };
    } else if (status.state === 'GRACE') {
      plan = {
        type: 'GRACE',
        key: `GRACE:${paidUntil}`,
        vendor: true,
        title: 'Obuna muddati tugadi',
        body: `Obuna muddati tugadi. ${status.graceDaysLeft ?? 0} kundan keyin tizim to‘xtaydi.${fee}`,
      };
    } else if (status.state === 'SUSPENDED' && status.reason === 'GRACE_OVER') {
      plan = {
        type: 'SUSPENDED',
        key: `SUSPENDED:${paidUntil}`,
        vendor: true,
        title: 'Tizim to‘xtatildi',
        body: `Obuna to‘lanmagani uchun tizim to‘xtatildi (muddat: ${until}).${fee}`,
      };
    }
    if (!plan) return [];
    const recent = await this.db
      .select({ meta: s.subscriptionEvents.meta })
      .from(s.subscriptionEvents)
      .where(eq(s.subscriptionEvents.type, plan.type))
      .orderBy(desc(s.subscriptionEvents.id))
      .limit(20);
    const key = plan.key;
    if (recent.some((e) => e.meta?.key === key)) return [];
    await this.db.insert(s.subscriptionEvents).values({
      type: plan.type,
      meta: { key, daysLeft: status.daysLeft, paidUntil },
    });
    const roles: Role[] = plan.vendor ? [...ADMIN_ROLES, 'VENDOR'] : [...ADMIN_ROLES];
    await this.notifyUsers(roles, `subscription.${plan.type.toLowerCase()}`, plan.title, plan.body);
    if (plan.vendor) await this.opts.notifier?.send(`BARFF: ${plan.body}`);
    return [plan.type];
  }
}
