// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/order-timeline.svg
import type { IconProps } from '../types';
export function OrderTimeline({ size = 24, title, ...props }: IconProps) {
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
      <circle cx={6} cy={5} r={2} />
      <circle cx={6} cy={12} r={2} />
      <circle cx={6} cy={19} r={2} />
      <path d="M6 7v3M6 14v3M11 5h9M11 12h7M11 19h5" />
    </svg>
  );
}
