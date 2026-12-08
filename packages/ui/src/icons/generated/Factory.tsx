// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/factory.svg
import type { IconProps } from '../types';
export function Factory({ size = 24, title, ...props }: IconProps) {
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
      <path d="M2.5 20.5h19M3.5 20.5V11l5 3v-3l5 3v-3l5 3V4.5H21v16M7 17.5h1.5M11.5 17.5H13M16 17.5h1.5" />
    </svg>
  );
}
