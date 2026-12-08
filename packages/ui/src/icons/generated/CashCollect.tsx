// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/cash-collect.svg
import type { IconProps } from '../types';
export function CashCollect({ size = 24, title, ...props }: IconProps) {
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
      <rect width={19} height={12} x={2.5} y={6} rx={2.5} />
      <circle cx={12} cy={12} r={2.6} />
      <path d="M6 9.5v.01M18 14.5v.01" />
    </svg>
  );
}
