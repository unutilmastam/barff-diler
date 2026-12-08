// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/pick-list.svg
import type { IconProps } from '../types';
export function PickList({ size = 24, title, ...props }: IconProps) {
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
      <rect width={14} height={18} x={5} y={3.5} rx={2.5} />
      <path d="M9 3.5V3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v.5M8.5 9.5l1.2 1.2L12 8.4M13.5 9.5H16M8.5 15l1.2 1.2 2.3-2.3M13.5 15H16" />
    </svg>
  );
}
