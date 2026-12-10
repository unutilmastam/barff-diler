import { useAuth } from '@barff/core';
import { financeAccess, type FinanceAccess } from '@barff/shared';
import { tashkentDay } from '../dispatch/api';
import type { Period } from './api';

export function useFinanceAccess(): FinanceAccess {
  const { user } = useAuth();
  return financeAccess(user?.role);
}

/** Joriy oy boshidan bugungacha. */
export function defaultPeriod(): Period {
  const to = tashkentDay();
  return { from: `${to.slice(0, 8)}01`, to };
}

const dtf = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Tashkent',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const df = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Tashkent',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

export const fmtDateTime = (iso: string) => dtf.format(new Date(iso));
export const fmtDate = (iso: string) =>
  iso.length === 10 ? iso.split('-').reverse().join('.') : df.format(new Date(iso));
