import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { B10_SETTING_DEFAULTS, V2_SETTING_DEFAULTS } from '@barff/shared';

describe('v2 sozlamalari', () => {
  it('migratsiya (0002) standart qiymatlari shu yerdagi bilan bir xil', () => {
    const sql = readFileSync(
      fileURLToPath(new URL('../../migrations/0002_v2_shops.sql', import.meta.url)),
      'utf8',
    );
    // B43: cheklar keyinroq 0018 da yoqildi — ular shu migratsiyadan tekshiriladi.
    const later = readFileSync(
      fileURLToPath(new URL('../../migrations/0018_b43_receipts_on.sql', import.meta.url)),
      'utf8',
    );
    for (const [key, value] of Object.entries(V2_SETTING_DEFAULTS)) {
      const row = `('${key}', CAST('${JSON.stringify(value)}' AS JSON))`;
      expect(sql.includes(row) || later.includes(row), key).toBe(true);
    }
  });

  it('standart: admin tasdig‘i majburiy emas, dilerlar barcha magazinlarni ko‘radi', () => {
    expect(V2_SETTING_DEFAULTS.require_admin_confirmation).toBe(false);
    expect(V2_SETTING_DEFAULTS.agent_can_see_all_shops).toBe(true);
    expect(V2_SETTING_DEFAULTS.order_far_from_shop_m).toBe(300);
  });
});

describe('B10 sozlamalari', () => {
  it('migratsiya (0006) standart qiymatlari shu yerdagi bilan bir xil', () => {
    const sql = readFileSync(
      fileURLToPath(new URL('../../migrations/0006_b10_orders.sql', import.meta.url)),
      'utf8',
    );
    for (const [key, value] of Object.entries(B10_SETTING_DEFAULTS)) {
      const json = JSON.stringify(value).replaceAll("'", "''");
      expect(sql).toContain(`('${key}', CAST('${json}' AS JSON))`);
    }
  });
});
