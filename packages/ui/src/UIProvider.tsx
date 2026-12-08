import { MotionConfig } from 'motion/react';
import { Tooltip } from 'radix-ui';
import type { ReactNode } from 'react';
import { Toaster } from './components/Toast';
import { ThemeProvider, type ThemeProviderProps } from './theme/ThemeProvider';

export interface UIProviderProps {
  children: ReactNode;
  defaultTheme?: ThemeProviderProps['defaultMode'];
}

/**
 * Har bir ilovaning ildizi: tema, Motion (prefers-reduced-motion hurmat qilinadi),
 * tooltiplar va toast.
 */
export function UIProvider({ children, defaultTheme }: UIProviderProps) {
  return (
    <ThemeProvider defaultMode={defaultTheme}>
      <MotionConfig reducedMotion="user">
        <Tooltip.Provider delayDuration={300}>
          {children}
          <Toaster />
        </Tooltip.Provider>
      </MotionConfig>
    </ThemeProvider>
  );
}
