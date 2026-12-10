import {
  API_PREFIX,
  BOT_REJECT_REASONS,
  CHAT_PURPOSES,
  DEFAULT_EVENT_ROUTES,
  GROUP_CODE_RE,
  GROUP_CODE_TTL_MIN,
  LINK_CODE_TTL_MIN,
  LOCALES,
  NOTIFICATION_EVENTS,
  ORDER_ACTIONS,
  ORDER_STATUS_META,
  appForRole,
  encodeOrderCallback,
  parseCommand,
  parseOrderCallback,
  type ChatPurpose,
  type Locale,
  type MeTelegram,
  type MeTelegramLink,
  type Role,
  type TelegramChatPurpose,
  type TelegramGroupCode,
  type TelegramRoute,
  type TelegramStatus,
} from '@barff/shared';
import { and, count, eq, gt, gte, inArray, isNotNull, isNull, ne } from 'drizzle-orm';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { sha256Hex, type SecretBox } from '../../lib/secret-box';
import {
  TelegramError,
  esc,
  type InlineKeyboard,
  type TelegramCall,
  type TgCallbackQuery,
  type TgMessage,
  type TgUpdate,
} from '../../lib/telegram-api';
import type { AuthContext } from '../../plugins/auth';
import { courierConfig } from '../courier/step';
import { courierCash } from '../courier/service';
import { transitionOrder } from '../orders/service';
import { botConnected, orderBrief, orderPath, publicAppUrl } from './hub';
import { BOT, money, yandexRoute } from './texts';
import { dailyAdminText, warehouseQueueText } from './reports';

/**
 * Zavod Telegram boti (docs/12): admin ilovasidan token bilan ulanadi, webhook (polling emas),
 * guruhlar bir martalik kod bilan, foydalanuvchilar deep link bilan. Inline tugmalar
 * (tasdiqlash, rad, kuryer qabul) — o'sha order-machine va RBAC orqali, nonce bir martalik.
 */

export interface BotServiceOptions {
  call: TelegramCall;
  box: SecretBox | null;
  /** SUSPENDED da bot faqat "ishlamayapti" deydi (docs/12 §4). */
  suspended?: () => Promise<boolean>;
  log?: (msg: string, meta?: Record<string, unknown>) => void;
  now?: () => Date;
}

const GROUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const DEFAULT_COMMANDS = [
  { command: 'start', description: 'Boshlash / Начать' },
  { command: 'ilova', description: 'Ilovani ochish / Приложение' },
  { command: 'til', description: 'Til / Язык' },
];
const ROLE_COMMANDS: Partial<Record<Role, { command: string; description: string }[]>> = {
  AGENT: [{ command: 'buyurtmalar', description: 'Faol buyurtmalar' }],
  ADMIN: [{ command: 'bugun', description: 'Bugungi hisobot' }],
  MANAGER: [{ command: 'bugun', description: 'Bugungi hisobot' }],
  WAREHOUSE: [{ command: 'navbat', description: "Yig'ish navbati" }],
  COURIER: [{ command: 'kassa', description: 'Bugungi naqd pul' }],
};

interface LinkedUser {
  id: number;
  publicId: string;
  role: Role;
  fullName: string;
  locale: Locale;
  isActive: boolean;
}

const hhmm = (d: Date) => {
  const t = new Date(d.getTime() + 5 * 3600_000);
  return `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
};

export class TelegramBotService {
  private readonly now: () => Date;
  private readonly log: NonNullable<BotServiceOptions['log']>;

  constructor(
    private readonly db: Db,
    private readonly opts: BotServiceOptions,
  ) {
    this.now = opts.now ?? (() => new Date());
    this.log = opts.log ?? (() => undefined);
  }

  /* ================================================================ admin */

  private async row() {
    const [bot] = await this.db
      .select()
      .from(s.telegramBot)
      .where(eq(s.telegramBot.id, 1))
      .limit(1);
    return bot ?? null;
  }

  async token(): Promise<string | null> {
    const bot = await this.row();
    if (!bot?.tokenEnc || !this.opts.box || bot.status === 'DISCONNECTED') return null;
    return this.opts.box.open(bot.tokenEnc);
  }

  async status(): Promise<TelegramStatus> {
    const bot = await this.row();
    const since = new Date(this.now().getTime() - 24 * 3600_000);
    const groups = await this.db
      .select()
      .from(s.telegramChats)
      .where(and(ne(s.telegramChats.purpose, 'USER'), eq(s.telegramChats.isActive, true)));
    const [users] = await this.db
      .select({ n: count() })
      .from(s.users)
      .where(and(isNotNull(s.users.telegramChatId), isNull(s.users.deletedAt)));
    const outboxCount = async (status: 'PENDING' | 'SENT' | 'FAILED', recent: boolean) => {
      const [r] = await this.db
        .select({ n: count() })
        .from(s.telegramOutbox)
        .where(
          and(
            eq(s.telegramOutbox.status, status),
            recent ? gte(s.telegramOutbox.updatedAt, since) : undefined,
          ),
        );
      return r?.n ?? 0;
    };
    return {
      status: bot?.status ?? 'DISCONNECTED',
      configured: this.opts.box !== null,
      bot:
        bot?.botId && bot.username
          ? { id: bot.botId, username: bot.username, name: bot.name ?? bot.username }
          : null,
      tokenLast4: bot?.tokenLast4 ?? null,
      lastError: bot?.lastError ?? null,
      lastUpdateAt: bot?.lastUpdateAt?.toISOString() ?? null,
      connectedAt: bot?.connectedAt?.toISOString() ?? null,
      groups: groups.map((g) => ({
        id: g.id,
        title: g.title,
        type: g.type,
        purpose: g.purpose,
        linkedAt: g.linkedAt.toISOString(),
      })),
      linkedUsers: users?.n ?? 0,
      outbox: {
        pending: await outboxCount('PENDING', false),
        failed24h: await outboxCount('FAILED', true),
        sent24h: await outboxCount('SENT', true),
      },
      routes: await this.routes(),
    };
  }

  webhookUrl(): string {
    return `${publicAppUrl()}${API_PREFIX}/telegram/webhook`;
  }

  async connect(auth: AuthContext, token: string, ip: string | null): Promise<TelegramStatus> {
    const box = this.opts.box;
    if (!box)
      throw AppError.serviceUnavailable(
        'Serverda SETTINGS_ENCRYPTION_KEY sozlanmagan — token saqlanmaydi',
      );
    let me: { id: number; username?: string; first_name: string };
    try {
      me = await this.opts.call(token, 'getMe');
    } catch (e) {
      if (e instanceof TelegramError && (e.code === 401 || e.code === 404))
        throw AppError.badRequest('Token noto‘g‘ri — @BotFather dan qayta nusxalang');
      throw AppError.serviceUnavailable('Telegram bilan bog‘lanib bo‘lmadi — keyinroq urining');
    }
    const secret = randomBytes(32).toString('hex');
    try {
      await this.opts.call(token, 'setWebhook', {
        url: this.webhookUrl(),
        secret_token: secret,
        allowed_updates: ['message', 'callback_query', 'my_chat_member'],
        drop_pending_updates: true,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'xato';
      throw AppError.badRequest(`Webhook o‘rnatilmadi: ${msg}`);
    }
    await this.opts.call(token, 'setMyCommands', { commands: DEFAULT_COMMANDS }).catch(() => null);

    const prev = await this.row();
    const prevToken = prev?.tokenEnc ? box.open(prev.tokenEnc) : null;
    if (prevToken && prevToken !== token) {
      await this.opts.call(prevToken, 'deleteWebhook').catch(() => null);
    }
    const now = this.now();
    await this.db.transaction(async (tx) => {
      // Boshqa bot ulandi — eski chatlar endi ishlamaydi.
      if (prev?.botId && prev.botId !== me.id) {
        await tx.delete(s.telegramChats);
        await tx
          .update(s.users)
          .set({ telegramChatId: null, telegramUsername: null })
          .where(isNotNull(s.users.telegramChatId));
      }
      const values = {
        botId: me.id,
        username: me.username ?? String(me.id),
        name: me.first_name,
        tokenEnc: box.seal(token),
        tokenLast4: token.slice(-4),
        webhookSecretHash: sha256Hex(secret),
        status: 'CONNECTED' as const,
        lastError: null,
        connectedBy: auth.userId,
        connectedAt: now,
      };
      await tx
        .insert(s.telegramBot)
        .values({ id: 1, ...values })
        .onDuplicateKeyUpdate({ set: values });
      // Audit: token yozilmaydi (docs/12 §4).
      await tx.insert(s.auditLogs).values({
        userId: auth.userId,
        action: 'TELEGRAM_TOKEN_SET',
        entity: 'telegram_bot',
        entityId: '1',
        after: { bot: me.username ?? me.id, note: 'token o‘zgartirildi' },
        ip,
      });
    });
    return this.status();
  }

  async disconnect(auth: AuthContext, ip: string | null): Promise<TelegramStatus> {
    const token = await this.token();
    if (token) await this.opts.call(token, 'deleteWebhook').catch(() => null);
    await this.db
      .update(s.telegramBot)
      .set({
        status: 'DISCONNECTED',
        tokenEnc: null,
        tokenLast4: null,
        webhookSecretHash: null,
        lastError: null,
      })
      .where(eq(s.telegramBot.id, 1));
    await this.db.insert(s.auditLogs).values({
      userId: auth.userId,
      action: 'TELEGRAM_DISCONNECTED',
      entity: 'telegram_bot',
      entityId: '1',
      ip,
    });
    return this.status();
  }

  private async requireToken(): Promise<string> {
    const token = await this.token();
    if (!token) throw AppError.conflict('Bot ulanmagan');
    return token;
  }

  /** Sinov xabari — darhol (navbatsiz), natija ekranda. */
  async test(auth: AuthContext, purpose: TelegramChatPurpose): Promise<{ sent: number }> {
    const token = await this.requireToken();
    let chats: number[];
    if (purpose === 'USER') {
      const [u] = await this.db
        .select({ chatId: s.users.telegramChatId })
        .from(s.users)
        .where(eq(s.users.id, auth.userId));
      chats = u?.chatId ? [u.chatId] : [];
    } else {
      const rows = await this.db
        .select({ chatId: s.telegramChats.chatId, title: s.telegramChats.title })
        .from(s.telegramChats)
        .where(and(eq(s.telegramChats.purpose, purpose), eq(s.telegramChats.isActive, true)));
      chats = rows.map((r) => r.chatId);
    }
    if (chats.length === 0) throw AppError.conflict('Bu yo‘nalishda ulangan chat yo‘q');
    let sent = 0;
    for (const chatId of chats) {
      try {
        await this.opts.call(token, 'sendMessage', {
          chat_id: chatId,
          text: BOT.test(purpose === 'USER' ? 'shaxsiy' : purpose),
        });
        sent += 1;
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'xato';
        throw AppError.badRequest(`Yuborilmadi: ${msg}`);
      }
    }
    return { sent };
  }

  async groupCode(purpose: ChatPurpose): Promise<TelegramGroupCode> {
    const bot = await this.row();
    if (bot?.status !== 'CONNECTED' || !bot.username) throw AppError.conflict('Bot ulanmagan');
    const bytes = randomBytes(4);
    const code = `BRF-${Array.from(bytes, (b) => GROUP_ALPHABET[b % GROUP_ALPHABET.length] ?? 'A').join('')}`;
    const expiresAt = new Date(this.now().getTime() + GROUP_CODE_TTL_MIN * 60_000);
    await this.db.insert(s.telegramLinkCodes).values({ code, purpose, expiresAt });
    return { code, purpose, expiresAt: expiresAt.toISOString(), botUsername: bot.username };
  }

  async deleteChat(id: number): Promise<void> {
    const [chat] = await this.db
      .select()
      .from(s.telegramChats)
      .where(eq(s.telegramChats.id, id))
      .limit(1);
    if (!chat) throw AppError.notFound();
    await this.db.delete(s.telegramChats).where(eq(s.telegramChats.id, id));
    if (chat.userId !== null)
      await this.db
        .update(s.users)
        .set({ telegramChatId: null, telegramUsername: null })
        .where(eq(s.users.id, chat.userId));
  }

  async routes(): Promise<TelegramRoute[]> {
    const rows = await this.db.select().from(s.telegramEventRoutes);
    const saved = new Map(rows.map((r) => [`${r.event}:${r.purpose}`, r.enabled]));
    const out: TelegramRoute[] = [];
    for (const event of NOTIFICATION_EVENTS)
      for (const purpose of CHAT_PURPOSES)
        out.push({
          event,
          purpose,
          enabled:
            saved.get(`${event}:${purpose}`) ?? DEFAULT_EVENT_ROUTES[event].includes(purpose),
        });
    return out;
  }

  async setRoutes(routes: readonly TelegramRoute[]): Promise<TelegramRoute[]> {
    for (const r of routes) {
      await this.db
        .insert(s.telegramEventRoutes)
        .values({ event: r.event, purpose: r.purpose, enabled: r.enabled })
        .onDuplicateKeyUpdate({ set: { enabled: r.enabled } });
    }
    return this.routes();
  }

  /* ================================================================ foydalanuvchi */

  async me(auth: AuthContext): Promise<MeTelegram> {
    const bot = await this.row();
    const [u] = await this.db
      .select({ chatId: s.users.telegramChatId, username: s.users.telegramUsername })
      .from(s.users)
      .where(eq(s.users.id, auth.userId));
    const available = bot?.status === 'CONNECTED';
    return {
      available,
      botUsername: available ? (bot.username ?? null) : null,
      connected: available && u?.chatId != null,
      username: u?.username ?? null,
    };
  }

  async link(auth: AuthContext): Promise<MeTelegramLink> {
    const bot = await this.row();
    if (bot?.status !== 'CONNECTED' || !bot.username)
      throw AppError.conflict('Admin hali Telegram botni ulamagan');
    const code = randomBytes(12).toString('base64url');
    const expiresAt = new Date(this.now().getTime() + LINK_CODE_TTL_MIN * 60_000);
    // Eski ishlatilmagan kodlar bekor.
    await this.db
      .delete(s.telegramLinkCodes)
      .where(and(eq(s.telegramLinkCodes.userId, auth.userId), isNull(s.telegramLinkCodes.usedAt)));
    await this.db
      .insert(s.telegramLinkCodes)
      .values({ code, purpose: 'USER', userId: auth.userId, expiresAt });
    return {
      url: `https://t.me/${bot.username}?start=${code}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async unlink(auth: AuthContext): Promise<void> {
    await this.db
      .update(s.users)
      .set({ telegramChatId: null, telegramUsername: null })
      .where(eq(s.users.id, auth.userId));
    await this.db.delete(s.telegramChats).where(eq(s.telegramChats.userId, auth.userId));
  }

  /* ================================================================ webhook */

  /** Maxfiy sarlavha tekshiruvi (docs/12 §4): mos kelmasa — 401. */
  async verifySecret(header: string | undefined): Promise<boolean> {
    const bot = await this.row();
    if (!header || !bot?.webhookSecretHash || bot.status === 'DISCONNECTED') return false;
    const a = Buffer.from(sha256Hex(header), 'hex');
    const b = Buffer.from(bot.webhookSecretHash, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  async handleUpdate(update: TgUpdate): Promise<void> {
    const token = await this.token();
    if (!token) return;
    await this.db
      .update(s.telegramBot)
      .set({ lastUpdateAt: this.now() })
      .where(eq(s.telegramBot.id, 1));
    const call = <T = unknown>(method: string, params: Record<string, unknown>) =>
      this.opts.call<T>(token, method, params);
    try {
      if (this.opts.suspended && (await this.opts.suspended())) {
        if (update.message)
          await call('sendMessage', { chat_id: update.message.chat.id, text: BOT.suspended });
        if (update.callback_query)
          await call('answerCallbackQuery', {
            callback_query_id: update.callback_query.id,
            text: BOT.suspended,
            show_alert: true,
          });
        return;
      }
      if (update.message) await this.onMessage(update.message, call);
      else if (update.callback_query) await this.onCallback(update.callback_query, call);
      else if (update.my_chat_member) {
        const st = update.my_chat_member.new_chat_member.status;
        if (st === 'left' || st === 'kicked') await this.detach(update.my_chat_member.chat.id);
      }
    } catch (e) {
      // Telegram qayta yubormasin — xato logga, javob 200.
      const msg = e instanceof Error ? e.message : String(e);
      this.log('Telegram webhook xatosi', { error: msg });
      await this.db
        .update(s.telegramBot)
        .set({ lastError: msg.slice(0, 255) })
        .where(eq(s.telegramBot.id, 1));
    }
  }

  private async detach(chatId: number) {
    await this.db
      .update(s.users)
      .set({ telegramChatId: null })
      .where(eq(s.users.telegramChatId, chatId));
    await this.db
      .update(s.telegramChats)
      .set({ isActive: false })
      .where(eq(s.telegramChats.chatId, chatId));
  }

  private async userByTelegram(tgUserId: number): Promise<LinkedUser | null> {
    const [u] = await this.db
      .select({
        id: s.users.id,
        publicId: s.users.publicId,
        role: s.users.role,
        fullName: s.users.fullName,
        locale: s.users.locale,
        isActive: s.users.isActive,
      })
      .from(s.users)
      .where(and(eq(s.users.telegramChatId, tgUserId), isNull(s.users.deletedAt)))
      .limit(1);
    return u?.isActive ? u : null;
  }

  private authOf(u: LinkedUser): AuthContext {
    return { userId: u.id, publicId: u.publicId, role: u.role, mustChangePassword: false };
  }

  private async onMessage(
    msg: TgMessage,
    call: <T = unknown>(m: string, p: Record<string, unknown>) => Promise<T>,
  ): Promise<void> {
    const cmd = msg.text ? parseCommand(msg.text) : null;
    if (!cmd) return;
    const chat = msg.chat;
    const reply = (text: string, extra: Record<string, unknown> = {}) =>
      call('sendMessage', { chat_id: chat.id, text, parse_mode: 'HTML', ...extra });

    if (chat.type === 'group' || chat.type === 'supergroup') {
      if (cmd.cmd !== 'ulash') return;
      const code = cmd.arg.toUpperCase();
      if (!GROUP_CODE_RE.test(code)) {
        await reply(esc(BOT.codeExpired));
        return;
      }
      const purpose = await this.useCode(code, null);
      if (!purpose || purpose.purpose === 'USER') {
        await reply(esc(BOT.codeExpired));
        return;
      }
      const values = {
        type: chat.type === 'group' ? ('GROUP' as const) : ('SUPERGROUP' as const),
        title: (chat.title ?? '').slice(0, 128),
        purpose: purpose.purpose,
        userId: null,
        isActive: true,
        linkedAt: this.now(),
      };
      await this.db
        .insert(s.telegramChats)
        .values({ chatId: chat.id, ...values })
        .onDuplicateKeyUpdate({ set: values });
      {
        await reply(esc(BOT.groupLinked(chat.title ?? purpose.purpose)));
        return;
      }
    }
    if (chat.type !== 'private') return;

    if (cmd.cmd === 'start' && cmd.arg) {
      const linked = await this.useCode(cmd.arg, msg.from?.username ?? null, chat.id);
      if (!linked?.userId) {
        await reply(esc(BOT.codeExpired));
        return;
      }
      const u = await this.userByTelegram(chat.id);
      if (!u) {
        await reply(esc(BOT.codeExpired));
        return;
      }
      const cmds = [...DEFAULT_COMMANDS, ...(ROLE_COMMANDS[u.role] ?? [])];
      await call('setMyCommands', {
        commands: cmds,
        scope: { type: 'chat', chat_id: chat.id },
      }).catch(() => null);
      {
        await reply(esc(BOT.linked(u.locale, u.fullName)), this.appButton(u));
        return;
      }
    }

    const u = await this.userByTelegram(chat.id);
    if (!u) {
      await reply(esc(BOT.notLinked));
      return;
    }
    const l = u.locale;
    switch (cmd.cmd) {
      case 'start': {
        await reply(esc(BOT.start(l, u.fullName)), this.appButton(u));
        return;
      }
      case 'ilova': {
        await reply(esc(appForRole(u.role).name), this.appButton(u));
        return;
      }
      case 'til': {
        await reply(esc(BOT.language(l)), {
          reply_markup: {
            inline_keyboard: [
              [
                { text: "O'zbekcha", callback_data: 'l:uz' },
                { text: 'Ўзбекча', callback_data: 'l:uz-Cyrl' },
                { text: 'Русский', callback_data: 'l:ru' },
              ],
            ],
          },
        });
        return;
      }
      case 'bugun':
        if (u.role !== 'ADMIN' && u.role !== 'MANAGER') break;
        {
          await reply(await dailyAdminText(this.db, this.now()));
          return;
        }
      case 'navbat':
        if (u.role !== 'WAREHOUSE' && u.role !== 'ADMIN' && u.role !== 'MANAGER') break;
        {
          await reply(await warehouseQueueText(this.db));
          return;
        }
      case 'kassa': {
        if (u.role !== 'COURIER') break;
        const cash = await courierCash(this.db, this.authOf(u), undefined, this.now());
        {
          await reply(
            `<b>Kassa · ${cash.date}</b>\nJami naqd: ${money(cash.total, l)}\nQo'lda: ${money(cash.onHand, l)}\nBuyurtmalar: ${String(cash.orders.length)}`,
          );
          return;
        }
      }
      case 'buyurtmalar': {
        if (u.role !== 'AGENT') break;
        {
          await reply(await this.agentOrdersText(u));
          return;
        }
      }
      case 'balans':
      case 'qayta': {
        await reply(esc(BOT.soon(l)), this.appButton(u));
        return;
      }
      default:
        break;
    }
    await reply(esc(BOT.unknown(l)));
  }

  private appButton(u: LinkedUser) {
    return {
      reply_markup: {
        inline_keyboard: [
          [{ text: BOT.openApp(u.locale), url: `${publicAppUrl()}${appForRole(u.role).base}` }],
        ],
      },
    };
  }

  private async agentOrdersText(u: LinkedUser): Promise<string> {
    const rows = await this.db
      .select({
        number: s.orders.number,
        status: s.orders.status,
        total: s.orders.total,
        shop: s.shops.name,
      })
      .from(s.orders)
      .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
      .where(
        and(
          eq(s.orders.agentId, u.id),
          inArray(s.orders.status, [
            'NEW',
            'CONFIRMED',
            'PICKING',
            'PICK_ISSUE',
            'READY',
            'ASSIGNED',
            'ACCEPTED',
            'ON_THE_WAY',
            'FAILED',
          ]),
          isNull(s.orders.deletedAt),
        ),
      )
      .limit(20);
    if (rows.length === 0) return esc(BOT.empty(u.locale));
    return [
      '<b>Faol buyurtmalar</b>',
      ...rows.map(
        (r) =>
          `${esc(r.number)} · ${esc(r.shop)} · ${ORDER_STATUS_META[r.status].label} · ${money(r.total, u.locale)}`,
      ),
    ].join('\n');
  }

  /**
   * Kodni bir marta ishlatadi. Shaxsiy (`USER`) kod — hisob shu chatga bog'lanadi
   * (bu Telegram hisobi avval boshqa xodimga bog'langan bo'lsa — undan uziladi).
   */
  private async useCode(
    code: string,
    username: string | null,
    privateChatId?: number,
  ): Promise<{ purpose: TelegramChatPurpose; userId: number | null } | null> {
    if (!/^[\w-]{4,24}$/.test(code)) return null;
    const now = this.now();
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(s.telegramLinkCodes)
        .where(
          and(
            eq(s.telegramLinkCodes.code, code),
            isNull(s.telegramLinkCodes.usedAt),
            gt(s.telegramLinkCodes.expiresAt, now),
          ),
        )
        .for('update')
        .limit(1);
      if (!row) return null;
      if (row.purpose === 'USER' && (row.userId === null || privateChatId === undefined))
        return null;
      await tx
        .update(s.telegramLinkCodes)
        .set({ usedAt: now })
        .where(eq(s.telegramLinkCodes.code, code));
      if (row.purpose === 'USER' && row.userId !== null && privateChatId !== undefined) {
        await tx
          .update(s.users)
          .set({ telegramChatId: null, telegramUsername: null })
          .where(eq(s.users.telegramChatId, privateChatId));
        await tx
          .update(s.users)
          .set({ telegramChatId: privateChatId, telegramUsername: username?.slice(0, 64) ?? null })
          .where(eq(s.users.id, row.userId));
        const values = {
          type: 'PRIVATE' as const,
          title: username,
          purpose: 'USER' as const,
          userId: row.userId,
          isActive: true,
          linkedAt: now,
        };
        await tx
          .insert(s.telegramChats)
          .values({ chatId: privateChatId, ...values })
          .onDuplicateKeyUpdate({ set: values });
      }
      return { purpose: row.purpose, userId: row.userId };
    });
  }

  /* ---------------------------------------------------------------- inline tugmalar */

  private async onCallback(
    q: TgCallbackQuery,
    call: <T = unknown>(m: string, p: Record<string, unknown>) => Promise<T>,
  ): Promise<void> {
    const answer = (text: string, alert = false) =>
      call('answerCallbackQuery', { callback_query_id: q.id, text, show_alert: alert });
    const data = q.data ?? '';
    const user = await this.userByTelegram(q.from.id);
    if (!user) {
      await answer(BOT.noAccess, true);
      return;
    }

    if (data.startsWith('l:')) {
      const loc = data.slice(2);
      const locale = LOCALES.find((x) => x === loc);
      if (!locale) {
        await answer(BOT.noAccess);
        return;
      }
      await this.db.update(s.users).set({ locale }).where(eq(s.users.id, user.id));
      {
        await answer(BOT.languageSet(locale));
        return;
      }
    }

    const cb = parseOrderCallback(data);
    if (!cb) {
      await answer(BOT.noAccess);
      return;
    }
    const isAdmin = user.role === 'ADMIN' || user.role === 'MANAGER';
    const kind = cb.action === ORDER_ACTIONS.accept ? 'COURIER_ASSIGNED' : 'ORDER_NEW';
    // Ruxsat: tasdiqlash/rad — faqat ADMIN/MANAGER; qabul — faqat kuryer (o'ziniki — findOrder).
    if (kind === 'ORDER_NEW' && !isAdmin) {
      await answer(BOT.noAccess, true);
      return;
    }
    if (kind === 'COURIER_ASSIGNED' && user.role !== 'COURIER') {
      await answer(BOT.noAccess, true);
      return;
    }

    const [action] = await this.db
      .select({ a: s.telegramActions, publicId: s.orders.publicId, orderId: s.orders.id })
      .from(s.telegramActions)
      .innerJoin(s.orders, eq(s.orders.id, s.telegramActions.orderId))
      .where(and(eq(s.telegramActions.nonce, cb.nonce), eq(s.telegramActions.kind, kind)))
      .limit(1);
    if (action?.publicId !== cb.orderId) {
      await answer(BOT.noAccess, true);
      return;
    }
    const msg = q.message;
    const original = msg ? await this.originalText(msg) : '';
    const finish = async (result: string) => {
      if (!msg) return;
      await call('editMessageText', {
        chat_id: msg.chat.id,
        message_id: msg.message_id,
        text: `${original}\n\n<b>${esc(result)}</b>`,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: BOT.openApp(user.locale),
                url: `${publicAppUrl()}${orderPath(user.role, cb.orderId)}`,
              },
            ],
          ],
        },
      }).catch(() => null);
    };
    if (action.a.usedAt) {
      const result = action.a.result ?? '';
      await finish(result);
      {
        await answer(BOT.alreadyDone(result), true);
        return;
      }
    }

    // Rad etish: avval sabab tanlanadi (nonce hali ishlatilmaydi).
    if (cb.action === ORDER_ACTIONS.reject || cb.action === ORDER_ACTIONS.back) {
      if (!msg) {
        await answer(BOT.noAccess);
        return;
      }
      const keyboard: InlineKeyboard =
        cb.action === ORDER_ACTIONS.reject
          ? {
              inline_keyboard: [
                ...BOT_REJECT_REASONS.map((r, i) => [
                  {
                    text: r,
                    callback_data: encodeOrderCallback({
                      orderId: cb.orderId,
                      action: `r${String(i)}`,
                      nonce: cb.nonce,
                    }),
                  },
                ]),
                [
                  {
                    text: '← Orqaga',
                    callback_data: encodeOrderCallback({
                      orderId: cb.orderId,
                      action: ORDER_ACTIONS.back,
                      nonce: cb.nonce,
                    }),
                  },
                ],
              ],
            }
          : await this.adminKeyboardFor(action.orderId, cb.orderId, cb.nonce);
      await call('editMessageReplyMarkup', {
        chat_id: msg.chat.id,
        message_id: msg.message_id,
        reply_markup: keyboard,
      }).catch(() => null);
      {
        await answer(cb.action === ORDER_ACTIONS.reject ? BOT.chooseReason : '');
        return;
      }
    }

    // Bir martalik: faqat bitta bosish o'tadi (guruhdagi boshqalar — "allaqachon").
    const [claim] = await this.db
      .update(s.telegramActions)
      .set({ usedAt: this.now(), usedBy: user.id })
      .where(and(eq(s.telegramActions.nonce, cb.nonce), isNull(s.telegramActions.usedAt)));
    if (claim.affectedRows !== 1) {
      const [again] = await this.db
        .select({ result: s.telegramActions.result })
        .from(s.telegramActions)
        .where(eq(s.telegramActions.nonce, cb.nonce));
      {
        await answer(BOT.alreadyDone(again?.result ?? ''), true);
        return;
      }
    }

    const auth = this.authOf(user);
    const at = hhmm(this.now());
    let to: 'CONFIRMED' | 'REJECTED' | 'ACCEPTED' | 'ON_THE_WAY';
    let note: string | undefined;
    if (cb.action === ORDER_ACTIONS.confirm) to = 'CONFIRMED';
    else if (/^r\d$/.test(cb.action)) {
      to = 'REJECTED';
      note = BOT_REJECT_REASONS[Number(cb.action.slice(1))];
      if (!note) {
        await this.release(cb.nonce, answer);
        return;
      }
    } else {
      to = (await courierConfig(this.db)).acceptIsDeparture ? 'ON_THE_WAY' : 'ACCEPTED';
    }
    try {
      await transitionOrder(this.db, auth, cb.orderId, { to, ...(note ? { note } : {}) });
    } catch (e) {
      await this.db
        .update(s.telegramActions)
        .set({ usedAt: null, usedBy: null })
        .where(eq(s.telegramActions.nonce, cb.nonce));
      const [o] = await this.db
        .select({ status: s.orders.status })
        .from(s.orders)
        .where(eq(s.orders.id, action.orderId));
      const text =
        e instanceof AppError && e.statusCode === 409 && o
          ? BOT.stateChanged(ORDER_STATUS_META[o.status].label)
          : e instanceof AppError
            ? e.message
            : BOT.noAccess;
      {
        await answer(text, true);
        return;
      }
    }
    const result =
      to === 'CONFIRMED'
        ? BOT.confirmed(user.fullName, at)
        : to === 'REJECTED'
          ? BOT.rejected(user.fullName, at, note ?? '')
          : BOT.accepted(user.fullName, at);
    await this.db
      .update(s.telegramActions)
      .set({ result: result.slice(0, 160) })
      .where(eq(s.telegramActions.nonce, cb.nonce));
    await finish(result);
    await answer(result.split('\n')[0] ?? result);
    // Kuryer: qabul qilgach — Yandex yo'nalishi (docs/12 §3).
    if (kind === 'COURIER_ASSIGNED' && msg) {
      const brief = await orderBrief(this.db, action.orderId);
      if (brief)
        await call('sendMessage', {
          chat_id: msg.chat.id,
          text: `<b>${esc(brief.number)}</b> — ${esc(brief.address)}`,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [[{ text: 'Yandex Navigator', url: yandexRoute(brief) }]],
          },
        }).catch(() => null);
    }
  }

  private async release(nonce: string, answer: (t: string, a?: boolean) => Promise<unknown>) {
    await this.db
      .update(s.telegramActions)
      .set({ usedAt: null, usedBy: null })
      .where(eq(s.telegramActions.nonce, nonce));
    await answer(BOT.noAccess, true);
  }

  private async adminKeyboardFor(
    orderId: number,
    publicId: string,
    nonce: string,
  ): Promise<InlineKeyboard> {
    const [o] = await this.db
      .select({ status: s.orders.status })
      .from(s.orders)
      .where(eq(s.orders.id, orderId));
    const rows = [];
    if (o?.status === 'NEW') {
      const row = [];
      row.push({
        text: '✓ Tasdiqlash',
        callback_data: encodeOrderCallback({ orderId: publicId, action: 'c', nonce }),
      });
      row.push({
        text: '✕ Rad etish',
        callback_data: encodeOrderCallback({ orderId: publicId, action: 'r', nonce }),
      });
      rows.push(row);
    }
    rows.push([
      { text: 'Ilovada ochish', url: `${publicAppUrl()}${orderPath('ADMIN', publicId)}` },
    ]);
    return { inline_keyboard: rows };
  }

  /** Yuborilgan xabarning HTML matni (outbox'dan), bo'lmasa — oddiy matn. */
  private async originalText(msg: TgMessage): Promise<string> {
    const [row] = await this.db
      .select({ text: s.telegramOutbox.text })
      .from(s.telegramOutbox)
      .where(
        and(
          eq(s.telegramOutbox.chatId, msg.chat.id),
          eq(s.telegramOutbox.tgMessageId, msg.message_id),
        ),
      )
      .limit(1);
    return row?.text ?? esc(msg.text ?? '');
  }

  /** Bot ulanganmi (tez tekshiruv). */
  async connected(): Promise<boolean> {
    return botConnected(this.db);
  }
}
