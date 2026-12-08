import { Button, type ButtonProps } from '../components/Button';
import { Icon } from '../icons';
import { openNavigation, type LatLon, type NavProvider } from './navigation';

export interface NavigateButtonProps extends Omit<ButtonProps, 'onClick'> {
  to: LatLon;
  provider?: NavProvider;
  /** Navigatsiya ochilishidan oldin (masalan "Qabul qildi" holatini yuborish). */
  onBeforeNavigate?: () => void;
}

/** Yandex Navigator / Yandex Maps / Google Maps'da marshrut ochadi (docs/01 §7). */
export function NavigateButton({
  to,
  provider = 'navigator',
  onBeforeNavigate,
  children = 'Yo‘lni ko‘rsatish',
  ...props
}: NavigateButtonProps) {
  return (
    <Button
      iconLeft={<Icon.RouteNavigate size={20} />}
      onClick={() => {
        onBeforeNavigate?.();
        openNavigation(to, provider);
      }}
      {...props}
    >
      {children}
    </Button>
  );
}
