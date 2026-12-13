import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { SecretBox } from '../../lib/secret-box';
import { loadOrCreateVapid, VAPID_SETTINGS_KEY } from './vapid-store';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('VAPID kalitlari bazada (#131)', () => {
  let database: Database;
  const box = new SecretBox('test-vapid-box-key');

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await database.db.delete(s.settings).where(eq(s.settings.key, VAPID_SETTINGS_KEY));
  });
  afterAll(async () => {
    await database.db.delete(s.settings).where(eq(s.settings.key, VAPID_SETTINGS_KEY));
    await database.close();
  });

  it('birinchi marta yaratadi, keyin o‘shani qaytaradi; yopiq kalit ochiq saqlanmaydi', async () => {
    const a = await loadOrCreateVapid(database.db, box);
    expect(a.publicKey).toMatch(/^[\w-]{87}$/);
    const b = await loadOrCreateVapid(database.db, box);
    expect(b).toEqual(a);
    const [row] = await database.db
      .select()
      .from(s.settings)
      .where(eq(s.settings.key, VAPID_SETTINGS_KEY));
    expect(JSON.stringify(row?.value)).not.toContain(a.privateKey);
  });

  it('shifr kaliti almashsa — yangi juftlik yaratiladi', async () => {
    const a = await loadOrCreateVapid(database.db, box);
    const b = await loadOrCreateVapid(database.db, new SecretBox('boshqa-kalit'));
    expect(b.publicKey).not.toBe(a.publicKey);
  });
});
