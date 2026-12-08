// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/order-new.svg
import type { IconProps } from '../types';
export function OrderNew({ size = 24, title, ...props }: IconProps) {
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
      <path d="M14.5 2.5H7A2.5 2.5 0 0 0 4.5 5v14A2.5 2.5 0 0 0 7 21.5h10a2.5 2.5 0 0 0 2.5-2.5V7.5Z" />
      <path d="M14.5 2.5v4a1 1 0 0 0 1 1h4M12 11v6M9 14h6" />
    </svg>
  );
}
