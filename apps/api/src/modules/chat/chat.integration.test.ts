import {
  authTokenResponseSchema,
  chatMessageListSchema,
  chatMessageSchema,
  chatThreadListSchema,
  dmThreadKey,
  staffDirectorySchema,
} from '@barff/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_STAFF } from '../../db/seed-data';

const url = process.env.TEST_DATABASE_URL;
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';

describe.skipIf(!url)('B54: ichki chat (MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  const tok: Record<string, string> = {};

  const as = (
    token: string,
    method: 'GET' | 'POST',
    path: string,
    payload?: Record<string, unknown>,
  ) =>
    app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { authorization: `Bearer ${token}` },
      ...(payload ? { payload } : {}),
    });

  const tokenOf = async (key: string) => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone: phone(key), password: DEFAULT_SEED_PASSWORD },
    });
    expect(res.statusCode, res.body).toBe(200);
    return authTokenResponseSchema.parse(res.json()).accessToken;
  };

  const threadsOf = async (key: string) => {
    const res = await as(tok[key] ?? '', 'GET', '/chat/threads');
    expect(res.statusCode, res.body).toBe(200);
    return chatThreadListSchema.parse(res.json());
  };

  const send = async (key: string, thread: string, body: string) => {
    const res = await as(tok[key] ?? '', 'POST', '/chat/messages', { thread, body });
    expect(res.statusCode, res.body).toBe(201);
    return chatMessageSchema.parse(res.json());
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test' }),
      database: createDatabase(url ?? ''),
    });
    await app.ready();
    for (const k of ['admin', 'warehouse', 'courier1', 'courier2', 'agent1']) {
      tok[k] = await tokenOf(k);
    }
  });

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  it('barchaga: hamma ko‘radi, o‘qilmagan soni, o‘qildi belgisi', async () => {
    const m = await send('admin', 'all', '  Bugun yig‘ilish 18:00 da  ');
    expect(m.body).toBe('Bugun yig‘ilish 18:00 da');
    expect(m.mine).toBe(true);

    const adminView = await threadsOf('admin');
    expect(adminView.unread).toBe(0);

    const c = await threadsOf('courier1');
    expect(c.unread).toBe(1);
    const all = c.items.find((t) => t.key === 'all');
    expect(all?.last?.sender.name).toBe('MOCK Admin');
    expect(all?.last?.mine).toBe(false);

    const read = await as(tok.courier1 ?? '', 'POST', '/chat/read', {
      thread: 'all',
      upToId: m.id,
    });
    expect(read.statusCode).toBe(204);
    expect((await threadsOf('courier1')).unread).toBe(0);
    // Orqaga siljimaydi.
    await as(tok.courier1 ?? '', 'POST', '/chat/read', { thread: 'all', upToId: 0 });
    expect((await threadsOf('courier1')).unread).toBe(0);
  });

  it('rolga: faqat shu rol va yozgan kishi ko‘radi', async () => {
    await send('warehouse', 'role:COURIER', 'Mashinalar 9:00 da tayyor bo‘lsin');
    expect((await threadsOf('courier2')).items.some((t) => t.key === 'role:COURIER')).toBe(true);
    expect((await threadsOf('warehouse')).items.some((t) => t.key === 'role:COURIER')).toBe(true);
    expect((await threadsOf('agent1')).items.some((t) => t.key === 'role:COURIER')).toBe(false);
    // Begona rol suhbatni ochsa — bo'sh (yozish mumkin).
    const res = await as(tok.agent1 ?? '', 'GET', '/chat/messages?thread=role%3ACOURIER');
    expect(res.statusCode, res.body).toBe(200);
    expect(chatMessageListSchema.parse(res.json()).items).toHaveLength(0);
  });

  it('shaxsiy: faqat ikki kishi; begona 403', async () => {
    const dir = staffDirectorySchema.parse(
      (await as(tok.admin ?? '', 'GET', '/staff/directory')).json(),
    );
    const id = (name: string) => dir.items.find((i) => i.name === name)?.id ?? '';
    const c1 = dir.items.find((i) => i.role === 'COURIER')?.id ?? '';
    const ag = id('MOCK Agent Jasur');
    const key = dmThreadKey(ag, c1);
    const courierKey = SEED_STAFF.find((u) => u.key === 'courier1')?.fullName ?? '';
    const sender =
      dir.items.find((i) => i.id === c1)?.name === courierKey ? 'courier1' : 'courier2';

    await send('agent1', key, 'Do‘kon yopiq, 10 daqiqada qaytaman');
    const peerView = await threadsOf(sender);
    const dm = peerView.items.find((t) => t.key === key);
    expect(dm?.kind).toBe('user');
    expect(dm?.peer?.name).toBe('MOCK Agent Jasur');
    expect(dm?.unread).toBe(1);

    const list = await as(
      tok[sender] ?? '',
      'GET',
      `/chat/messages?thread=${encodeURIComponent(key)}`,
    );
    expect(list.statusCode).toBe(200);
    const parsed = chatMessageListSchema.parse(list.json());
    expect(parsed.items.map((i) => i.body)).toEqual(['Do‘kon yopiq, 10 daqiqada qaytaman']);
    expect(parsed.thread.peer?.name).toBe('MOCK Agent Jasur');

    const outsider = await as(
      tok.warehouse ?? '',
      'GET',
      `/chat/messages?thread=${encodeURIComponent(key)}`,
    );
    expect(outsider.statusCode).toBe(403);
    expect((await threadsOf('warehouse')).items.some((t) => t.key === key)).toBe(false);
    const post = await as(tok.warehouse ?? '', 'POST', '/chat/messages', {
      thread: key,
      body: 'x',
    });
    expect(post.statusCode).toBe(403);
  });

  it('noto‘g‘ri kalit va bo‘sh xabar — 400', async () => {
    expect(
      (await as(tok.admin ?? '', 'POST', '/chat/messages', { thread: 'role:VENDOR', body: 'x' }))
        .statusCode,
    ).toBe(400);
    expect(
      (await as(tok.admin ?? '', 'POST', '/chat/messages', { thread: 'all', body: '   ' }))
        .statusCode,
    ).toBe(400);
  });

  it('eskilari / yangilari bo‘yicha varaqlash', async () => {
    const a = await send('admin', 'all', '1');
    const b = await send('admin', 'all', '2');
    const after = chatMessageListSchema.parse(
      (await as(tok.agent1 ?? '', 'GET', `/chat/messages?thread=all&after=${String(a.id)}`)).json(),
    );
    expect(after.items.map((i) => i.id)).toEqual([b.id]);
    const before = chatMessageListSchema.parse(
      (
        await as(
          tok.agent1 ?? '',
          'GET',
          `/chat/messages?thread=all&before=${String(b.id)}&limit=1`,
        )
      ).json(),
    );
    expect(before.items.map((i) => i.id)).toEqual([a.id]);
    expect(before.hasMore).toBe(true);
  });
});
