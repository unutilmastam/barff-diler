import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { V2_SETTING_DEFAULTS } from '@barff/shared';

describe('v2 sozlamalari', () => {
  it('migratsiya (0002) standart qiymatlari shu yerdagi bilan bir xil', () => {
    const sql = readFileSync(
      fileURLToPath(new URL('../../migrations/0002_v2_shops.sql', import.meta.url)),
      'utf8',
    );
    for (const [key, value] of Object.entries(V2_SETTING_DEFAULTS)) {
      expect(sql).toContain(`('${key}', CAST('${JSON.stringify(value)}' AS JSON))`);
    }
  });

  it('standart: admin tasdig‘i majburiy emas, dilerlar barcha magazinlarni ko‘radi', () => {
    expect(V2_SETTING_DEFAULTS.require_admin_confirmation).toBe(false);
    expect(V2_SETTING_DEFAULTS.agent_can_see_all_shops).toBe(true);
    expect(V2_SETTING_DEFAULTS.order_far_from_shop_m).toBe(300);
  });
});
