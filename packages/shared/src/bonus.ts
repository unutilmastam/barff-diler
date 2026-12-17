import { z } from 'zod';

/**
 * B75: bonus — "N blok olgan magazinga M blok bepul" (har bir mahsulot o'zidan: 10 blok Olma 1L
 * → +1 blok Olma 1L). Admin qoidani belgilaydi va agentlarga ruxsat beradi/taqiqlaydi
 * (`enabled`). Agent o'z Sozlamalarida yoqadi, rasmiylashtirishda har magazin uchun o'zi hal qiladi.
 * Bonus miqdorini faqat server hisoblaydi (mijoz faqat "berilsinmi" deydi).
 */
/**
 * B81: hisoblash usuli. `product` — har mahsulot o'zidan (10 blok Olma → +1 blok Olma);
 * `order` — buyurtmadagi barcha mahsulot bloklari birga (6 Olma + 4 Anor = 10 → +1 blok,
 * bonus mahsuloti — agent tanlagani yoki eng ko'p olingani).
 */
export const BONUS_SCOPES = ['product', 'order'] as const;
export type BonusScope = (typeof BONUS_SCOPES)[number];

export const bonusRuleSchema = z.object({
  /** Admin ruxsati: false — agentlarda bonus tugmasi ko'rinmaydi, server bonus yozmaydi. */
  enabled: z.boolean(),
  /** Har shuncha blokka… */
  everyPacks: z.number().int().min(1).max(1000),
  /** …shuncha blok bonus. */
  bonusPacks: z.number().int().min(1).max(100),
  /** B81: eski saqlangan qoidalarda yo'q — `product`. */
  scope: z.enum(BONUS_SCOPES).default('product'),
});
export type BonusRule = z.infer<typeof bonusRuleSchema>;

export const BONUS_RULE_DEFAULT: BonusRule = {
  enabled: false,
  everyPacks: 10,
  bonusPacks: 1,
  scope: 'product',
};

/** Bitta mahsulot uchun bonus blok (faqat butun bloklar hisoblanadi, ortiqcha dona — yo'q). */
export function bonusPacksFor(qtyPacks: number, rule: BonusRule): number {
  if (!rule.enabled || qtyPacks <= 0) return 0;
  return Math.floor(qtyPacks / rule.everyPacks) * rule.bonusPacks;
}

/**
 * Savat bo'yicha bonus qatorlari (0 lari tashlanadi).
 * `order` usulida — bitta qator: jami bloklar bo'yicha, `pick` mahsulotiga (savatda bo'lsa),
 * aks holda eng ko'p olingan mahsulotga.
 */
export function computeBonus(
  items: readonly { productId: string; qtyPacks: number }[],
  rule: BonusRule,
  pick?: string,
): { productId: string; packs: number }[] {
  if (!rule.enabled) return [];
  if (rule.scope === 'order') {
    const total = items.reduce((a, i) => a + Math.max(i.qtyPacks, 0), 0);
    const packs = bonusPacksFor(total, rule);
    if (packs <= 0) return [];
    const chosen = items.find((i) => i.productId === pick && i.qtyPacks > 0);
    const top = items.reduce<{ productId: string; qtyPacks: number } | undefined>(
      (best, i) => (best === undefined || i.qtyPacks > best.qtyPacks ? i : best),
      undefined,
    );
    const target = chosen ?? top;
    return target ? [{ productId: target.productId, packs }] : [];
  }
  const out: { productId: string; packs: number }[] = [];
  for (const i of items) {
    const packs = bonusPacksFor(i.qtyPacks, rule);
    if (packs > 0) out.push({ productId: i.productId, packs });
  }
  return out;
}

/** JSON (settings jadvali) → qoida; buzuq bo'lsa standart. */
export function parseBonusRule(v: unknown): BonusRule {
  const r = bonusRuleSchema.safeParse(v);
  return r.success ? r.data : BONUS_RULE_DEFAULT;
}
