// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/route-navigate.svg
import type { IconProps } from '../types';
export function RouteNavigate({ size = 24, title, ...props }: IconProps) {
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
      <circle cx={6} cy={18} r={2.5} />
      <path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h3M18 11s3.5-3.2 3.5-5.6a3.5 3.5 0 0 0-7 0C14.5 7.8 18 11 18 11" />
      <circle cx={18} cy={5.4} r={1} />
    </svg>
  );
}
