import { describe, expect, it } from 'vitest';
import { BCRYPT_COST, hashPassword, verifyPassword } from './service';

describe('B104: parol tekshiruvi (sovuq start tez)', () => {
  it('foydalanuvchi yo‘q — false (soxta xesh bilan ham bcrypt bajariladi)', async () => {
    expect(await verifyPassword('har-qanday', null)).toBe(false);
  });

  it('to‘g‘ri va noto‘g‘ri parol', async () => {
    const h = await hashPassword('Maxfiy123');
    expect(h.startsWith(`$2b$${String(BCRYPT_COST)}$`)).toBe(true);
    expect(await verifyPassword('Maxfiy123', h)).toBe(true);
    expect(await verifyPassword('boshqa', h)).toBe(false);
  });
});
