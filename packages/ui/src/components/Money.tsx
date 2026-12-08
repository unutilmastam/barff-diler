import { formatMoney, formatMoneyShort, type Sum } from '@barff/shared';
import { cn } from '../lib/cn';

export interface MoneyProps {
  value: Sum;
  /** Qisqa ko'rinish: "84,6 mln". To'liq qiymat title'da. */
  short?: boolean;
  /** "so'm" qo'shimchasi (faqat to'liq ko'rinishda). */
  suffix?: boolean;
  className?: string;
}

/** Pul summasi: "1 250 000 so'm" (tabular raqamlar, qatorga bo'linmaydi). */
export function Money({ value, short = false, suffix = true, className }: MoneyProps) {
  const full = formatMoney(value);
  return (
    <span
      className={cn('whitespace-nowrap tabular-nums', className)}
      title={short ? full : undefined}
    >
      {short ? formatMoneyShort(value) : formatMoney(value, suffix)}
    </span>
  );
}
