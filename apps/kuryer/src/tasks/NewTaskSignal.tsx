import { useSession } from '@barff/core';
import { haptic, toast } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { soundEnabled, tasksQuery } from './api';
import { playNewTask } from './sound';

/**
 * Yangi biriktirilgan topshiriqlar: ovoz + tebranish + xabar. B31: har sahifada (layoutExtra),
 * faqat bosh sahifada emas.
 */
export function NewTaskSignal() {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery(tasksQuery(session));
  const seen = useRef<Set<string> | null>(null);
  const data = q.data;
  useEffect(() => {
    if (!data) return;
    const ids = data.items.filter((x) => x.status === 'ASSIGNED').map((x) => x.id);
    if (seen.current === null) {
      seen.current = new Set(ids);
      return;
    }
    const fresh = ids.filter((id) => !seen.current?.has(id));
    for (const id of ids) seen.current.add(id);
    if (fresh.length === 0) return;
    haptic(200);
    if (soundEnabled()) playNewTask();
    toast.info(t('courier.newTask', { count: fresh.length }));
  }, [data, t]);
  return null;
}
