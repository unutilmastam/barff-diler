import { useSession } from '@barff/core';
import { APPS } from '@barff/shared';
import { EmptyState, ErrorState, IconButton, PageBody, PageHeader, Skeleton } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import {
  ArrowLeft,
  ChartColumn,
  ExternalLink,
  ShieldCheck,
  SlidersHorizontal,
  SearchX,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { vendorHealthQuery, vendorSubscriptionQuery, vendorUsageQuery } from '../api';
import { appUsers, appsRunning, isManagedApp } from './apps';
import { AppIcon, NeonIcon, StatusPill } from './parts';
import '../smy.css';

const actionClass =
  'smy-card flex min-h-20 flex-col items-center justify-center gap-2 rounded-[20px] p-3 text-center text-xs font-semibold text-1 transition-colors hover:border-(--smy-neon-line) focus-visible:outline-2 focus-visible:outline-(--primary) [&_svg]:size-6 [&_svg]:text-(--smy-neon)';

function BackHome() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <IconButton
      variant="ghost"
      label={t('common.back')}
      icon={<ArrowLeft aria-hidden className="size-5" />}
      onClick={() => void navigate({ to: '/' })}
    />
  );
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <dt className="text-sm text-3">{label}</dt>
      <dd className="text-right text-sm font-semibold text-1">{children}</dd>
    </div>
  );
}

/**
 * B98: ilova tafsiloti (namunaning o'ng ekrani): holat, bugungi ko'rsatkichlar, amallar,
 * ma'lumot va yordam. Ilovalar alohida yoqilmaydi — hammasi obunaga bog'liq (soxta tugma yo'q).
 */
export function AppDetailPage() {
  const { t } = useTranslation();
  const session = useSession();
  const params: { id?: string } = useParams({ strict: false });
  const id = params.id;
  const sub = useQuery(vendorSubscriptionQuery(session));
  const usage = useQuery(vendorUsageQuery(session));
  const health = useQuery(vendorHealthQuery(session));

  if (!isManagedApp(id)) {
    return (
      <>
        <PageHeader title={t('smy.ui.apps')} leading={<BackHome />} />
        <PageBody>
          <EmptyState icon={<SearchX aria-hidden />} title={t('smy.ui.loadError')} />
        </PageBody>
      </>
    );
  }
  const app = APPS[id];
  const name = t(`smy.ui.appNames.${id}`);

  return (
    <>
      <PageHeader title={name} leading={<BackHome />} />
      <PageBody className="flex max-w-3xl flex-col gap-5">
        {sub.isPending || usage.isPending ? (
          <div className="flex flex-col gap-4" aria-busy>
            <Skeleton className="h-36 rounded-[28px]" />
            <Skeleton className="h-24 rounded-[22px]" />
          </div>
        ) : sub.isError || usage.isError ? (
          <ErrorState
            title={t('smy.ui.loadError')}
            onRetry={() => {
              void sub.refetch();
              void usage.refetch();
            }}
            retrying={sub.isFetching || usage.isFetching}
          />
        ) : (
          <>
            <section className="smy-hero flex flex-col gap-4 rounded-[28px] p-5">
              <div className="flex items-center gap-4">
                <NeonIcon className="size-14 rounded-2xl [&_svg]:size-7">
                  <AppIcon id={id} />
                </NeonIcon>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-xl font-bold text-1">{app.name}</span>
                  <span className="text-sm text-3">{t(`smy.ui.appDesc.${id}`)}</span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3">
                <span className="text-sm font-semibold text-1">{t('smy.ui.appState')}</span>
                <StatusPill on={appsRunning(sub.data.state)}>
                  {appsRunning(sub.data.state) ? t('smy.ui.appActive') : t('smy.ui.appStopped')}
                </StatusPill>
              </div>
              <p className="text-xs text-3">{t('smy.ui.appStateHint')}</p>
            </section>

            <div className="grid grid-cols-2 gap-3">
              <div className="smy-card flex flex-col gap-1 rounded-[22px] p-4">
                <span className="text-xs text-3">{t('smy.usersByRole')}</span>
                <span className="text-2xl font-bold text-1 tabular-nums">
                  {appUsers(id, usage.data.usersByRole)}
                </span>
              </div>
              <div className="smy-card flex flex-col gap-1 rounded-[22px] p-4">
                <span className="text-xs text-3">{t('nav.subscription')}</span>
                <span className="text-lg font-bold text-1">
                  {t(`license.states.${sub.data.state}`)}
                </span>
                {sub.data.daysLeft >= 0 ? (
                  <span className="text-xs text-3">
                    {t('smy.ui.daysLeft', { count: sub.data.daysLeft })}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-3">
              <Link to="/usage" className={actionClass}>
                <ChartColumn aria-hidden />
                {t('nav.usage')}
              </Link>
              <Link to="/control" className={actionClass}>
                <SlidersHorizontal aria-hidden />
                {t('nav.control')}
              </Link>
              <Link to="/subscription" className={actionClass}>
                <ShieldCheck aria-hidden />
                {t('nav.subscription')}
              </Link>
              <a href={app.base} target="_blank" rel="noreferrer" className={actionClass}>
                <ExternalLink aria-hidden />
                {t('smy.ui.openApp')}
              </a>
            </div>

            <section aria-labelledby="smy-app-info" className="smy-card rounded-[22px] px-4 py-1">
              <h2 id="smy-app-info" className="sr-only">
                {t('smy.ui.appInfo')}
              </h2>
              <dl className="divide-y divide-(--divider)">
                <InfoRow label={t('smy.ui.appPath')}>{app.base}</InfoRow>
                <InfoRow label={t('smy.version')}>{health.data?.version ?? '—'}</InfoRow>
                <InfoRow label={t('smy.lastMigration')}>
                  {health.data?.lastMigration ?? '—'}
                </InfoRow>
              </dl>
            </section>
          </>
        )}
      </PageBody>
    </>
  );
}
