// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/stock-level.svg
import type { IconProps } from '../types';
export function StockLevel({ size = 24, title, ...props }: IconProps) {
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
      <path d="M3.5 20.5h17" />
      <rect width={3.5} height={8.5} x={5} y={12} rx={1} />
      <rect width={3.5} height={13} x={10.25} y={7.5} rx={1} />
      <rect width={3.5} height={17} x={15.5} y={3.5} rx={1} />
    </svg>
  );
}
