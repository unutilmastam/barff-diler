import { AuthImage, licenseStatusQuery, useAuth, useSession } from '@barff/core';
import {
  konkursListSchema,
  konkursStatusSchema,
  type KonkursListQuery,
  type KonkursParticipant,
} from '@barff/shared';
import {
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Input,
  PageBody,
  PageHeader,
  Sheet,
  Skeleton,
  SkeletonCard,
  SkeletonGroup,
  StatCard,
} from '@barff/ui';
import { Navigate } from '@tanstack/react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  ChevronLeft,
  ChevronRight,
  Gift,
  ImageOff,
  Megaphone,
  Search,
  Settings2,
  UsersRound,
} from 'lucide-react';
import { lazy, Suspense, useDeferredValue, useState, type ReactNode } from 'react';
import { ParticipantActions } from './ParticipantActions';
import { Prizes } from './Prizes';

const Broadcasts = lazy(() => import('./Broadcasts').then((m) => ({ default: m.Broadcasts })));
const Manage = lazy(() => import('./Manage').then((m) => ({ default: m.Manage })));
type Tab = 'people' | 'prizes' | 'news' | 'manage';

/**
 * B118: Konkurs — SMY Control "Admin ilovasiga chiqarish" yoqsa ko'rinadi: holat, ishtirokchilar
 * (qidiruv, holat, sahifa), rasm. B119: sovg'alar. B121: tasdiqlash/rad/o'chirish, e'lon, nom/sana/
 * matnlar/to'xtatish (ADMIN, OWNER). Bot tokeni va AI kaliti — faqat SMY Control'da.
 */
const STATUS: Record<KonkursParticipant['status'], { label: string; cls: string }> = {
  active: { label: 'Faol', cls: 'bg-success-soft text-success' },
  suspicious: { label: 'Shubhali', cls: 'bg-warning-soft text-warning' },
  cancelled: { label: 'Bekor qilingan', cls: 'bg-danger-soft text-danger' },
};
const CONTEST: Record<string, string> = {
  open: 'Konkurs davom etmoqda',
  before: 'Konkurs hali boshlanmagan',
  after: 'Konkurs yakunlangan',
  paused: 'Konkurs to‘xtatilgan',
};
const FILTERS: { key: KonkursListQuery['status']; label: string }[] = [
  { key: '', label: 'Hammasi' },
  { key: 'active', label: 'Faol' },
  { key: 'suspicious', label: 'Shubhali' },
  { key: 'cancelled', label: 'Bekor' },
];
const dt = new Intl.DateTimeFormat('uz-UZ', {
  timeZone: 'Asia/Tashkent',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : dt.format(d);
};
const num = (n: number) => n.toLocaleString('ru-RU').replace(/\u00a0/g, ' ');

function Participant({ p, onOpen }: { p: KonkursParticipant; onOpen: () => void }) {
  const st = STATUS[p.status];
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-14 w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-primary"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft font-mono text-xs font-semibold text-primary">
          {p.seq}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{p.name}</span>
          <span className="block truncate text-xs text-2">
            {p.code} · {p.phone}
            {p.username ? ` · @${p.username}` : ''}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st.cls}`}>
            {st.label}
          </span>
          <span className="text-xs text-2">{when(p.createdAt)}</span>
        </span>
      </button>
    </li>
  );
}

export function KonkursPage() {
  const session = useSession();
  const { user } = useAuth();
  const license = useQuery({ ...licenseStatusQuery(session, user?.id ?? ''), enabled: !!user });
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<KonkursListQuery['status']>('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<KonkursParticipant | null>(null);
  const [tab, setTab] = useState<Tab>('people');
  const canEdit = user?.role === 'ADMIN' || user?.role === 'OWNER';
  const tabs: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'people', label: 'Ishtirokchilar', icon: <UsersRound aria-hidden size={20} /> },
    { id: 'prizes', label: 'Sovg‘alar', icon: <Gift aria-hidden size={20} /> },
    ...(canEdit
      ? ([
          { id: 'news', label: 'E’lon', icon: <Megaphone aria-hidden size={20} /> },
          { id: 'manage', label: 'Boshqaruv', icon: <Settings2 aria-hidden size={20} /> },
        ] as const)
      : []),
  ];
  const query = useDeferredValue(q.trim());

  const stats = useQuery({
    queryKey: ['konkurs', 'status'],
    queryFn: ({ signal }) => session.request('/konkurs/status', konkursStatusSchema, { signal }),
    refetchInterval: 60_000,
  });
  const list = useQuery({
    queryKey: ['konkurs', 'participants', query, status, page],
    queryFn: ({ signal }) => {
      const p = new URLSearchParams({ q: query, status, page: String(page) });
      return session.request(`/konkurs/participants?${p.toString()}`, konkursListSchema, {
        signal,
      });
    },
    placeholderData: keepPreviousData,
  });

  // SMY Control ruxsatni olib qo'ysa — sahifa yopiladi.
  if (license.data && license.data.konkurs !== true) return <Navigate to="/" replace />;

  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.size)) : 1;

  return (
    <>
      <PageHeader title="Konkurs" />
      <PageBody className="flex max-w-4xl flex-col gap-6">
        {stats.isPending ? (
          <SkeletonGroup>
            <SkeletonCard className="h-28" />
          </SkeletonGroup>
        ) : stats.isError ? (
          <ErrorState
            title="Konkurs ma’lumotlari olinmadi"
            onRetry={() => void stats.refetch()}
            retrying={stats.isFetching}
          />
        ) : (
          <section className="flex flex-col gap-3" aria-label="Konkurs holati">
            <p className="text-sm text-2">
              <span className="font-semibold text-1">{stats.data.title}</span> ·{' '}
              {CONTEST[stats.data.contest] ?? ''}
            </p>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatCard
                label="Ishtirokchilar"
                value={num(stats.data.counts.registered)}
                icon={<UsersRound aria-hidden />}
                tone="primary"
                delta={`+${num(stats.data.counts.last24h)} so‘nggi 24 soatda`}
                trend={stats.data.days.slice(-7).map((d) => d.count)}
              />
              <StatCard label="Faol" value={num(stats.data.counts.active)} tone="info" />
              <StatCard label="Shubhali" value={num(stats.data.counts.suspicious)} tone="warning" />
              <StatCard
                label="Bekor qilingan"
                value={num(stats.data.counts.cancelled)}
                tone="danger"
              />
            </div>
          </section>
        )}

        {/* B123: surilmaydigan, teng bo'lakli yumshoq tugmalar (gorizontal aylantirish yo'q) */}
        <div
          role="tablist"
          aria-label="Konkurs bo‘limlari"
          className="grid gap-1.5 rounded-2xl bg-surface-3 p-1.5 shadow-xs"
          style={{
            gridTemplateColumns: `repeat(${String(tabs.length)}, minmax(0, 1fr))`,
            touchAction: 'manipulation',
          }}
        >
          {tabs.map((x) => {
            const on = tab === x.id;
            return (
              <button
                key={x.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => {
                  setTab(x.id);
                }}
                className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-xs font-semibold transition-[background-color,color,box-shadow] duration-200 select-none focus-visible:shadow-ring focus-visible:outline-none active:scale-[0.97] motion-reduce:transition-none ${
                  on ? 'bg-surface text-primary shadow-md' : 'text-2 hover:text-1'
                }`}
              >
                {x.icon}
                <span className="w-full truncate text-center">{x.label}</span>
              </button>
            );
          })}
        </div>

        {tab === 'people' ? (
          <Card padding="lg" className="flex flex-col gap-4">
            <h2 className="font-heading text-lg">Ishtirokchilar</h2>
            <Input
              type="search"
              inputMode="search"
              aria-label="Qidirish"
              placeholder="Ism, telefon yoki kod"
              iconLeft={<Search aria-hidden size={18} />}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
            <div className="flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <Chip
                  key={f.key || 'all'}
                  selected={status === f.key}
                  onSelectedChange={() => {
                    setStatus(f.key);
                    setPage(1);
                  }}
                >
                  {f.label}
                </Chip>
              ))}
            </div>
            {list.isPending ? (
              <div className="flex flex-col gap-2">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-14 w-full rounded-md" />
                ))}
              </div>
            ) : list.isError ? (
              <ErrorState
                title="Ro‘yxat olinmadi"
                onRetry={() => void list.refetch()}
                retrying={list.isFetching}
              />
            ) : list.data.items.length === 0 ? (
              <EmptyState
                icon={<UsersRound aria-hidden />}
                title={query || status ? 'Hech narsa topilmadi' : 'Hali ishtirokchi yo‘q'}
              />
            ) : (
              <>
                <p className="text-xs text-2">Jami: {num(list.data.total)}</p>
                <ul className="flex flex-col divide-y divide-border" aria-busy={list.isFetching}>
                  {list.data.items.map((p) => (
                    <Participant
                      key={p.id}
                      p={p}
                      onOpen={() => {
                        setOpen(p);
                      }}
                    />
                  ))}
                </ul>
                {pages > 1 ? (
                  <nav className="flex items-center justify-between" aria-label="Sahifalar">
                    <button
                      type="button"
                      aria-label="Oldingi sahifa"
                      disabled={page <= 1}
                      onClick={() => {
                        setPage((n) => n - 1);
                      }}
                      className="grid size-11 place-items-center rounded-full bg-surface-2 disabled:opacity-40"
                    >
                      <ChevronLeft aria-hidden />
                    </button>
                    <span className="text-sm text-2">
                      {page} / {pages}
                    </span>
                    <button
                      type="button"
                      aria-label="Keyingi sahifa"
                      disabled={page >= pages}
                      onClick={() => {
                        setPage((n) => n + 1);
                      }}
                      className="grid size-11 place-items-center rounded-full bg-surface-2 disabled:opacity-40"
                    >
                      <ChevronRight aria-hidden />
                    </button>
                  </nav>
                ) : null}
              </>
            )}
          </Card>
        ) : tab === 'prizes' ? (
          <Prizes canEdit={canEdit} />
        ) : (
          <Suspense fallback={<SkeletonCard className="h-64" />}>
            {tab === 'news' ? <Broadcasts /> : <Manage />}
          </Suspense>
        )}
      </PageBody>

      <Sheet
        open={open !== null}
        onOpenChange={(v) => {
          if (!v) setOpen(null);
        }}
        title={open ? `${open.name} · ${open.code}` : ''}
        description={open ? `${open.phone} · ${when(open.createdAt)}` : undefined}
      >
        {open ? (
          <div className="flex flex-col gap-3">
            {open.photoId ? (
              <AuthImage
                url={`/konkurs/photos/${String(open.photoId)}`}
                alt={`${open.name} rasmi`}
                className="w-full rounded-lg object-contain"
              />
            ) : (
              <EmptyState icon={<ImageOff aria-hidden />} title="Rasm yo‘q" />
            )}
            <p className="text-sm">
              Holati: <span className="font-semibold">{STATUS[open.status].label}</span>
            </p>
            {open.ai ? <p className="text-sm text-2">AI: {open.ai.reason}</p> : null}
            {canEdit ? (
              <ParticipantActions
                key={open.id}
                p={open}
                onDone={() => {
                  setOpen(null);
                }}
              />
            ) : null}
          </div>
        ) : null}
      </Sheet>
    </>
  );
}
