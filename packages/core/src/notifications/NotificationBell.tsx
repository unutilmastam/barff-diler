import { cn } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Bell } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { setAppBadge } from '../pwa/env';
import { useAuth } from '../auth/context';
import { notificationBadgeQuery } from './api';

/** Sarlavhadagi qo'ng'iroqcha: o'qilmaganlar soni + /notifications ga havola (docs/12 §5). */
export function NotificationBell() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const q = useQuery(notificationBadgeQuery(session));
  const unread = q.data?.unread ?? 0;
  // Bosh ekran ikonkasidagi raqam (docs/08 §5) — o'qilmagan bildirishnomalar.
  useEffect(() => {
    if (q.data) setAppBadge(unread);
  }, [q.data, unread]);
  const label = unread > 0 ? t('notify.bellUnread', { count: unread }) : t('notify.title');
  return (
    <Link
      to="/notifications"
      aria-label={label}
      title={label}
      className={cn(
        'relative grid size-11 shrink-0 place-items-center rounded-full text-2',
        'transition-colors duration-(--dur-fast) hover:bg-surface-2 hover:text-1 active:bg-surface-3',
        'focus-visible:shadow-ring focus-visible:outline-none',
      )}
    >
      <Bell aria-hidden className="size-5.5" />
      {unread > 0 ? (
        <span
          aria-hidden
          className="absolute top-1 right-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-danger px-1 text-[11px] leading-none font-semibold text-on-status tabular-nums ring-2 ring-bg"
        >
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </Link>
  );
}
