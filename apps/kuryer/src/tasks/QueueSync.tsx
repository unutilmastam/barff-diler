import { useAuth } from '@barff/core';
import { Button, toast } from '@barff/ui';
import { useQueryClient } from '@tanstack/react-query';
import { CloudUpload } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KURYER_KEY } from './api';
import { flushQueue, queueList, subscribeQueue } from './queue';

/**
 * Yuborilmagan kuryer harakatlari (./queue.ts): ilova ochilganda, internet qaytganda va
 * ekranga qaytganda avtomatik yuboradi; kutayotganlar bo'lsa — yuqorida kichik panel.
 */
export function QueueSync() {
  const { t } = useTranslation();
  const { session, user } = useAuth();
  const qc = useQueryClient();
  const userId = user?.id;
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    if (!userId) return;
    void queueList(userId).then((l) => {
      setCount(l.length);
    });
  }, [userId]);

  const flush = useCallback(() => {
    if (!userId || !navigator.onLine) return;
    setBusy(true);
    void flushQueue(session, userId)
      .then((r) => {
        if (r.sent > 0) {
          toast.success(t('courier.queue.sent', { count: r.sent }));
          void qc.invalidateQueries({ queryKey: KURYER_KEY });
        }
        for (const x of r.rejected) {
          toast.error(t('courier.queue.rejected', { number: x.number, message: x.message }));
        }
        if (r.rejected.length > 0) void qc.invalidateQueries({ queryKey: KURYER_KEY });
      })
      .finally(() => {
        setBusy(false);
        refresh();
      });
  }, [session, userId, qc, t, refresh]);

  useEffect(() => {
    // Birinchi tekshiruv — effektdan keyin (setState effekt ichida sinxron emas).
    const first = setTimeout(() => {
      refresh();
      flush();
    }, 0);
    const unsub = subscribeQueue(refresh);
    const onVisible = () => {
      if (document.visibilityState === 'visible') flush();
    };
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(first);
      unsub();
      window.removeEventListener('online', flush);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh, flush]);

  if (count === 0) return null;
  return (
    <div
      role="status"
      className="mx-4 mt-3 flex items-center gap-3 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning md:mx-8"
    >
      <CloudUpload aria-hidden className="size-5 shrink-0" />
      <span className="min-w-0 flex-1 font-semibold">{t('courier.queue.pending', { count })}</span>
      <Button size="sm" variant="secondary" loading={busy} onClick={flush}>
        {t('courier.queue.sendNow')}
      </Button>
    </div>
  );
}
