// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/signature.svg
import type { IconProps } from '../types';
export function Signature({ size = 24, title, ...props }: IconProps) {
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
      <path d="M3 18.5c2.5 0 3.5-8 5.5-8s.5 6 2.5 6 2-3.5 3.5-3.5 1 2 3 2M3 21.5h18" />
      <path d="m15.5 4.5 3 3L12 14l-3.4.4L9 11Z" />
    </svg>
  );
}
