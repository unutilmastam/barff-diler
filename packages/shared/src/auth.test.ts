import { describe, expect, it } from 'vitest';
import { APPS, APP_IDS, appForRole, canUseApp } from './apps';
import {
  changePasswordRequestSchema,
  dealerApplicationRequestSchema,
  loginRequestSchema,
} from './auth';
import { ROLES } from './roles';

describe('auth sxemalari', () => {
  it('login: telefon E.164 ga keltiriladi', () => {
    expect(loginRequestSchema.parse({ phone: '+998 90 123 45 67', password: 'x' })).toEqual({
      phone: '+998901234567',
      password: 'x',
    });
    expect(loginRequestSchema.parse({ phone: '90 123-45-67', password: 'x' }).phone).toBe(
      '+998901234567',
    );
  });

  it("login: noto'g'ri telefon va bo'sh parol", () => {
    expect(loginRequestSchema.safeParse({ phone: '12345', password: 'x' }).success).toBe(false);
    expect(loginRequestSchema.safeParse({ phone: '901234567', password: '' }).success).toBe(false);
  });

  it('parol almashtirish: min 8, eskisidan farqli', () => {
    expect(
      changePasswordRequestSchema.safeParse({ currentPassword: 'a', newPassword: 'short' }).success,
    ).toBe(false);
    expect(
      changePasswordRequestSchema.safeParse({
        currentPassword: 'barff-mock-2026',
        newPassword: 'barff-mock-2026',
      }).success,
    ).toBe(false);
    expect(
      changePasswordRequestSchema.safeParse({
        currentPassword: 'barff-mock-2026',
        newPassword: 'yangi-parol-1',
      }).success,
    ).toBe(true);
  });

  it('diler arizasi', () => {
    const ok = dealerApplicationRequestSchema.safeParse({
      companyName: 'MOCK Savdo',
      contactName: 'Ali',
      phone: '901234567',
      region: 'Surxondaryo',
      district: 'Denov',
    });
    expect(ok.success).toBe(true);
    expect(dealerApplicationRequestSchema.safeParse({ companyName: 'A' }).success).toBe(false);
  });
});

describe('ilovalar va rollar', () => {
  it('har bir rol aynan bitta ilovaga tegishli', () => {
    for (const role of ROLES) {
      const owners = APP_IDS.filter((id) => canUseApp(id, role));
      expect(owners, role).toHaveLength(1);
      expect(appForRole(role).id).toBe(owners[0]);
    }
  });

  it('admin ilovasi: ADMIN, MANAGER, OWNER', () => {
    expect(APPS.admin.roles).toEqual(['ADMIN', 'MANAGER', 'OWNER']);
    expect(canUseApp('kuryer', 'DEALER')).toBe(false);
    expect(appForRole('DEALER').base).toBe('/mijoz/');
  });
});
