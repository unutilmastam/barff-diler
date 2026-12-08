// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/courier.svg
import type { IconProps } from '../types';
export function Courier({ size = 24, title, ...props }: IconProps) {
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
      <circle cx={12} cy={6} r={3} />
      <path d="M6 21v-2.5a5.5 5.5 0 0 1 5.5-5.5h1a5.5 5.5 0 0 1 5.5 5.5V21" />
      <path d="m9.5 13 2.5 4 2.5-4" />
    </svg>
  );
}
