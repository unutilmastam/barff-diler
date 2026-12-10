import 'fake-indexeddb/auto';
import { ApiRequestError, cacheSet, type AuthSession } from '@barff/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { enqueue, flushQueue, queueList } from './queue';

interface Call {
  path: string;
  version: string | undefined;
  body: unknown;
}

function fakeSession(fail: (call: Call, n: number) => Error | null) {
  const calls: Call[] = [];
  const session = {
    request: (
      path: string,
      _schema: unknown,
      opts: { headers?: Record<string, string>; body?: unknown; rawBody?: unknown },
    ) => {
      if (path.includes('proof-photos')) return Promise.resolve({ key: 'photo-key' });
      if (path.includes('signature')) return Promise.resolve({ key: 'sig-key' });
      const call = { path, version: opts.headers?.['if-match'], body: opts.body };
      const err = fail(call, calls.length);
      calls.push(call);
      return err ? Promise.reject(err) : Promise.resolve(null);
    },
  } as unknown as AuthSession;
  return { session, calls };
}

const base = { userId: 'u1', orderId: 'O1', number: 'B-1', version: 3 };

describe('kuryer oflayn navbati', () => {
  beforeEach(async () => {
    await cacheSet('kuryer-queue', []);
  });

  it("ketma-ket o'tishlar tartib bilan, versiya +1 bilan yuboriladi", async () => {
    await enqueue({ ...base, body: { to: 'ACCEPTED' } });
    await enqueue({ ...base, body: { to: 'ON_THE_WAY' } });
    await enqueue({
      ...base,
      body: { to: 'DELIVERED' },
      files: { photo: new Blob(['x'], { type: 'image/jpeg' }) },
    });
    const { session, calls } = fakeSession(() => null);
    const r = await flushQueue(session, 'u1');
    expect(r).toEqual({ sent: 3, rejected: [], stopped: false });
    expect(calls.map((c) => c.version)).toEqual(['3', '4', '5']);
    expect(calls[2]?.body).toMatchObject({ to: 'DELIVERED', proofPhotoKey: 'photo-key' });
    expect(await queueList('u1')).toHaveLength(0);
  });

  it("internet yana uzilsa — to'xtaydi, qolganlari navbatda", async () => {
    await enqueue({ ...base, body: { to: 'ACCEPTED' } });
    await enqueue({ ...base, body: { to: 'ON_THE_WAY' } });
    const { session } = fakeSession((_c, n) => (n === 1 ? ApiRequestError.network() : null));
    const r = await flushQueue(session, 'u1');
    expect(r.sent).toBe(1);
    expect(r.stopped).toBe(true);
    const left = await queueList('u1');
    expect(left).toHaveLength(1);
    expect(left[0]?.version).toBe(4);
  });

  it('server rad etsa — yozuv olib tashlanadi va xabar qaytadi', async () => {
    await enqueue({ ...base, body: { to: 'ACCEPTED' } });
    const { session } = fakeSession(
      () => new ApiRequestError(409, 'VERSION_CONFLICT', "Buyurtma o'zgargan"),
    );
    const r = await flushQueue(session, 'u1');
    expect(r.rejected).toEqual([{ number: 'B-1', message: "Buyurtma o'zgargan" }]);
    expect(await queueList('u1')).toHaveLength(0);
  });

  it('boshqa foydalanuvchining yozuvlari yuborilmaydi', async () => {
    await enqueue({ ...base, userId: 'u2', body: { to: 'ACCEPTED' } });
    const { session, calls } = fakeSession(() => null);
    await flushQueue(session, 'u1');
    expect(calls).toHaveLength(0);
    expect(await queueList('u2')).toHaveLength(1);
  });
});
