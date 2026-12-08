// AVTOMATIK YARATILGAN — tahrirlamang. Manba: design/icons/map-pin-store.svg
import type { IconProps } from '../types';
export function MapPinStore({ size = 24, title, ...props }: IconProps) {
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
      <path d="M12 21.5S5 15.4 5 9.9a7 7 0 0 1 14 0c0 5.5-7 11.6-7 11.6M8.8 8.5h6.4" />
      <path d="m9.3 8.5.6-2h4.2l.6 2M9.3 8.5V12h5.4V8.5" />
    </svg>
  );
}
