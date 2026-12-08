import { Monitor, Moon, Sun } from 'lucide-react';
import { SegmentedControl } from '../components/SegmentedControl';
import { isThemeMode } from './theme';
import { useTheme } from './ThemeProvider';

export interface ThemeToggleProps {
  className?: string;
  /** Faqat ikonkalar (tor joylar uchun). */
  compact?: boolean;
  /** Tarjima qilingan yorliqlar (i18n). */
  labels?: { group: string; light: string; dark: string; system: string };
}

const DEFAULT_LABELS = { group: 'Mavzu', light: "Yorug'", dark: "Qorong'i", system: 'Tizim' };

export function ThemeToggle({
  className,
  compact = false,
  labels = DEFAULT_LABELS,
}: ThemeToggleProps) {
  const { mode, setMode } = useTheme();
  return (
    <SegmentedControl
      className={className}
      aria-label={labels.group}
      value={mode}
      onValueChange={(v) => {
        if (isThemeMode(v)) setMode(v);
      }}
      iconOnly={compact}
      items={[
        { value: 'light', label: labels.light, icon: <Sun size={18} aria-hidden /> },
        { value: 'dark', label: labels.dark, icon: <Moon size={18} aria-hidden /> },
        { value: 'system', label: labels.system, icon: <Monitor size={18} aria-hidden /> },
      ]}
    />
  );
}
