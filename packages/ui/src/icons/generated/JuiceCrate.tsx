// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/juice-crate.svg
import type { IconProps } from '../types';
export function JuiceCrate({ size = 24, title, ...props }: IconProps) {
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
      <path d="M3 9.5h18M4 9.5v9A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-9M8.5 13h7M6.5 9.5V6.8q0-.75.6-1.2L8 5V3M10.5 9.5V6.8q0-.75.6-1.2L12 5V3M14.5 9.5V6.8q0-.75.6-1.2L16 5V3" />
    </svg>
  );
}
