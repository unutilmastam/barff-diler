import { useEffect } from 'react';
import { Toaster as Sonner } from 'sonner';
import { MQ_PHONE, useMediaQuery } from '../lib/useMediaQuery';
import { useTheme } from '../theme/ThemeProvider';

/** Sonner Toaster (alohida chunk — `Toast.tsx` dangasa yuklaydi). */
export function ToasterImpl({ onReady }: { onReady: () => void }) {
  // Sonner obunasi bola effektida — bu effekt undan keyin ishlaydi: endi toast yo'qolmaydi.
  useEffect(onReady, [onReady]);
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
            'flex w-full items-start gap-3 rounded-lg border border-glass-border bg-bg-elevated glass p-4 text-sm text-1 shadow-lg font-body',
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
