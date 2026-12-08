import { ComingSoonPage } from '@barff/core';
import { useTranslation } from 'react-i18next';

/** Savat va rasmiylashtirish — B07 (ROADMAP). Hozircha katalog paneli shu yerga olib keladi. */
export function CartPage() {
  const { t } = useTranslation();
  return <ComingSoonPage title={t('cart.title')} />;
}
