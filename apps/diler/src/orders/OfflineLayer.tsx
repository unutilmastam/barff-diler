import { useAuth, useOnline, useOutbox, useOutboxSync, useSession } from '@barff/core';
import { cn, toast } from '@barff/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CloudOff, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { sendOutboxEntry } from './api';

/**
 * Har sahifa ustida (docs/13 §9): internet yo'q banneri va navbatni avtomatik yuborish.
 * Yuborilgach buyurtma/magazin ro'yxatlari yangilanadi.
 */
export function OfflineLayer() {
  const { t } = useTranslation();
  const session = useSession();
  const { user } = useAuth();
  const qc = useQueryClient();
  const online = useOnline();
  const userId = user?.id ?? null;
  const entries = useOutbox(userId) ?? [];
  const pending = entries.filter((e) => e.state === 'pending').length;

  useOutboxSync(
    userId,
    (e) => sendOutboxEntry(session, e),
    (r) => {
      void qc.invalidateQueries({ queryKey: ['agent'] });
      void qc.invalidateQueries({ queryKey: ['shops'] });
      if (r.sent.length > 0) toast.success(t('offline.sent', { count: r.sent.length }));
      if (r.failed.length > 0) toast.error(t('offline.failed', { count: r.failed.length }));
    },
  );

  if (online && pending === 0) return null;
  return (
    <div
      role="status"
      className={cn(
        'mx-4 mt-3 flex min-h-11 items-center gap-2.5 rounded-md px-3 py-2 text-sm font-semibold md:mx-8',
        online ? 'bg-warning-soft text-warning' : 'bg-surface-2 text-2',
      )}
    >
      {online ? (
        <RefreshCw aria-hidden className="size-4.5 shrink-0 motion-safe:animate-spin" />
      ) : (
        <CloudOff aria-hidden className="size-4.5 shrink-0" />
      )}
      <span className="flex-1">
        {online ? t('offline.waiting', { count: pending }) : t('offline.banner')}
        {!online && pending > 0 ? ` · ${t('offline.waiting', { count: pending })}` : ''}
      </span>
      {pending > 0 ? (
        <Link to="/outbox" className="shrink-0 underline underline-offset-2">
          {t('offline.open')}
        </Link>
      ) : null}
    </div>
  );
}

/** Profil havolasi yonidagi son. */
export function OutboxBadge() {
  const { user } = useAuth();
  const n = (useOutbox(user?.id ?? null) ?? []).length;
  if (n === 0) return null;
  return (
    <span className="grid h-6 min-w-6 place-items-center rounded-full bg-warning px-1.5 text-xs font-bold text-fg-inverse tabular-nums">
      {n}
    </span>
  );
}
