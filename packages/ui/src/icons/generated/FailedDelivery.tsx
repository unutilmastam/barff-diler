// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/failed-delivery.svg
import type { IconProps } from '../types';
export function FailedDelivery({ size = 24, title, ...props }: IconProps) {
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
      <path d="M2.5 6.5A1.5 1.5 0 0 1 4 5h9.5v11.5h-11ZM13.5 9h4l3.5 4.5v3h-7.5" />
      <circle cx={7} cy={17.5} r={2} />
      <circle cx={17} cy={17.5} r={2} />
      <path d="m6 8 4 4M10 8l-4 4" />
    </svg>
  );
}
