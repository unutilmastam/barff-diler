// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/time-slot.svg
import type { IconProps } from '../types';
export function TimeSlot({ size = 24, title, ...props }: IconProps) {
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
      <circle cx={12} cy={13} r={8} />
      <path d="M12 9v4l2.5 1.5M9.5 2.5h5M18.5 5.5 20 4" />
    </svg>
  );
}
