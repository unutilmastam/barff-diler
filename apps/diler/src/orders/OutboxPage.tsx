import {
  errorMessage,
  outboxRemove,
  outboxRetry,
  useAuth,
  useOnline,
  useOutbox,
  useSession,
} from '@barff/core';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Icon,
  Money,
  PageBody,
  PageHeader,
  Skeleton,
  SkeletonGroup,
  toast,
} from '@barff/ui';
import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { flushNow } from './api';
import { BackButton } from './BackButton';
import { formatDateTime } from './format';

/** Profil → Yuborilmaganlar (docs/13 §9): navbat, xato sababi, qayta urinish. */
export function OutboxPage() {
  const { t } = useTranslation();
  const session = useSession();
  const { user } = useAuth();
  const qc = useQueryClient();
  const online = useOnline();
  const entries = useOutbox(user?.id ?? null);
  const [busy, setBusy] = useState(false);

  const sendAll = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const r = await flushNow(session, user.id);
      if (r.sent.length > 0) toast.success(t('offline.sent', { count: r.sent.length }));
      else if (r.offline) toast.error(t('common.networkError'));
      void qc.invalidateQueries({ queryKey: ['agent'] });
      void qc.invalidateQueries({ queryKey: ['shops'] });
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  let body;
  if (entries === null) {
    body = (
      <SkeletonGroup className="flex flex-col gap-2">
        <Skeleton className="h-20" />
        <Skeleton className="h-20" />
      </SkeletonGroup>
    );
  } else if (entries.length === 0) {
    body = (
      <EmptyState
        icon={<Icon.OrderTimeline aria-hidden />}
        title={t('orders.outbox.emptyTitle')}
        description={t('orders.outbox.emptyText')}
      />
    );
  } else {
    body = (
      <>
        <Button
          size="lg"
          disabled={!online || busy}
          loading={busy}
          iconLeft={<RefreshCw aria-hidden className="size-5" />}
          onClick={() => void sendAll()}
        >
          {online ? t('orders.outbox.sendNow') : t('offline.banner')}
        </Button>
        <ul className="flex flex-col gap-2">
          {entries.map((e) => (
            <li key={e.id}>
              <Card className="flex flex-col gap-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-3 uppercase">
                      {t(e.kind === 'shop' ? 'orders.outbox.kindShop' : 'orders.outbox.kindOrder')}
                    </p>
                    <p className="truncate font-semibold">{e.label}</p>
                    <p className="text-sm text-2 tabular-nums">
                      {formatDateTime(new Date(e.createdAt).toISOString())}
                    </p>
                  </div>
                  {e.amount !== null ? <Money value={e.amount} className="font-bold" /> : null}
                </div>
                {e.state === 'failed' ? (
                  <>
                    <p
                      className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger"
                      role="alert"
                    >
                      {e.error?.message ?? t('common.error')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        onClick={() => {
                          void outboxRetry(e.id).then(() => sendAll());
                        }}
                      >
                        {t('common.retry')}
                      </Button>
                      <ConfirmDialog
                        title={t('orders.outbox.deleteTitle')}
                        description={t('orders.outbox.deleteText')}
                        confirmLabel={t('orders.outbox.delete')}
                        cancelLabel={t('common.back')}
                        tone="danger"
                        onConfirm={() => outboxRemove(e.id)}
                        trigger={
                          <Button
                            variant="ghost"
                            className="text-danger"
                            iconLeft={<Trash2 aria-hidden className="size-4.5" />}
                          >
                            {t('orders.outbox.delete')}
                          </Button>
                        }
                      />
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-warning">{t('orders.outbox.pending')}</p>
                )}
              </Card>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <>
      <PageHeader leading={<BackButton fallback="/profile" />} title={t('nav.outbox')} />
      <PageBody className="flex max-w-2xl flex-col gap-3 pb-6">{body}</PageBody>
    </>
  );
}
