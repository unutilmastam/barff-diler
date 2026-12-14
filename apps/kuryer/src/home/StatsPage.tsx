import { errorMessage, useSession } from '@barff/core';
import {
  ErrorState,
  Icon,
  ListButtonRow,
  ListGroup,
  Money,
  PageBody,
  PageHeader,
  Skeleton,
  SkeletonGroup,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ChevronRight, History } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { dailyGoal, tasksQuery } from '../tasks/api';
import { todayStats } from './stats';
import { WeekStats } from './WeekStats';

/** Kuryer → Statistika (B31): haftalik yetkazish, maqsad, Kassa va Tarixga yo'l. */
export function StatsPage() {
  const { t } = useTranslation();
  const session = useSession();
  const navigate = useNavigate();
  const q = useQuery(tasksQuery(session));
  return (
    <>
      <PageHeader title={t('courier.app.statsTitle')} />
      <PageBody className="flex flex-col gap-4 pb-6">
        {q.isPending ? (
          <SkeletonGroup className="flex flex-col gap-4">
            <Skeleton className="h-48 rounded-3xl" />
            <Skeleton className="h-36 rounded-3xl" />
          </SkeletonGroup>
        ) : q.isError ? (
          <ErrorState
            title={t('courier.loadError')}
            description={errorMessage(t, q.error)}
            onRetry={() => void q.refetch()}
            retrying={q.isFetching}
          />
        ) : (
          <>
            <WeekStats week={q.data.week} />
            <ListGroup>
              <ListButtonRow
                icon={<Icon.CashCollect />}
                iconTone="warning"
                title={t('courier.app.cashTitle')}
                subtitle={t('courier.app.cashText')}
                trailing={
                  <span className="flex items-center gap-1.5 font-semibold text-1">
                    <Money value={q.data.cashOnHand} />
                    <ChevronRight aria-hidden className="size-4.5 text-3" />
                  </span>
                }
                onClick={() => void navigate({ to: '/cash' })}
              />
              <ListButtonRow
                icon={<History />}
                iconTone="primary"
                title={t('courier.app.historyTitle')}
                subtitle={t('courier.app.historyText')}
                trailing={
                  <span className="flex items-center gap-1.5 font-semibold text-1">
                    {todayStats(q.data).delivered} / {dailyGoal() ?? todayStats(q.data).total}
                    <ChevronRight aria-hidden className="size-4.5 text-3" />
                  </span>
                }
                onClick={() => void navigate({ to: '/history' })}
              />
            </ListGroup>
          </>
        )}
      </PageBody>
    </>
  );
}
