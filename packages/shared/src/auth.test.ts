import { describe, expect, it } from 'vitest';
import { APPS, APP_IDS, PORTAL_APPS, appForRole, canUseApp } from './apps';
import { changePasswordRequestSchema, loginRequestSchema } from './auth';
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
});

describe('ilovalar va rollar', () => {
  it('har bir rol aynan bitta ilovaga tegishli', () => {
    for (const role of ROLES) {
      const owners = APP_IDS.filter((id) => canUseApp(id, role));
      expect(owners, role).toHaveLength(1);
      expect(appForRole(role).id).toBe(owners[0]);
    }
  });

  it('admin ilovasi: ADMIN, MANAGER, ACCOUNTANT, OWNER', () => {
    expect(APPS.admin.roles).toEqual(['ADMIN', 'MANAGER', 'ACCOUNTANT', 'OWNER']);
    expect(canUseApp('kuryer', 'AGENT')).toBe(false);
  });

  it('v2: Diler — AGENT (/diler/), SMY — VENDOR (/smy/)', () => {
    expect(appForRole('AGENT').base).toBe('/diler/');
    expect(APPS.diler.name).toBe('BARFF Diler');
    expect(appForRole('VENDOR').base).toBe('/smy/');
    expect(APPS.smy.name).toBe('SMY Control');
  });

  it('portalda 4 ta ilova, SMY yo‘q', () => {
    expect(PORTAL_APPS.map((a) => a.id)).toEqual(['admin', 'diler', 'ombor', 'kuryer']);
  });
});
