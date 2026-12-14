import type { CourierTask, CourierTasks } from '@barff/shared';

const ACTIVE = ['ASSIGNED', 'ACCEPTED', 'ON_THE_WAY'] as const;
export const isActive = (t: CourierTask) => (ACTIVE as readonly string[]).includes(t.status);

/** Bugungi ko'rsatkichlar — faqat haqiqiy ma'lumot (B31). */
export function todayStats(data: CourierTasks) {
  const delivered = data.week.at(-1)?.delivered ?? 0;
  const active = data.items.filter(isActive);
  const inProgress = active.filter((x) => x.status !== 'ASSIGNED').length;
  const total = delivered + active.length;
  return { delivered, inProgress, total };
}
