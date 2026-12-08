// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/warehouse.svg
import type { IconProps } from '../types';
export function Warehouse({ size = 24, title, ...props }: IconProps) {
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
      <path d="M2.5 9 12 3.5 21.5 9" />
      <path d="M4.5 8v12.5h15V8" />
      <path d="M8 20.5v-7h8v7M8 16.5h8" />
    </svg>
  );
}
