import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '../lib/cn';
import { Spinner } from './Spinner';
import { accentTile, statusSolidClass, tileToneClass } from './tones';
import type { StatusTone } from '@barff/shared';

export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg';

export const buttonVariantClass: Record<ButtonVariant, string> = {
  // Yonib turgan 3D tugma: yorqin yashil gradient, ichki aks, yashil nur; bosilganda "botadi".
  primary:
    'border-transparent bg-primary bg-grad-primary text-on-primary shadow-primary text-shadow-tile ' +
    'hover:-translate-y-px hover:brightness-[1.05] active:translate-y-0 active:brightness-95 active:shadow-sm',
  // Shaffof shisha tugma.
  secondary:
    'border-glass-border glass-soft bg-surface text-1 shadow-sm hover:-translate-y-px hover:shadow-md active:translate-y-0',
  soft: 'border-primary/30 bg-primary-soft text-primary hover:border-primary/60 hover:glow-neon',
  ghost: 'border-transparent bg-transparent text-2 hover:bg-surface-2 hover:text-1',
  danger: 'border-transparent bg-danger-soft text-danger hover:brightness-95',
  success:
    'border-transparent bg-success bg-grad-green text-fg-inverse shadow-glow-green hover:brightness-[1.06]',
};

const sizeClass: Record<ButtonSize, string> = {
  sm: 'h-9 min-w-9 px-3.5 gap-1.5 text-sm rounded-sm',
  md: 'h-11 min-w-11 px-5 gap-2 text-[15px] rounded-md',
  lg: 'h-14 min-w-14 px-6 gap-2.5 text-[17px] font-bold rounded-lg [&_svg]:size-5.5',
};

const iconSize: Record<ButtonSize, number> = { sm: 16, md: 18, lg: 20 };

export const buttonBaseClass =
  'inline-flex select-none items-center justify-center whitespace-nowrap border font-semibold ' +
  'transition-[background-color,color,box-shadow,transform,opacity,filter] duration-(--dur) ease-out ' +
  'tracking-[-0.01em] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 cursor-pointer ' +
  '[&_svg]:shrink-0';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Amal bajarilmoqda — tugma bloklanadi, spinner ko'rinadi. */
  loading?: boolean;
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
  fullWidth?: boolean;
  /**
   * Holat rangi: amal buyurtmani qaysi holatga olib borsa, tugma shu rangda
   * (masalan "Yig'ishni boshlash" — sariq, "Yo'lga chiqdim" — yashil). `variant` o'rniga.
   */
  tone?: StatusTone;
  ref?: Ref<HTMLButtonElement>;
}

/** Havola (<a>) ni tugma ko'rinishida chizish uchun. */
export function buttonClass(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  fullWidth = false,
  tone?: StatusTone,
): string {
  return cn(
    buttonBaseClass,
    tone ? toneButtonClass(tone) : buttonVariantClass[variant],
    sizeClass[size],
    fullWidth && 'w-full',
  );
}

/** Holat rangidagi tugma: yaltiroq gradient + rangli nur (namuna dizayn: "Yig'ishni boshlash"). */
function toneButtonClass(tone: StatusTone): string {
  const tile = accentTile[tone];
  return cn(
    'border-transparent font-bold hover:brightness-[1.06] active:brightness-95',
    tile
      ? cn(statusSolidClass[tone].split(' ')[0], tileToneClass[tile])
      : cn('bg-[image:var(--sheen)] shadow-sm', statusSolidClass[tone]),
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  iconLeft,
  iconRight,
  fullWidth = false,
  tone,
  disabled,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled ?? loading}
      aria-busy={loading || undefined}
      className={cn(buttonClass(variant, size, fullWidth, tone), className)}
      {...props}
    >
      {loading ? <Spinner size={iconSize[size]} /> : iconLeft}
      {children}
      {!loading && iconRight}
    </button>
  );
}
