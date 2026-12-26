import { Layers, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SegmentedControl } from '../components/SegmentedControl';
import {
  applyDesign,
  canChooseDesign,
  effectiveDesign,
  isDesignMode,
  onDesignAccessChange,
  readDesignAccess,
  storeDesign,
} from './design';

/** B113: SMY ikkala dizaynni yoqganmi (o'zgarsa — qayta chiziladi). */
export function useCanChooseDesign(): boolean {
  const [can, setCan] = useState(() => canChooseDesign());
  useEffect(
    () =>
      onDesignAccessChange(() => {
        setCan(canChooseDesign(readDesignAccess()));
      }),
    [],
  );
  return can;
}

export interface DesignToggleProps {
  className?: string;
  size?: 'sm' | 'md';
  labels: { group: string; classic: string; soft: string };
}

/**
 * S4: Sozlamalar → Dizayn: Klassik / Yumshoq. Tanlov shu qurilmada saqlanadi.
 * B113: SMY faqat bitta dizaynni yoqgan bo'lsa — tanlov ko'rsatilmaydi.
 */
export function DesignToggle({ className, size = 'sm', labels }: DesignToggleProps) {
  const [mode, setMode] = useState(() => effectiveDesign());
  const can = useCanChooseDesign();
  if (!can) return null;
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
      items={[
        { value: 'classic', label: labels.classic, icon: <Layers aria-hidden /> },
        { value: 'soft', label: labels.soft, icon: <Sparkles aria-hidden /> },
      ]}
    />
  );
}
