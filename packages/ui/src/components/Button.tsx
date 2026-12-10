import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '../lib/cn';
import { Spinner } from './Spinner';
import { statusSolidClass } from './tones';
import type { StatusTone } from '@barff/shared';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg';

export const buttonVariantClass: Record<ButtonVariant, string> = {
  primary:
    'border-transparent bg-primary text-on-primary shadow-primary hover:bg-primary-hover active:bg-primary-press',
  secondary: 'border-border bg-surface text-1 shadow-xs hover:bg-surface-2',
  ghost: 'border-transparent bg-transparent text-2 hover:bg-surface-2 hover:text-1',
  danger: 'border-transparent bg-danger-soft text-danger hover:brightness-95',
  success: 'border-transparent bg-success text-fg-inverse shadow-xs hover:opacity-90',
};

const sizeClass: Record<ButtonSize, string> = {
  sm: 'h-9 min-w-9 px-3 gap-1.5 text-sm rounded-sm',
  md: 'h-11 min-w-11 px-4 gap-2 text-[15px] rounded-md',
  lg: 'h-13 min-w-13 px-5 gap-2 text-md rounded-md',
};

const iconSize: Record<ButtonSize, number> = { sm: 16, md: 18, lg: 20 };

export const buttonBaseClass =
  'inline-flex select-none items-center justify-center whitespace-nowrap border font-semibold ' +
  'transition-[background-color,color,box-shadow,transform,opacity] duration-(--dur) ease-out ' +
  'tracking-[-0.01em] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 cursor-pointer ' +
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
    tone
      ? cn('border-transparent shadow-xs hover:brightness-110', statusSolidClass[tone])
      : buttonVariantClass[variant],
    sizeClass[size],
    fullWidth && 'w-full',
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
