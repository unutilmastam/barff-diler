import { useAuth, useSession } from '@barff/core';
import { APPS } from '@barff/shared';
import { ErrorState, PageBody, Skeleton, cn } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  Activity,
  ChartColumn,
  ChevronRight,
  Globe,
  ReceiptText,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  Timer,
  Trash2,
  UsersRound,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { vendorHealthQuery, vendorSubscriptionQuery, vendorUsageQuery } from '../api';
import { FaceIdPrompt } from '../face/FaceIdCards';
import { SmyMark } from '../face/SmyMark';
import { MANAGED_APPS, appUsers, appsRunning, uptimeParts } from './apps';
import { AppIcon, NeonIcon, ServerArt, StatusPill } from './parts';
import '../smy.css';

function SectionTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="text-lg font-semibold text-1">
      {children}
    </h2>
  );
}

/** Tizim holati (namunadagi "Система активна"). */
function SystemHero() {
  const { t } = useTranslation();
  const session = useSession();
  const health = useQuery(vendorHealthQuery(session));
  if (health.isPending) return <Skeleton className="h-48 rounded-[28px]" />;
  if (health.isError) {
    return (
      <ErrorState
        title={t('smy.ui.loadError')}
        onRetry={() => void health.refetch()}
        retrying={health.isFetching}
      />
    );
  }
  const h = health.data;
  const ok = h.db === 'ok' && h.errors24h === 0;
  const up = uptimeParts(h.uptimeSec);
  return (
    <section className="smy-hero relative overflow-hidden rounded-[28px] p-5" aria-live="polite">
      <ServerArt className="pointer-events-none absolute top-4 -right-1 w-28 opacity-90 sm:w-36" />
      <div className="relative flex max-w-[65%] flex-col gap-3">
        <StatusPill on={h.db === 'ok'}>
          {h.db === 'ok' ? t('smy.ui.appActive') : t('smy.dbError')}
        </StatusPill>
        <div className="flex flex-col gap-1">
          <p className={cn('text-2xl font-bold', ok ? 'smy-glow-text' : 'text-warning')}>
            {ok ? t('smy.ui.systemActive') : t('smy.ui.systemIssue')}
          </p>
          <p className="text-sm text-2">
            {ok ? t('smy.ui.systemActiveText') : t('smy.ui.systemIssueText')}
          </p>
        </div>
      </div>
      <dl className="relative mt-4 grid grid-cols-3 gap-3 rounded-2xl bg-(--overlay) p-3 text-sm">
        <div>
          <dt className="text-xs text-3">{t('smy.uptime')}</dt>
          <dd className="font-semibold text-1 tabular-nums">
            {t('smy.ui.uptimeShort', { d: up.d, h: up.h })}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-3">{t('smy.database')}</dt>
          <dd className={cn('font-semibold', h.db === 'ok' ? 'text-1' : 'text-danger')}>
            {h.db === 'ok' ? t('smy.dbOk') : t('smy.dbError')}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-3">{t('smy.errors24h')}</dt>
          <dd className={cn('font-semibold tabular-nums', h.errors24h ? 'text-warning' : 'text-1')}>
            {h.errors24h}
          </dd>
        </div>
      </dl>
    </section>
  );
}

function Tile({ icon, value, label }: { icon: ReactNode; value: ReactNode; label: string }) {
  return (
    <div className="smy-card flex flex-col gap-3 rounded-[22px] p-4">
      <NeonIcon className="size-10 rounded-xl [&_svg]:size-5">{icon}</NeonIcon>
      <div className="flex flex-col">
        <span className="text-2xl font-bold text-1 tabular-nums">{value}</span>
        <span className="text-xs text-3">{label}</span>
      </div>
    </div>
  );
}

/** Ko'rsatkichlar (zavod daromadi yo'q — CLAUDE.md §16). */
function StatTiles() {
  const { t } = useTranslation();
  const session = useSession();
  const usage = useQuery(vendorUsageQuery(session));
  const health = useQuery(vendorHealthQuery(session));
  if (usage.isPending) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-busy>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-32 rounded-[22px]" />
        ))}
      </div>
    );
  }
  if (usage.isError) {
    return (
      <ErrorState
        title={t('smy.ui.loadError')}
        onRetry={() => void usage.refetch()}
        retrying={usage.isFetching}
      />
    );
  }
  const up = health.data ? uptimeParts(health.data.uptimeSec) : null;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Tile icon={<Store />} value={usage.data.shops} label={t('smy.shops')} />
      <Tile icon={<UsersRound />} value={usage.data.agents} label={t('smy.agents')} />
      <Tile icon={<Activity />} value={usage.data.activeUsers30d} label={t('smy.activeUsers')} />
      <Tile
        icon={<Timer />}
        value={up ? t('smy.ui.uptimeShort', { d: up.d, h: up.h }) : '—'}
        label={t('smy.uptime')}
      />
    </div>
  );
}

/** BARFF Diler loyihasi — obuna holati. */
function ProjectCard() {
  const { t } = useTranslation();
  const session = useSession();
  const sub = useQuery(vendorSubscriptionQuery(session));
  if (sub.isPending) return <Skeleton className="h-24 rounded-[22px]" />;
  if (sub.isError) {
    return (
      <ErrorState
        title={t('license.loadError')}
        onRetry={() => void sub.refetch()}
        retrying={sub.isFetching}
      />
    );
  }
  const s = sub.data;
  const on = appsRunning(s.state);
  return (
    <Link
      to="/subscription"
      className="smy-card flex min-h-11 items-center gap-4 rounded-[22px] p-4 transition-colors hover:border-(--smy-neon-line) focus-visible:outline-2 focus-visible:outline-(--primary)"
    >
      <NeonIcon>
        <ShieldCheck />
      </NeonIcon>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-xs text-3">{t('smy.ui.project')}</span>
        <span className="truncate font-semibold text-1">{s.clientName}</span>
        <span className="flex flex-wrap items-center gap-2 text-xs text-3">
          <StatusPill on={on}>{t(`license.states.${s.state}`)}</StatusPill>
          {s.daysLeft >= 0 ? t('smy.ui.daysLeft', { count: s.daysLeft }) : null}
        </span>
      </div>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-3" />
    </Link>
  );
}

/** "Ilovalar" — namunadagi "Ваши приложения" panjarasi. */
function AppsGrid() {
  const { t } = useTranslation();
  const session = useSession();
  const sub = useQuery(vendorSubscriptionQuery(session));
  const usage = useQuery(vendorUsageQuery(session));
  const on = sub.data ? appsRunning(sub.data.state) : true;
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {MANAGED_APPS.map((id) => (
        <li key={id}>
          <Link
            to="/apps/$id"
            params={{ id }}
            className="smy-card flex h-full min-h-11 flex-col gap-3 rounded-[22px] p-4 transition-colors hover:border-(--smy-neon-line) focus-visible:outline-2 focus-visible:outline-(--primary)"
          >
            <div className="flex items-start justify-between gap-2">
              <NeonIcon>
                <AppIcon id={id} />
              </NeonIcon>
              {sub.data ? (
                <StatusPill on={on}>
                  {on ? t('smy.ui.appActive') : t('smy.ui.appStopped')}
                </StatusPill>
              ) : null}
            </div>
            <div className="flex flex-col">
              <span className="font-semibold text-1">{t(`smy.ui.appNames.${id}`)}</span>
              <span className="text-xs text-3">{t(`smy.ui.appDesc.${id}`)}</span>
            </div>
            <span className="text-xs text-2 tabular-nums">
              {usage.data
                ? t('smy.ui.appUsers', { count: appUsers(id, usage.data.usersByRole) })
                : APPS[id].base}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const QUICK = [
  { to: '/subscription', icon: <ShieldCheck />, label: 'nav.subscription' },
  { to: '/payments', icon: <ReceiptText />, label: 'nav.subscriptionPayments' },
  { to: '/usage', icon: <ChartColumn />, label: 'nav.usage' },
  { to: '/control', icon: <SlidersHorizontal />, label: 'nav.control' },
  { to: '/control', icon: <Globe />, label: 'smy.ui.region' },
  { to: '/control', icon: <Trash2 />, label: 'smy.ui.cleanup' },
] as const;

/**
 * B98: SMY Control bosh sahifasi — haqiqiy boshqaruv pulti (mijoz namunasi): tizim holati,
 * ko'rsatkichlar, loyiha (obuna), ilovalar va tezkor amallar.
 */
export function HomePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  return (
    <PageBody className="flex max-w-5xl flex-col gap-6">
      <header className="flex items-center gap-3 pt-2">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm text-3">{t('smy.ui.greeting')}</span>
          <h1 className="truncate text-2xl font-bold text-1">{user?.fullName ?? 'SMY Control'}</h1>
        </div>
        <SmyMark className="size-11" />
      </header>

      <FaceIdPrompt />
      <SystemHero />
      <StatTiles />

      <section aria-labelledby="smy-project" className="flex flex-col gap-3">
        <SectionTitle id="smy-project">{t('smy.ui.project')}</SectionTitle>
        <ProjectCard />
      </section>

      <section aria-labelledby="smy-apps" className="flex flex-col gap-3">
        <SectionTitle id="smy-apps">{t('smy.ui.apps')}</SectionTitle>
        <AppsGrid />
      </section>

      <section aria-labelledby="smy-quick" className="flex flex-col gap-3">
        <SectionTitle id="smy-quick">{t('smy.ui.quick')}</SectionTitle>
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {QUICK.map((q) => (
            <li key={q.label}>
              <Link
                to={q.to}
                className="smy-card flex min-h-24 flex-col items-center justify-center gap-2 rounded-[20px] p-3 text-center transition-colors hover:border-(--smy-neon-line) focus-visible:outline-2 focus-visible:outline-(--primary)"
              >
                <span className="text-(--smy-neon) [&_svg]:size-6">{q.icon}</span>
                <span className="text-xs font-semibold text-1">{t(q.label)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </PageBody>
  );
}
