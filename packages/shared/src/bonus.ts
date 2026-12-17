import { z } from 'zod';

/**
 * B75: bonus — "N blok olgan magazinga M blok bepul" (har bir mahsulot o'zidan: 10 blok Olma 1L
 * → +1 blok Olma 1L). Admin qoidani belgilaydi va agentlarga ruxsat beradi/taqiqlaydi
 * (`enabled`). Agent o'z Sozlamalarida yoqadi, rasmiylashtirishda har magazin uchun o'zi hal qiladi.
 * Bonus miqdorini faqat server hisoblaydi (mijoz faqat "berilsinmi" deydi).
 */
export const bonusRuleSchema = z.object({
  /** Admin ruxsati: false — agentlarda bonus tugmasi ko'rinmaydi, server bonus yozmaydi. */
  enabled: z.boolean(),
  /** Har shuncha blokka… */
  everyPacks: z.number().int().min(1).max(1000),
  /** …shuncha blok bonus. */
  bonusPacks: z.number().int().min(1).max(100),
});
export type BonusRule = z.infer<typeof bonusRuleSchema>;

export const BONUS_RULE_DEFAULT: BonusRule = { enabled: false, everyPacks: 10, bonusPacks: 1 };

/** Bitta mahsulot uchun bonus blok (faqat butun bloklar hisoblanadi, ortiqcha dona — yo'q). */
export function bonusPacksFor(qtyPacks: number, rule: BonusRule): number {
  if (!rule.enabled || qtyPacks <= 0) return 0;
  return Math.floor(qtyPacks / rule.everyPacks) * rule.bonusPacks;
}

/** Savat bo'yicha bonus qatorlari (kiritilgan tartibda, 0 lari tashlanadi). */
export function computeBonus(
  items: readonly { productId: string; qtyPacks: number }[],
  rule: BonusRule,
): { productId: string; packs: number }[] {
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
