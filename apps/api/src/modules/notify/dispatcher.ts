import { OUTBOX_MAX_ATTEMPTS, type PushPayload } from '@barff/shared';
import { and, asc, count, eq, gte, inArray, isNotNull, lt, lte, max } from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import type { SecretBox } from '../../lib/secret-box';
import { TelegramError, esc, type TelegramCall } from '../../lib/telegram-api';
import type { WebPushSender } from '../../lib/web-push';
import { BOT } from './texts';
import { botConnected, orderPath, publicAppUrl } from './hub';

/**
 * Bildirishnomalarni yuboruvchi (fon, docs/12 §4): web-push, shaxsiy Telegram, outbox.
 * Cheklovlar: chatga 1 xabar/s, guruhga 20/daq; 429 → `retry_after`; 403 → chat uziladi;
 * xato → 5 martagacha (eksponensial kutish), keyin FAILED.
 */

type Log = (msg: string, meta?: Record<string, unknown>) => void;

export interface DispatcherOptions {
  push: WebPushSender | null;
  call: TelegramCall;
  box: SecretBox | null;
  log?: Log;
  /** Testlarda — darhol. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
}

export interface DispatchResult {
  push: number;
  telegram: number;
  failed: number;
}

/** Shuncha eski push navbatda qolsa — yuborilmaydi (eskirgan). */
const PUSH_MAX_AGE_MS = 6 * 3600_000;
const PER_CHAT_GAP_MS = 1000;
const GROUP_PER_MIN = 20;
/** Bitta ishga tushishdagi eng uzoq vaqt (cron 1 daqiqada). */
const RUN_BUDGET_MS = 25_000;

export class NotifyDispatcher {
  private running: Promise<DispatchResult> | null = null;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => Date;
  private readonly log: Log;

  constructor(
    private readonly db: Db,
    private readonly opts: DispatcherOptions,
  ) {
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = opts.now ?? (() => new Date());
    this.log = opts.log ?? (() => undefined);
  }

  /** Bir vaqtda bitta ishga tushish (interval + cron + kick). */
  run(): Promise<DispatchResult> {
    if (this.running) return this.running;
    this.running = this.runOnce().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async runOnce(): Promise<DispatchResult> {
    const push = await this.sendPush();
    await this.queuePersonalTelegram();
    const tg = await this.sendOutbox();
    return { push, telegram: tg.sent, failed: tg.failed };
  }

  /* ---------------------------------------------------------------- push */

  async sendPush(): Promise<number> {
    const now = this.now();
    // Eskirganlar — yuborilmaydi.
    await this.db
      .update(s.notifications)
      .set({ pushState: 'SKIPPED' })
      .where(
        and(
          eq(s.notifications.pushState, 'PENDING'),
          lt(s.notifications.createdAt, new Date(now.getTime() - PUSH_MAX_AGE_MS)),
        ),
      );
    const rows = await this.db
      .select({
        id: s.notifications.id,
        userId: s.notifications.userId,
        type: s.notifications.type,
        title: s.notifications.title,
        body: s.notifications.body,
        role: s.users.role,
        orderPublicId: s.orders.publicId,
      })
      .from(s.notifications)
      .innerJoin(s.users, eq(s.users.id, s.notifications.userId))
      .leftJoin(s.orders, eq(s.orders.id, s.notifications.orderId))
      .where(eq(s.notifications.pushState, 'PENDING'))
      .orderBy(asc(s.notifications.id))
      .limit(100);
    if (rows.length === 0) return 0;
    const sender = this.opts.push;
    if (!sender) {
      await this.setPush(
        rows.map((r) => r.id),
        'SKIPPED',
      );
      return 0;
    }
    const userIds = [...new Set(rows.map((r) => r.userId))];
    const subs = await this.db
      .select()
      .from(s.pushSubscriptions)
      .where(inArray(s.pushSubscriptions.userId, userIds));
    let sent = 0;
    for (const r of rows) {
      const mine = subs.filter((x) => x.userId === r.userId);
      if (mine.length === 0) {
        await this.setPush([r.id], 'SKIPPED');
        continue;
      }
      const payload: PushPayload = {
        title: r.title,
        ...(r.body ? { body: r.body } : {}),
        url: orderPath(r.role, r.orderPublicId),
        tag: r.orderPublicId ? `order-${r.orderPublicId}` : `n-${String(r.id)}`,
        ...(r.type === 'COURIER_ASSIGNED' && r.role === 'COURIER' ? { loud: true } : {}),
      };
      let ok = false;
      for (const sub of mine) {
        const res = await sender.send(sub, payload);
        if (res === 'sent') {
          ok = true;
          await this.db
            .update(s.pushSubscriptions)
            .set({ lastUsedAt: this.now() })
            .where(eq(s.pushSubscriptions.id, sub.id));
        } else if (res === 'gone') {
          await this.db.delete(s.pushSubscriptions).where(eq(s.pushSubscriptions.id, sub.id));
        }
      }
      await this.setPush([r.id], ok ? 'SENT' : 'FAILED');
      if (ok) sent += 1;
    }
    return sent;
  }

  private async setPush(ids: number[], state: 'SENT' | 'SKIPPED' | 'FAILED') {
    if (ids.length === 0) return;
    await this.db
      .update(s.notifications)
      .set({ pushState: state })
      .where(inArray(s.notifications.id, ids));
  }

  /* ---------------------------------------------------------------- shaxsiy Telegram */

  /**
   * Buyurtmaga bog'liq bo'lmagan bildirishnomalar (obuna, geo, kuzatuv, qoldiq) —
   * hisob ulangan bo'lsa shaxsiy chatga. Buyurtma hodisalarini hub o'zi navbatga qo'yadi.
   */
  async queuePersonalTelegram(): Promise<void> {
    const rows = await this.db
      .select({
        id: s.notifications.id,
        title: s.notifications.title,
        body: s.notifications.body,
        chatId: s.users.telegramChatId,
        role: s.users.role,
        locale: s.users.locale,
        orderPublicId: s.orders.publicId,
      })
      .from(s.notifications)
      .innerJoin(s.users, eq(s.users.id, s.notifications.userId))
      .leftJoin(s.orders, eq(s.orders.id, s.notifications.orderId))
      .where(eq(s.notifications.tgState, 'PENDING'))
      .orderBy(asc(s.notifications.id))
      .limit(200);
    if (rows.length === 0) return;
    const connected = await botConnected(this.db);
    for (const r of rows) {
      if (!connected || r.chatId === null) {
        await this.db
          .update(s.notifications)
          .set({ tgState: 'SKIPPED' })
          .where(eq(s.notifications.id, r.id));
        continue;
      }
      await this.db.insert(s.telegramOutbox).values({
        chatId: r.chatId,
        text: `<b>${esc(r.title)}</b>${r.body ? `\n${esc(r.body)}` : ''}`,
        replyMarkup: {
          inline_keyboard: [
            [
              {
                text: BOT.openApp(r.locale),
                url: `${publicAppUrl()}${orderPath(r.role, r.orderPublicId)}`,
              },
            ],
          ],
        },
        notificationId: r.id,
      });
      await this.db
        .update(s.notifications)
        .set({ tgState: 'SENT' })
        .where(eq(s.notifications.id, r.id));
    }
  }

  /* ---------------------------------------------------------------- outbox */

  async token(): Promise<string | null> {
    const [bot] = await this.db
      .select({ status: s.telegramBot.status, tokenEnc: s.telegramBot.tokenEnc })
      .from(s.telegramBot)
      .where(eq(s.telegramBot.id, 1))
      .limit(1);
    if (bot?.status !== 'CONNECTED' || !bot.tokenEnc || !this.opts.box) return null;
    return this.opts.box.open(bot.tokenEnc);
  }

  async sendOutbox(): Promise<{ sent: number; failed: number }> {
    const started = Date.now();
    const token = await this.token();
    if (!token) return { sent: 0, failed: 0 };
    const now = this.now();
    const rows = await this.db
      .select()
      .from(s.telegramOutbox)
      .where(and(eq(s.telegramOutbox.status, 'PENDING'), lte(s.telegramOutbox.nextTryAt, now)))
      .orderBy(asc(s.telegramOutbox.id))
      .limit(40);
    let sent = 0;
    let failed = 0;
    const lastSent = new Map<number, number>();
    const blocked = new Set<number>();
    for (const row of rows) {
      if (Date.now() - started > RUN_BUDGET_MS) break;
      if (blocked.has(row.chatId)) continue;
      // Guruh: daqiqasiga 20 ta.
      if (row.chatId < 0 && (await this.sentLastMinute(row.chatId)) >= GROUP_PER_MIN) {
        blocked.add(row.chatId);
        continue;
      }
      // Chat: soniyasiga 1 ta.
      const prev = lastSent.get(row.chatId) ?? (await this.lastSentAt(row.chatId));
      const gap = prev ? this.now().getTime() - prev : Infinity;
      if (gap < PER_CHAT_GAP_MS) await this.sleep(PER_CHAT_GAP_MS - gap);
      try {
        const msg = await this.opts.call<{ message_id: number }>(token, 'sendMessage', {
          chat_id: row.chatId,
          text: row.text,
          parse_mode: 'HTML',
          link_preview_options: { is_disabled: true },
          ...(row.replyMarkup ? { reply_markup: row.replyMarkup } : {}),
        });
        const at = this.now();
        lastSent.set(row.chatId, at.getTime());
        await this.db
          .update(s.telegramOutbox)
          .set({ status: 'SENT', sentAt: at, tgMessageId: msg.message_id, error: null })
          .where(eq(s.telegramOutbox.id, row.id));
        sent += 1;
      } catch (e) {
        const err =
          e instanceof TelegramError
            ? e
            : new TelegramError(0, e instanceof Error ? e.message : 'xato');
        if (err.code === 429) {
          blocked.add(row.chatId);
          await this.db
            .update(s.telegramOutbox)
            .set({
              nextTryAt: new Date(this.now().getTime() + (err.retryAfter ?? 5) * 1000),
              error: err.message.slice(0, 255),
            })
            .where(eq(s.telegramOutbox.id, row.id));
          continue;
        }
        if (err.code === 403 || (err.code === 400 && /chat not found/i.test(err.message))) {
          // Foydalanuvchi botni bloklagan / guruhdan chiqarilgan — chat uziladi.
          blocked.add(row.chatId);
          await this.detachChat(row.chatId);
          await this.db
            .update(s.telegramOutbox)
            .set({ status: 'FAILED', error: err.message.slice(0, 255) })
            .where(
              and(eq(s.telegramOutbox.chatId, row.chatId), eq(s.telegramOutbox.status, 'PENDING')),
            );
          failed += 1;
          continue;
        }
        const attempts = row.attempts + 1;
        const final = attempts >= OUTBOX_MAX_ATTEMPTS || err.code === 400;
        await this.db
          .update(s.telegramOutbox)
          .set({
            attempts,
            status: final ? 'FAILED' : 'PENDING',
            nextTryAt: new Date(this.now().getTime() + 30_000 * 2 ** (attempts - 1)),
            error: err.message.slice(0, 255),
          })
          .where(eq(s.telegramOutbox.id, row.id));
        if (final) failed += 1;
        this.log('Telegram yuborilmadi', { code: err.code, attempts });
      }
    }
    return { sent, failed };
  }

  private async sentLastMinute(chatId: number): Promise<number> {
    const [r] = await this.db
      .select({ n: count() })
      .from(s.telegramOutbox)
      .where(
        and(
          eq(s.telegramOutbox.chatId, chatId),
          gte(s.telegramOutbox.sentAt, new Date(this.now().getTime() - 60_000)),
        ),
      );
    return r?.n ?? 0;
  }

  private async lastSentAt(chatId: number): Promise<number | null> {
    const [r] = await this.db
      .select({ at: max(s.telegramOutbox.sentAt) })
      .from(s.telegramOutbox)
      .where(and(eq(s.telegramOutbox.chatId, chatId), isNotNull(s.telegramOutbox.sentAt)));
    return r?.at ? new Date(r.at).getTime() : null;
  }

  /** 403: shaxsiy chat — foydalanuvchidan uziladi; guruh — nofaol. */
  async detachChat(chatId: number): Promise<void> {
    await this.db
      .update(s.users)
      .set({ telegramChatId: null })
      .where(eq(s.users.telegramChatId, chatId));
    await this.db
      .update(s.telegramChats)
      .set({ isActive: false })
      .where(eq(s.telegramChats.chatId, chatId));
  }
}

/** Testlar uchun: hech narsa qilmaydigan Telegram. */
export const noTelegram: TelegramCall = () =>
  Promise.reject(new TelegramError(0, 'Telegram sozlanmagan'));
