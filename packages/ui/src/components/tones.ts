import type { StatusTone } from '@barff/shared';

/** Holat tonlari → Tailwind klasslari (tokenlar orqali). Klass nomlari to'liq yozilishi shart. */
export const statusToneClass: Record<StatusTone, string> = {
  new: 'bg-st-new-bg text-st-new',
  confirmed: 'bg-st-confirmed-bg text-st-confirmed',
  picking: 'bg-st-picking-bg text-st-picking',
  issue: 'bg-st-issue-bg text-st-issue',
  ready: 'bg-st-ready-bg text-st-ready',
  assigned: 'bg-st-assigned-bg text-st-assigned',
  accepted: 'bg-st-accepted-bg text-st-accepted',
  way: 'bg-st-way-bg text-st-way',
  done: 'bg-st-done-bg text-st-done',
  failed: 'bg-st-failed-bg text-st-failed',
  rejected: 'bg-st-rejected-bg text-st-rejected',
  cancelled: 'bg-st-cancelled-bg text-st-cancelled',
};

/** Kanban kartasining chap chizig'i va h.k. uchun. */
export const statusBorderClass: Record<StatusTone, string> = {
  new: 'border-l-st-new',
  confirmed: 'border-l-st-confirmed',
  picking: 'border-l-st-picking',
  issue: 'border-l-st-issue',
  ready: 'border-l-st-ready',
  assigned: 'border-l-st-assigned',
  accepted: 'border-l-st-accepted',
  way: 'border-l-st-way',
  done: 'border-l-st-done',
  failed: 'border-l-st-failed',
  rejected: 'border-l-st-rejected',
  cancelled: 'border-l-st-cancelled',
};

export type AccentTone = StatusTone | 'primary' | 'danger' | 'warning' | 'info' | 'neutral';

export const accentToneClass: Record<AccentTone, string> = {
  ...statusToneClass,
  primary: 'bg-primary-soft text-primary',
  danger: 'bg-danger-soft text-danger',
  warning: 'bg-warning-soft text-warning',
  info: 'bg-info-soft text-info',
  neutral: 'bg-surface-2 text-2',
};
