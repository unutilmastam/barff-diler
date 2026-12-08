import { Monitor, Moon, Sun } from 'lucide-react';
import { SegmentedControl } from '../components/SegmentedControl';
import { isThemeMode } from './theme';
import { useTheme } from './ThemeProvider';

export interface ThemeToggleProps {
  className?: string;
  /** Faqat ikonkalar (tor joylar uchun). */
  compact?: boolean;
}

export function ThemeToggle({ className, compact = false }: ThemeToggleProps) {
  const { mode, setMode } = useTheme();
  return (
    <SegmentedControl
      className={className}
      aria-label="Mavzu"
      value={mode}
      onValueChange={(v) => {
        if (isThemeMode(v)) setMode(v);
      }}
      iconOnly={compact}
      items={[
        { value: 'light', label: "Yorug'", icon: <Sun size={18} aria-hidden /> },
        { value: 'dark', label: "Qorong'i", icon: <Moon size={18} aria-hidden /> },
        { value: 'system', label: 'Tizim', icon: <Monitor size={18} aria-hidden /> },
      ]}
    />
  );
}
