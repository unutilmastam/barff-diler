// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/order-ready.svg
import type { IconProps } from '../types';
export function OrderReady({ size = 24, title, ...props }: IconProps) {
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
      <path d="M3.5 8 12 3.5 20.5 8v8L12 20.5 3.5 16Z" />
      <path d="m3.5 8 8.5 4.5L20.5 8M12 12.5v8" />
      <path strokeWidth={2} d="m14.8 15.8 1.6 1.6 3.4-3.4" />
    </svg>
  );
}
