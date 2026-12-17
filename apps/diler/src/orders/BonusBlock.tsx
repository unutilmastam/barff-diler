import { type BonusRule, type CatalogProduct, computeBonus } from '@barff/shared';
import { Card, Chip, Switch, cn } from '@barff/ui';
import { Gift } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * B75: rasmiylashtirishdagi bonus — har mahsulot uchun "+N blok" (o'sha mahsulotdan, bepul).
 * B81/B82: "barcha mahsulot birga" — jami bloklar bo'yicha, agent bonus mahsulotini tanlaydi.
 * Ikki qoida alohida yoqiladi, birga ham ishlaydi (qatorlar qo'shiladi).
 * Agent shu magazinga bermaslikni tanlasa — o'chiradi. Miqdorni server qayta hisoblaydi.
 */
export function BonusBlock({
  rule,
  items,
  products,
  give,
  onGiveChange,
  pick,
  onPickChange,
}: {
  rule: BonusRule;
  items: { productId: string; qtyPacks: number }[];
  products: CatalogProduct[];
  give: boolean;
  onGiveChange: (on: boolean) => void;
  /** B81: "barcha mahsulot birga" — bonus qaysi mahsulotdan (bo'lmasa eng ko'p olingani). */
  pick: string | undefined;
  onPickChange: (productId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lines = computeBonus(items, rule, pick);
  // B82: ikki qoida alohida yoqiladi; "barcha mahsulot birga" yoqilgan bo'lsa — tanlov chiplari.
  const together = rule.order.enabled;
  const choices = together ? items.filter((i) => i.qtyPacks > 0) : [];
  const totalPacks = choices.reduce((a, i) => a + i.qtyPacks, 0);
  // B84: ikkalasi yoqilsa kattasi beriladi — tanlov chiplari faqat "birga" qoidasi yutsa.
  const sumOf = (l: { packs: number }[]) => l.reduce((a, x) => a + x.packs, 0);
  const orderOn =
    together &&
    totalPacks >= rule.order.everyPacks &&
    sumOf(computeBonus(items, { ...rule, product: { ...rule.product, enabled: false } })) >
      sumOf(computeBonus(items, { ...rule, order: { ...rule.order, enabled: false } }));
  const target =
    choices.find((c) => c.productId === pick) ??
    choices.reduce<(typeof choices)[number] | undefined>(
      (b, i) => (b === undefined || i.qtyPacks > b.qtyPacks ? i : b),
      undefined,
    );
  const total = lines.reduce((a, l) => a + l.packs, 0);
  const nameOf = (id: string) => {
    const p = products.find((x) => x.id === id);
    if (!p) return id;
    return i18n.language === 'ru' ? p.name.ru : p.name.uz;
  };
  return (
    <Card
      className={cn(
        'flex flex-col gap-3 border-success/40',
        give && total > 0 ? 'bg-success-soft' : '',
      )}
      aria-labelledby="checkout-bonus"
    >
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-success text-on-primary shadow-sm [&_svg]:size-5">
          <Gift aria-hidden className={give && total > 0 ? 'motion-safe:animate-bounce' : ''} />
        </span>
        <span className="min-w-0 flex-1">
          <span id="checkout-bonus" className="block font-heading text-md font-bold">
            {t('bonus.checkoutTitle')}
          </span>
          <span className="block text-sm text-2">
            {total > 0
              ? t('bonus.total', { count: total })
              : t(together ? 'bonus.needMoreOrder' : 'bonus.needMore', {
                  every: together ? rule.order.everyPacks : rule.product.everyPacks,
                })}
          </span>
        </span>
        {total > 0 ? (
          <Switch
            aria-label={t('bonus.giveSwitch')}
            checked={give}
            onCheckedChange={onGiveChange}
          />
        ) : null}
      </label>
      {total > 0 ? (
        <>
          <p className="text-sm font-medium text-1">{t('bonus.giveSwitch')}</p>
          <ul className={cn('flex flex-col gap-1.5', !give && 'opacity-50')}>
            {lines.map((l) => (
              <li
                key={l.productId}
                className="flex items-center justify-between gap-2 rounded-md bg-surface px-3 py-2 text-sm"
              >
                <span className={cn('min-w-0 truncate', !give && 'line-through')}>
                  {nameOf(l.productId)}
                </span>
                <span className="shrink-0 font-bold text-success tabular-nums">
                  {t('bonus.line', { count: l.packs })} · {t('bonus.free')}
                </span>
              </li>
            ))}
          </ul>
          {orderOn && give && choices.length > 1 ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-medium text-1">{t('bonus.pickProduct')}</p>
              <div
                className="flex flex-wrap gap-2"
                role="group"
                aria-label={t('bonus.pickProduct')}
              >
                {choices.map((c) => (
                  <Chip
                    key={c.productId}
                    selected={target?.productId === c.productId}
                    onClick={() => {
                      onPickChange(c.productId);
                    }}
                  >
                    {nameOf(c.productId)}
                  </Chip>
                ))}
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
