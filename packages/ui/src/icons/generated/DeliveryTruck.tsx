// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/delivery-truck.svg
import type { IconProps } from '../types';
export function DeliveryTruck({ size = 24, title, ...props }: IconProps) {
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
      <path d="M2.5 6.5A1.5 1.5 0 0 1 4 5h9.5v11.5h-11ZM13.5 9h4.1c.5 0 1 .3 1.3.7l2.2 3.1c.2.3.4.7.4 1.1v2.6h-8" />
      <circle cx={7} cy={17.5} r={2} />
      <circle cx={17} cy={17.5} r={2} />
      <path d="M6 9.5h4M5 12.5h3" />
    </svg>
  );
}
