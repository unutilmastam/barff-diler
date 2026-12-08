import { Toaster as Sonner, toast } from 'sonner';
import { MQ_PHONE, useMediaQuery } from '../lib/useMediaQuery';
import { useTheme } from '../theme/ThemeProvider';

/**
 * Bildirishnoma (Sonner): telefonda pastda, kompyuterda yuqori o'ngda.
 * Ishlatish: `toast.success("Buyurtma yuborildi")`.
 */
export function Toaster() {
  const isPhone = useMediaQuery(MQ_PHONE);
  const { resolved } = useTheme();
  return (
    <Sonner
      theme={resolved}
      position={isPhone ? 'bottom-center' : 'top-right'}
      offset={isPhone ? { bottom: 'calc(var(--tabbar-h) + var(--safe-bottom) + 12px)' } : 24}
      closeButton={!isPhone}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            'flex w-full items-start gap-3 rounded-lg border border-border bg-bg-elevated p-4 text-sm text-1 shadow-lg font-body',
          title: 'font-semibold',
          description: 'text-2',
          icon: 'mt-0.5',
          success: '[&_[data-icon]]:text-success',
          error: '[&_[data-icon]]:text-danger',
          warning: '[&_[data-icon]]:text-warning',
          info: '[&_[data-icon]]:text-info',
          actionButton:
            'ml-auto rounded-sm bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary',
          cancelButton: 'rounded-sm bg-surface-2 px-3 py-1.5 text-xs font-semibold text-2',
          closeButton: 'bg-surface border-border text-2',
        },
      }}
    />
  );
}

export { toast };
