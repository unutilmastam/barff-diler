import { formatTashkentDate, useAuth, useSession } from '@barff/core';
import type { SubscriptionEvent } from '@barff/shared';
import { EmptyState, ErrorState, PageBody, Skeleton, cn } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ChartColumn,
  ChevronRight,
  Cpu,
  Database,
  Globe,
  HardDrive,
  MemoryStick,
  ReceiptText,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  pingHistory,
  vendorPulseQuery,
  vendorSubscriptionQuery,
  vendorSystemQuery,
  vendorUsageQuery,
} from '../api';
import { FaceIdPrompt } from '../face/FaceIdCards';
import { MANAGED_APPS, appUsers, appsRunning, formatBytes, uptimeParts } from './apps';
import { AppIcon, Meter, SectionHead, Sparkline, StatusPill } from './parts';
import '../smy.css';

const timeFmt = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Tashkent',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});
const shortTimeFmt = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Tashkent',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

const linkCard =
  'smy-card smy-link-card flex min-h-11 items-center gap-3 rounded-2xl px-4 py-3.5 text-1';

function initials(name: string | undefined): string {
  const parts = (name ?? 'SMY').trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');
}

function Header() {
  const { t } = useTranslation();
  const { user } = useAuth();
  return (
    <header className="flex items-center justify-between gap-3 pt-2">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="smy-mono text-xs tracking-[0.14em] text-3">SMY CONTROL</span>
        <h1 className="text-2xl font-bold text-1">{t('smy.ui.con.title')}</h1>
      </div>
      <div className="flex items-center gap-2.5">
        <span className="smy-mono rounded-md border border-(--smy-neon-line) bg-(--smy-neon-soft) px-2 py-1 text-xs text-(--smy-neon)">
          {import.meta.env.PROD ? 'PROD' : 'DEV'}
        </span>
        <Link
          to="/settings"
          aria-label={t('smy.ui.con.profile')}
          className="flex size-11 items-center justify-center rounded-xl border border-(--border-strong) bg-(--surface) text-sm font-semibold text-1 focus-visible:outline-2 focus-visible:outline-(--primary)"
        >
          {initials(user?.fullName)}
        </Link>
      </div>
    </header>
  );
}

/** Umumiy holat qatori + 4 ta ko'rsatkich (haqiqiy o'lchovlar). */
function Pulse() {
  const { t } = useTranslation();
  const session = useSession();
  const pulse = useQuery(vendorPulseQuery(session));
  const usage = useQuery(vendorUsageQuery(session));
  const sub = useQuery(vendorSubscriptionQuery(session));
  if (pulse.isPending) {
    return (
      <div className="flex flex-col gap-2.5" aria-busy>
        <Skeleton className="h-16 rounded-2xl" />
        <div className="grid grid-cols-2 gap-2.5">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }
  if (pulse.isError) {
    return (
      <ErrorState
        title={t('smy.ui.loadError')}
        onRetry={() => void pulse.refetch()}
        retrying={pulse.isFetching}
      />
    );
  }
  const h = pulse.data.health;
  const ok = h.db === 'ok' && h.errors24h === 0;
  const running = sub.data ? appsRunning(sub.data.state) : true;
  const up = uptimeParts(h.uptimeSec);
  const pings = pingHistory();
  return (
    <div className="flex flex-col gap-2.5">
      <div
        aria-live="polite"
        className={cn(
          'flex items-center gap-3 rounded-2xl border px-4 py-3.5',
          ok
            ? 'border-(--smy-ok-line) bg-(--smy-ok-soft)'
            : 'border-(--smy-neon-line) bg-(--smy-neon-soft)',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'size-2.5 shrink-0 rounded-full',
            ok ? 'smy-pulse bg-(--smy-ok)' : 'bg-(--smy-neon)',
          )}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-semibold text-1">
            {ok ? t('smy.ui.con.allOk') : t('smy.ui.con.issue')}
          </span>
          <span className="smy-mono truncate text-xs text-2">
            {t('smy.ui.con.checked', { time: timeFmt.format(pulse.data.at) })}
          </span>
        </div>
        <span className={cn('smy-mono text-sm', running ? 'text-(--smy-ok)' : 'text-danger')}>
          {running ? MANAGED_APPS.length : 0}/{MANAGED_APPS.length}
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className="smy-card flex flex-col gap-1.5 rounded-2xl p-3.5">
          <dt className="text-xs text-3">{t('smy.ui.con.uptime')}</dt>
          <dd className="smy-mono text-xl font-bold text-1">
            {up.d}
            <span className="text-sm text-3">d </span>
            {up.h}
            <span className="text-sm text-3">h</span>
          </dd>
          <dd className="smy-mono truncate text-xs text-(--smy-ok)">
            {t('smy.ui.con.since', { date: formatTashkentDate(h.startedAt) })}
          </dd>
        </div>
        <div className="smy-card flex flex-col gap-1.5 rounded-2xl p-3.5">
          <dt className="text-xs text-3">{t('smy.ui.con.ping')}</dt>
          <dd className="smy-mono text-xl font-bold text-1">
            {pulse.data.pingMs}
            <span className="text-sm text-3"> ms</span>
          </dd>
          <dd>
            <Sparkline values={pings} />
          </dd>
        </div>
        <div className="smy-card flex flex-col gap-1.5 rounded-2xl p-3.5">
          <dt className="text-xs text-3">{t('smy.ui.con.active')}</dt>
          <dd className="smy-mono text-xl font-bold text-1">
            {usage.data ? usage.data.activeUsers30d : '—'}
          </dd>
          <dd className="smy-mono truncate text-xs text-3">
            {t('smy.ui.con.activeNote', { agents: usage.data?.agents ?? 0 })}
          </dd>
        </div>
        <div className="smy-card flex flex-col gap-1.5 rounded-2xl p-3.5">
          <dt className="text-xs text-3">{t('smy.ui.con.errors')}</dt>
          <dd
            className={cn(
              'smy-mono text-xl font-bold',
              h.errors24h ? 'text-(--smy-neon)' : 'text-1',
            )}
          >
            {h.errors24h}
          </dd>
          <dd className={cn('smy-mono text-xs', h.db === 'ok' ? 'text-(--smy-ok)' : 'text-danger')}>
            {h.db === 'ok'
              ? h.errors24h
                ? t('smy.dbOk')
                : t('smy.ui.con.clean')
              : t('smy.dbError')}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function Resource({
  icon,
  title,
  used,
  total,
  note,
  extra,
}: {
  icon: ReactNode;
  title: string;
  used: number;
  total: number | null;
  note: string;
  extra?: ReactNode;
}) {
  const { t } = useTranslation();
  const ratio = total ? used / total : 0;
  return (
    <div className="flex flex-col gap-2.5 py-3.5 first:pt-0 last:pb-0">
      <div className="flex items-center gap-2.5">
        <span className="text-(--smy-neon) [&_svg]:size-4.5">{icon}</span>
        <span className="flex-1 text-sm font-medium text-1">{title}</span>
        <span className="smy-mono text-sm text-1">
          {total ? `${String(Math.round(ratio * 100))}%` : formatBytes(used)}
        </span>
      </div>
      {total ? <Meter ratio={ratio} label={title} /> : null}
      <div className="smy-mono flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-3">
        <span>
          {formatBytes(used)}
          {total ? ` / ${formatBytes(total)}` : ''}
          {total ? ` · ${t('smy.ui.con.free', { v: formatBytes(Math.max(0, total - used)) })}` : ''}
        </span>
        <span>{note}</span>
      </div>
      {extra}
    </div>
  );
}

/** B99: hosting resurslari — disk, RAM, protsessor va saqlash tarkibi (serverdan haqiqiy). */
function Resources() {
  const { t } = useTranslation();
  const session = useSession();
  const sys = useQuery(vendorSystemQuery(session));
  if (sys.isPending) return <Skeleton className="h-72 rounded-2xl" />;
  if (sys.isError) {
    return (
      <ErrorState
        title={t('smy.ui.loadError')}
        onRetry={() => void sys.refetch()}
        retrying={sys.isFetching}
      />
    );
  }
  const s = sys.data;
  const cpuRatio = s.cpu.load1 / s.cpu.cores;
  const storage = [
    { key: 'db', icon: <Database aria-hidden />, v: s.storage.databaseBytes },
    { key: 'uploads', icon: <HardDrive aria-hidden />, v: s.storage.uploadsBytes },
    { key: 'backups', icon: <ScrollText aria-hidden />, v: s.storage.backupsBytes },
  ] as const;
  return (
    <div className="flex flex-col gap-2.5">
      <div className="smy-card flex flex-col divide-y divide-(--divider) rounded-2xl p-4">
        <Resource
          icon={<HardDrive aria-hidden />}
          title={t('smy.ui.con.disk')}
          used={s.disk.usedBytes}
          total={s.disk.totalBytes}
          note={t(`smy.ui.con.diskSource.${s.disk.source}`)}
          extra={
            s.disk.files ? (
              <div className="smy-mono flex justify-between text-xs text-3">
                <span>{t('smy.ui.con.files')}</span>
                <span className="text-2">
                  {s.disk.files.used.toLocaleString('ru-RU')}
                  {' / '}
                  {s.disk.files.limit
                    ? s.disk.files.limit.toLocaleString('ru-RU')
                    : t('smy.ui.con.unlimited')}
                </span>
              </div>
            ) : null
          }
        />
        <Resource
          icon={<MemoryStick aria-hidden />}
          title={t('smy.ui.con.ram')}
          used={s.memory.usedBytes}
          total={s.memory.totalBytes}
          note={`${t(`smy.ui.con.ramSource.${s.memory.source}`)} · ${t('smy.ui.con.appRam', { v: formatBytes(s.memory.appBytes) })}`}
        />
        <div className="flex flex-col gap-2.5 pt-3.5">
          <div className="flex items-center gap-2.5">
            <span className="text-(--smy-neon) [&_svg]:size-4.5">
              <Cpu aria-hidden />
            </span>
            <span className="flex-1 text-sm font-medium text-1">{t('smy.ui.con.cpu')}</span>
            <span className="smy-mono text-sm text-1">
              {String(Math.round(Math.min(1, cpuRatio) * 100))}%
            </span>
          </div>
          <Meter ratio={cpuRatio} label={t('smy.ui.con.cpu')} />
          <div className="smy-mono flex justify-between text-xs text-3">
            <span>load {s.cpu.load1.toFixed(2)}</span>
            <span>
              {t('smy.ui.con.cores', { count: s.cpu.cores })} · node {s.node}
            </span>
          </div>
        </div>
      </div>

      <div className="smy-term rounded-2xl px-4 py-3">
        <p className="pb-1 text-xs text-3">{t('smy.ui.con.storage')}</p>
        <ul className="flex flex-col">
          {storage.map((row) => (
            <li key={row.key} className="flex items-center gap-2.5 py-1.5 text-xs">
              <span className="text-(--smy-cyan) [&_svg]:size-4">{row.icon}</span>
              <span className="flex-1 text-2">{t(`smy.ui.con.${row.key}`)}</span>
              <span className="text-1">{row.v === null ? '—' : formatBytes(row.v)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function AppsList() {
  const { t } = useTranslation();
  const session = useSession();
  const sub = useQuery(vendorSubscriptionQuery(session));
  const usage = useQuery(vendorUsageQuery(session));
  const on = sub.data ? appsRunning(sub.data.state) : true;
  return (
    <ul className="smy-card flex flex-col divide-y divide-(--divider) overflow-hidden rounded-2xl">
      {MANAGED_APPS.map((id) => (
        <li key={id}>
          <Link
            to="/apps/$id"
            params={{ id }}
            className="flex min-h-16 items-center gap-3 px-4 py-3 text-1 transition-colors hover:bg-(--surface-3) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--primary)"
          >
            <span
              aria-hidden
              className={cn('size-2 shrink-0 rounded-full', on ? 'bg-(--smy-ok)' : 'bg-danger')}
            />
            <span className="text-(--smy-neon) [&_svg]:size-5">
              <AppIcon id={id} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-semibold">{t(`smy.ui.appNames.${id}`)}</span>
              <span className="smy-mono truncate text-xs text-3">
                /{id}
                {usage.data
                  ? ` · ${t('smy.ui.appUsers', { count: appUsers(id, usage.data.usersByRole) })}`
                  : ''}
              </span>
            </span>
            <span className={cn('smy-mono text-xs', on ? 'text-(--smy-ok)' : 'text-danger')}>
              {on ? t('smy.ui.appActive') : t('smy.ui.appStopped')}
            </span>
            <ChevronRight aria-hidden className="size-4 shrink-0 text-3" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function SubscriptionCard() {
  const { t } = useTranslation();
  const session = useSession();
  const sub = useQuery(vendorSubscriptionQuery(session));
  if (sub.isPending) return <Skeleton className="h-28 rounded-2xl" />;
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
  const days = Math.max(0, s.daysLeft);
  return (
    <Link to="/subscription" className={cn(linkCard, 'flex-col items-stretch gap-3')}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 flex-col">
          <span className="text-sm text-2">{t('smy.ui.con.remaining')}</span>
          <span className="truncate text-xs text-3">{s.clientName}</span>
        </span>
        <span className="smy-mono text-2xl font-bold text-1">
          {days} <span className="text-sm text-3">{t('smy.ui.con.days')}</span>
        </span>
      </div>
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-(--smy-track)">
        <div
          className="smy-bar h-full rounded-full bg-(--smy-cyan)"
          style={{ width: `${String(Math.min(1, days / 31) * 100)}%` }}
        />
      </div>
      <div className="flex items-center justify-between">
        <span className="smy-mono text-xs text-3">
          {t('smy.ui.con.until', { date: formatTashkentDate(s.paidUntil) })}
        </span>
        <StatusPill on={appsRunning(s.state)}>{t(`license.states.${s.state}`)}</StatusPill>
      </div>
    </Link>
  );
}

const EVENT_TONE: Record<SubscriptionEvent['type'], string> = {
  EXTENDED: 'text-(--smy-ok)',
  REACTIVATED: 'text-(--smy-ok)',
  UNLOCKED: 'text-(--smy-ok)',
  FEE_CHANGED: 'text-(--smy-cyan)',
  EXPIRING: 'text-(--smy-neon)',
  GRACE: 'text-(--smy-neon)',
  SUSPENDED: 'text-danger',
  LOCKED: 'text-danger',
  TAMPER_DETECTED: 'text-danger',
};
const EVENT_TAG: Record<SubscriptionEvent['type'], string> = {
  EXTENDED: 'INFO',
  REACTIVATED: 'INFO',
  UNLOCKED: 'INFO',
  FEE_CHANGED: 'INFO',
  EXPIRING: 'WARN',
  GRACE: 'WARN',
  SUSPENDED: 'STOP',
  LOCKED: 'LOCK',
  TAMPER_DETECTED: 'DENY',
};

/** Hodisalar jurnali: server ishga tushgani + obuna hodisalari (haqiqiy yozuvlar). */
function Journal() {
  const { t } = useTranslation();
  const session = useSession();
  const sub = useQuery(vendorSubscriptionQuery(session));
  const pulse = useQuery(vendorPulseQuery(session));
  if (sub.isPending) return <Skeleton className="h-36 rounded-2xl" />;
  if (sub.isError) {
    return (
      <ErrorState
        title={t('smy.ui.loadError')}
        onRetry={() => void sub.refetch()}
        retrying={sub.isFetching}
      />
    );
  }
  const events = sub.data.events.slice(0, 6);
  const h = pulse.data?.health;
  if (events.length === 0 && !h) {
    return <EmptyState icon={<ScrollText aria-hidden />} title={t('smy.ui.con.journalEmpty')} />;
  }
  return (
    <ol className="smy-term flex flex-col gap-0.5 rounded-2xl px-4 py-3 text-xs leading-6">
      {h ? (
        <li className="flex gap-2">
          <span className="shrink-0 text-3">{shortTimeFmt.format(new Date(h.startedAt))}</span>
          <span className="shrink-0 text-(--smy-ok)">BOOT</span>
          <span className="min-w-0 truncate text-2">
            {t('smy.ui.con.started')} · {h.version}
          </span>
        </li>
      ) : null}
      {events.map((e) => (
        <li key={e.id} className="flex gap-2">
          <span className="shrink-0 text-3">{shortTimeFmt.format(new Date(e.createdAt))}</span>
          <span className={cn('shrink-0', EVENT_TONE[e.type])}>{EVENT_TAG[e.type]}</span>
          <span className="min-w-0 truncate text-2">{t(`smy.eventTypes.${e.type}`)}</span>
        </li>
      ))}
    </ol>
  );
}

const COMMANDS = [
  { to: '/subscription', icon: <ShieldCheck />, label: 'nav.subscription' },
  { to: '/payments', icon: <ReceiptText />, label: 'nav.subscriptionPayments' },
  { to: '/usage', icon: <ChartColumn />, label: 'nav.usage' },
  { to: '/control', icon: <SlidersHorizontal />, label: 'nav.control' },
  { to: '/control', icon: <Globe />, label: 'smy.ui.region' },
  { to: '/control', icon: <Trash2 />, label: 'smy.ui.cleanup' },
] as const;

/**
 * B99: SMY Control bosh sahifasi — operatsion konsol (mijoz tasdiqlagan konsept): holat,
 * javob vaqti, hosting resurslari (disk, RAM), ilovalar, obuna, jurnal, buyruqlar.
 */
export function HomePage() {
  const { t } = useTranslation();
  return (
    <PageBody className="flex max-w-5xl flex-col gap-5">
      <Header />
      <FaceIdPrompt />
      <Pulse />

      <section aria-labelledby="smy-res" className="flex flex-col gap-2.5">
        <SectionHead id="smy-res" title={t('smy.ui.con.resources')} aside="hosting" />
        <Resources />
      </section>

      <section aria-labelledby="smy-apps" className="flex flex-col gap-2.5">
        <SectionHead id="smy-apps" title={t('smy.ui.apps')} />
        <AppsList />
      </section>

      <section aria-labelledby="smy-sub" className="flex flex-col gap-2.5">
        <SectionHead id="smy-sub" title={t('smy.ui.con.subscription')} aside="BARFF" />
        <SubscriptionCard />
      </section>

      <section aria-labelledby="smy-log" className="flex flex-col gap-2.5">
        <SectionHead
          id="smy-log"
          title={t('smy.ui.con.journal')}
          aside={<span className="text-(--smy-cyan)">● {t('smy.ui.con.live')}</span>}
        />
        <Journal />
      </section>

      <section aria-labelledby="smy-cmd" className="flex flex-col gap-2.5">
        <SectionHead id="smy-cmd" title={t('smy.ui.con.commands')} />
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {COMMANDS.map((c) => (
            <li key={c.label}>
              <Link to={c.to} className={cn(linkCard, 'h-full')}>
                <span className="text-(--smy-neon) [&_svg]:size-5">{c.icon}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{t(c.label)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </PageBody>
  );
}
