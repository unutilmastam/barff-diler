import { type BonusRule, type CatalogProduct, computeBonus } from '@barff/shared';
import { Card, Switch, cn } from '@barff/ui';
import { Gift } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * B75: rasmiylashtirishdagi bonus — har mahsulot uchun "+N blok" (o'sha mahsulotdan, bepul).
 * Agent shu magazinga bermaslikni tanlasa — o'chiradi. Miqdorni server qayta hisoblaydi.
 */
export function BonusBlock({
  rule,
  items,
  products,
  give,
  onGiveChange,
}: {
  rule: BonusRule;
  items: { productId: string; qtyPacks: number }[];
  products: CatalogProduct[];
  give: boolean;
  onGiveChange: (on: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const lines = computeBonus(items, rule);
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
              : t('bonus.needMore', { every: rule.everyPacks })}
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
        </>
      ) : null}
    </Card>
  );
}
