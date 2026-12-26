import { Droplets, Layers, Sparkles } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { SegmentedControl } from '../components/SegmentedControl';
import {
  allowedDesigns,
  applyDesign,
  effectiveDesign,
  isDesignMode,
  onDesignAccessChange,
  readDesignAccess,
  storeDesign,
  type DesignMode,
} from './design';

/** B113/B114: SMY yoqqan dizaynlar ro'yxati (o'zgarsa — qayta chiziladi). */
export function useAllowedDesigns(): DesignMode[] {
  const [list, setList] = useState(() => allowedDesigns());
  useEffect(
    () =>
      onDesignAccessChange(() => {
        setList(allowedDesigns(readDesignAccess()));
      }),
    [],
  );
  return list;
}

/** Bir nechta dizayn yoqilgan — tanlov ko'rsatiladi. */
export function useCanChooseDesign(): boolean {
  return useAllowedDesigns().length > 1;
}

export interface DesignToggleProps {
  className?: string;
  size?: 'sm' | 'md';
  labels: { group: string; classic: string; soft: string; softClassic?: string };
}

const ICON: Record<DesignMode, ReactNode> = {
  classic: <Layers aria-hidden />,
  soft: <Sparkles aria-hidden />,
  'soft-classic': <Droplets aria-hidden />,
};

/**
 * S4: Sozlamalar → Dizayn: Klassik / Yumshoq (/ Klassik silliq). Tanlov shu qurilmada saqlanadi.
 * B113: SMY faqat bitta dizaynni yoqgan bo'lsa — tanlov ko'rsatilmaydi.
 */
export function DesignToggle({ className, size = 'sm', labels }: DesignToggleProps) {
  const [mode, setMode] = useState(() => effectiveDesign());
  const allowed = useAllowedDesigns();
  if (allowed.length < 2) return null;
  const label: Record<DesignMode, string> = {
    classic: labels.classic,
    soft: labels.soft,
    'soft-classic': labels.softClassic ?? labels.soft,
  };
  return (
    <SegmentedControl
      className={className}
      aria-label={labels.group}
      value={mode}
      size={size}
      onValueChange={(v) => {
        if (!isDesignMode(v)) return;
        setMode(v);
        storeDesign(v);
        applyDesign(v);
      }}
      items={allowed.map((m) => ({ value: m, label: label[m], icon: ICON[m] }))}
    />
  );
}
