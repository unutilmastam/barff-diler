import {
  type ChatMessage,
  type ChatMessageList,
  type ChatPerson,
  type ChatRole,
  type ChatThread,
  type ChatThreadList,
  type chatMessagesQuerySchema,
  CHAT_ROLES,
  parseChatThread,
} from '@barff/shared';
import { and, asc, count, desc, eq, gt, inArray, like, lt, ne, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import type { AuthContext } from '../../plugins/auth';

/** B54: ichki chat — barchaga, rolga yoki bitta xodimga. */

type ThreadHead = Omit<ChatThread, 'last' | 'unread'>;

function isChatRole(role: string): role is ChatRole {
  return (CHAT_ROLES as readonly string[]).includes(role);
}

function parse(key: string) {
  const t = parseChatThread(key);
  if (!t) throw AppError.badRequest("Noto'g'ri suhbat");
  return t;
}

async function people(
  db: Db,
  publicIds: string[],
): Promise<Map<string, ChatPerson & { active: boolean }>> {
  if (!publicIds.length) return new Map();
  const rows = await db
    .select({
      id: s.users.publicId,
      name: s.users.fullName,
      role: s.users.role,
      avatarUrl: s.users.avatarUrl,
      active: s.users.isActive,
    })
    .from(s.users)
    .where(inArray(s.users.publicId, [...new Set(publicIds)]));
  return new Map(rows.map((r) => [r.id, r]));
}

function person(p: ChatPerson): ChatPerson {
  return { id: p.id, name: p.name, role: p.role, avatarUrl: p.avatarUrl };
}

/** Rol suhbatini rol a'zolari va unga yozganlar ko'radi. */
async function hasPostedTo(db: Db, auth: AuthContext, key: string): Promise<boolean> {
  const [row] = await db
    .select({ id: s.chatMessages.id })
    .from(s.chatMessages)
    .where(and(eq(s.chatMessages.senderId, auth.userId), eq(s.chatMessages.threadKey, key)))
    .limit(1);
  return row !== undefined;
}

/**
 * Suhbat sarlavhasi va ruxsat. `read` — xabarlarni ko'rish mumkinmi (rol suhbatiga hali
 * yozmagan begona rol uchun — bo'sh suhbat, lekin yozish mumkin).
 */
async function access(
  db: Db,
  auth: AuthContext,
  key: string,
): Promise<{ head: ThreadHead; read: boolean }> {
  const t = parse(key);
  if (t.kind === 'all') return { head: { key, kind: 'all', role: null, peer: null }, read: true };
  if (t.kind === 'role') {
    const read = auth.role === t.role || (await hasPostedTo(db, auth, key));
    return { head: { key, kind: 'role', role: t.role, peer: null }, read };
  }
  if (t.a !== auth.publicId && t.b !== auth.publicId) throw AppError.forbidden();
  const peerId = t.a === auth.publicId ? t.b : t.a;
  const peer = (await people(db, [peerId])).get(peerId);
  if (!peer || !isChatRole(peer.role)) throw AppError.notFound('Xodim topilmadi');
  return { head: { key, kind: 'user', role: null, peer: person(peer) }, read: true };
}

const sender = {
  id: s.chatMessages.id,
  thread: s.chatMessages.threadKey,
  body: s.chatMessages.body,
  createdAt: s.chatMessages.createdAt,
  senderUserId: s.chatMessages.senderId,
  senderId: s.users.publicId,
  senderName: s.users.fullName,
  senderRole: s.users.role,
  senderAvatar: s.users.avatarUrl,
};

interface Row {
  id: number;
  thread: string;
  body: string;
  createdAt: Date;
  senderUserId: number;
  senderId: string;
  senderName: string;
  senderRole: ChatPerson['role'];
  senderAvatar: string | null;
}

function toDto(auth: AuthContext, r: Row): ChatMessage {
  return {
    id: r.id,
    thread: r.thread,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    sender: { id: r.senderId, name: r.senderName, role: r.senderRole, avatarUrl: r.senderAvatar },
    mine: r.senderUserId === auth.userId,
  };
}

function messages(db: Db) {
  return db
    .select(sender)
    .from(s.chatMessages)
    .innerJoin(s.users, eq(s.users.id, s.chatMessages.senderId));
}

export async function threadMessages(
  db: Db,
  auth: AuthContext,
  q: z.output<typeof chatMessagesQuerySchema>,
): Promise<ChatMessageList> {
  const { head, read } = await access(db, auth, q.thread);
  if (!read) return { items: [], hasMore: false, thread: head };
  const conds = [eq(s.chatMessages.threadKey, q.thread)];
  if (q.before !== undefined) conds.push(lt(s.chatMessages.id, q.before));
  if (q.after !== undefined) {
    conds.push(gt(s.chatMessages.id, q.after));
    const rows = await messages(db)
      .where(and(...conds))
      .orderBy(asc(s.chatMessages.id))
      .limit(q.limit + 1);
    return {
      items: rows.slice(0, q.limit).map((r) => toDto(auth, r)),
      hasMore: rows.length > q.limit,
      thread: head,
    };
  }
  const rows = await messages(db)
    .where(and(...conds))
    .orderBy(desc(s.chatMessages.id))
    .limit(q.limit + 1);
  return {
    items: rows
      .slice(0, q.limit)
      .reverse()
      .map((r) => toDto(auth, r)),
    hasMore: rows.length > q.limit,
    thread: head,
  };
}

export async function sendMessage(
  db: Db,
  auth: AuthContext,
  input: { thread: string; body: string },
): Promise<ChatMessage> {
  if (!isChatRole(auth.role)) throw AppError.forbidden();
  const t = parse(input.thread);
  if (t.kind === 'user') {
    const { head } = await access(db, auth, input.thread);
    const peer = head.peer ? (await people(db, [head.peer.id])).get(head.peer.id) : undefined;
    if (!peer?.active) throw AppError.badRequest('Xodim faol emas');
  }
  const [res] = await db
    .insert(s.chatMessages)
    .values({ threadKey: input.thread, senderId: auth.userId, body: input.body })
    .$returningId();
  if (!res) throw new Error('chat insert failed');
  await markRead(db, auth, input.thread, res.id);
  const [row] = await messages(db).where(eq(s.chatMessages.id, res.id)).limit(1);
  if (!row) throw new Error('chat message missing');
  return toDto(auth, row);
}

/** O'qildi belgisi — faqat oldinga siljiydi. */
export async function markRead(
  db: Db,
  auth: AuthContext,
  thread: string,
  upToId: number,
): Promise<void> {
  parse(thread);
  await db
    .insert(s.chatReads)
    .values({ userId: auth.userId, threadKey: thread, lastReadId: upToId })
    .onDuplicateKeyUpdate({
      set: {
        lastReadId: sql`GREATEST(${s.chatReads.lastReadId}, VALUES(${s.chatReads.lastReadId}))`,
      },
    });
}

/** Xodim ko'radigan suhbatlar: oxirgi xabar va o'qilmaganlar soni bilan. */
export async function threads(db: Db, auth: AuthContext): Promise<ChatThreadList> {
  const visible = or(
    eq(s.chatMessages.threadKey, 'all'),
    eq(s.chatMessages.threadKey, `role:${auth.role}`),
    like(s.chatMessages.threadKey, `dm:%${auth.publicId}%`),
    eq(s.chatMessages.senderId, auth.userId),
  );
  const heads = await db
    .select({
      key: s.chatMessages.threadKey,
      lastId: sql<number | string>`MAX(${s.chatMessages.id})`,
    })
    .from(s.chatMessages)
    .where(visible)
    .groupBy(s.chatMessages.threadKey);
  // dm kalitida publicId qism sifatida uchrashi mumkin — aniq tekshiruv.
  const keys = heads
    .map((h) => ({ key: h.key, lastId: Number(h.lastId), t: parseChatThread(h.key) }))
    .filter(
      (h) =>
        h.t !== null && (h.t.kind !== 'user' || h.t.a === auth.publicId || h.t.b === auth.publicId),
    );
  if (!keys.length) return { items: [], unread: 0 };

  const [lastRows, unreadRows] = await Promise.all([
    messages(db).where(
      inArray(
        s.chatMessages.id,
        keys.map((k) => k.lastId),
      ),
    ),
    db
      .select({ key: s.chatMessages.threadKey, n: count() })
      .from(s.chatMessages)
      .leftJoin(
        s.chatReads,
        and(
          eq(s.chatReads.userId, auth.userId),
          eq(s.chatReads.threadKey, s.chatMessages.threadKey),
        ),
      )
      .where(
        and(
          inArray(
            s.chatMessages.threadKey,
            keys.map((k) => k.key),
          ),
          ne(s.chatMessages.senderId, auth.userId),
          gt(s.chatMessages.id, sql`COALESCE(${s.chatReads.lastReadId}, 0)`),
        ),
      )
      .groupBy(s.chatMessages.threadKey),
  ]);
  const lastBy = new Map(lastRows.map((r) => [r.thread, toDto(auth, r)]));
  const unreadBy = new Map(unreadRows.map((r) => [r.key, r.n]));
  const peerIds = keys.flatMap((k) =>
    k.t?.kind === 'user' ? [k.t.a === auth.publicId ? k.t.b : k.t.a] : [],
  );
  const peers = await people(db, peerIds);

  const items: ChatThread[] = [];
  for (const k of keys) {
    const t = k.t;
    if (!t) continue;
    let head: ThreadHead;
    if (t.kind === 'all') head = { key: k.key, kind: 'all', role: null, peer: null };
    else if (t.kind === 'role') head = { key: k.key, kind: 'role', role: t.role, peer: null };
    else {
      const peer = peers.get(t.a === auth.publicId ? t.b : t.a);
      if (!peer) continue;
      head = { key: k.key, kind: 'user', role: null, peer: person(peer) };
    }
    items.push({ ...head, last: lastBy.get(k.key) ?? null, unread: unreadBy.get(k.key) ?? 0 });
  }
  items.sort((a, b) => (b.last?.id ?? 0) - (a.last?.id ?? 0));
  return { items, unread: items.reduce((n, i) => n + i.unread, 0) };
}
