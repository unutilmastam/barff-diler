// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/payment-paid.svg
import type { IconProps } from '../types';
export function PaymentPaid({ size = 24, title, ...props }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.75}
      viewBox="0 0 24 24"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
      {...props}
    >
      {title ? <title>{title}</title> : null}
      <rect width={19} height={14} x={2.5} y={5} rx={2.5} />
      <path d="M2.5 9.5h19M9 14.5l2 2 4-4" />
    </svg>
  );
}
