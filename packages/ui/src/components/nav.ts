import type { ReactNode } from 'react';

export interface NavItem {
  key: string;
  label: string;
  icon: ReactNode;
  /** Berilsa — <a href>, aks holda tugma (onSelect). */
  href?: string;
  /** Qizil hisoblagich (yangi buyurtmalar soni ...). */
  badge?: number;
}
