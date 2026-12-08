// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/credit-debt.svg
import type { IconProps } from '../types';
export function CreditDebt({ size = 24, title, ...props }: IconProps) {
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
      <path d="M4 3.5h16v17l-2.7-1.6-2.6 1.6-2.7-1.6-2.7 1.6-2.6-1.6L4 20.5ZM8 8.5h8M8 12h5M14.5 15.5H16" />
    </svg>
  );
}
