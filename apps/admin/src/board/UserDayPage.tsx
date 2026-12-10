import { useSession } from '@barff/core';
import { ACTIVITY_METRICS } from '@barff/shared';
import {
  Card,
  EmptyState,
  Input,
  MapView,
  Money,
  PageBody,
  PageHeader,
  StatusBadge,
  buttonClass,
  cn,
  type MapLine,
  type MapMarkerData,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { ArrowLeft, Clock, ShoppingCart } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { tashkentDay } from '../dispatch/api';
import { QueryState } from '../finance/common';
import { userDayQuery } from './api';
import {
  DEFAULT_CENTER,
  MAPS_KEY,
  fmtTime,
  useEventLabel,
  useMapLabels,
  useMetricText,
} from './format';
import { Person } from './Person';

function pickString(v: unknown, key: string): string {
  if (v && typeof v === 'object' && key in v) {
    const x = (v as Record<string, unknown>)[key];
    if (typeof x === 'string') return x;
  }
  return '';
}

/** Xodim kuni (docs/15 §A2): ko'rsatkichlar, vaqt chizig'i, xarita (tashriflar / iz). */
export function UserDayPage() {
  const { t } = useTranslation();
  const session = useSession();
  const id = pickString(useParams({ strict: false }), 'id');
  const initial = pickString(useSearch({ strict: false }), 'date');
  const [date, setDate] = useState(() =>
    /^\d{4}-\d{2}-\d{2}$/.test(initial) ? initial : tashkentDay(),
  );
  const q = useQuery({ ...userDayQuery(session, id, date), enabled: id !== '' });
  const label = useEventLabel();
  const metric = useMetricText();
  const mapLabels = useMapLabels();

  const markers = useMemo<MapMarkerData[]>(
    () =>
      (q.data?.visits ?? []).map((v) => ({
        id: `${v.shopId}:${String(v.n)}`,
        lat: v.lat,
        lng: v.lng,
        label: `${String(v.n)}. ${v.name} · ${fmtTime(v.at)}`,
        tone: 'primary',
        size: 1,
      })),
    [q.data?.visits],
  );
  const lines = useMemo<MapLine[]>(
    () =>
      q.data && q.data.track.length > 1
        ? [{ id: 'track', points: q.data.track, tone: 'info' }]
        : [],
    [q.data],
  );
  const center =
    markers[0] ??
    (q.data?.track[0] ? { lat: q.data.track[0][0], lng: q.data.track[0][1] } : DEFAULT_CENTER);

  return (
    <>
      <PageHeader
        leading={
          <Link
            to="/activity"
            aria-label={t('board.back')}
            className={cn(buttonClass('ghost'), 'size-11 shrink-0 px-0')}
          >
            <ArrowLeft aria-hidden className="size-5" />
          </Link>
        }
        title={q.data?.user.name ?? t('board.activity.title')}
        subtitle={q.data ? t(`roles.${q.data.user.role}`) : undefined}
        actions={
          <Input
            type="date"
            label={t('board.day.date')}
            value={date}
            max={tashkentDay()}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
          />
        }
      />
      <PageBody className="space-y-4">
        <QueryState
          pending={q.isPending}
          error={q.isError ? q.error : null}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
        >
          {() => {
            if (!q.data) return null;
            const d = q.data;
            const hasMap = markers.length > 0 || lines.length > 0;
            return (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                <div className="flex flex-col gap-4">
                  <Card padding="lg" className="flex flex-col gap-3">
                    <div className="flex items-center gap-3">
                      <Person name={d.user.name} avatarUrl={d.user.avatarUrl} className="size-12" />
                      <p className="text-sm text-2">
                        {d.user.firstAt && d.user.lastAt
                          ? t('board.day.worked', {
                              from: fmtTime(d.user.firstAt),
                              to: fmtTime(d.user.lastAt),
                            })
                          : t('board.activity.noActions')}
                      </p>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                      {ACTIVITY_METRICS[d.user.group].map((k) => (
                        <div key={k} className="flex items-baseline justify-between gap-2">
                          <dt className="text-xs text-3">{t(`board.metric.${k}`)}</dt>
                          <dd className="font-semibold tabular-nums">
                            {metric(k, d.user.metrics[k])}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </Card>
                  <Card padding="lg" className="flex flex-col gap-3">
                    <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                      <Clock aria-hidden className="size-4.5 text-3" />
                      {t('board.day.timeline')}
                    </h2>
                    {d.timeline.length === 0 ? (
                      <p className="text-sm text-3">{t('board.activity.noActions')}</p>
                    ) : (
                      <ol className="relative flex flex-col gap-3 border-l-2 border-border pl-4">
                        {d.timeline.map((e) => (
                          <li key={e.id} className="relative">
                            <span
                              aria-hidden
                              className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-surface bg-primary"
                            />
                            <p className="text-sm">
                              <span className="mr-2 text-xs text-3 tabular-nums">
                                {fmtTime(e.at)}
                              </span>
                              <span className="font-semibold">{label(e.action)}</span>
                            </p>
                            <p className="text-xs text-2">
                              {e.orderId ? (
                                <Link
                                  to="/orders/$id"
                                  params={{ id: e.orderId }}
                                  className="hover:underline"
                                >
                                  {e.summary}
                                </Link>
                              ) : (
                                e.summary
                              )}
                              {e.amount !== null ? (
                                <>
                                  {' · '}
                                  <Money value={e.amount} />
                                </>
                              ) : null}
                            </p>
                          </li>
                        ))}
                      </ol>
                    )}
                  </Card>
                </div>
                <div className="flex flex-col gap-4">
                  {hasMap ? (
                    <MapView
                      apiKey={MAPS_KEY}
                      center={center}
                      zoom={13}
                      markers={markers}
                      lines={lines}
                      fitMarkers
                      labels={mapLabels}
                      className="h-80 lg:h-[28rem]"
                    />
                  ) : null}
                  <Card padding="lg" className="flex flex-col gap-3">
                    <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                      <ShoppingCart aria-hidden className="size-4.5 text-3" />
                      {t('board.day.orders', { count: d.orders.length })}
                    </h2>
                    {d.orders.length === 0 ? (
                      <EmptyState
                        icon={<ShoppingCart aria-hidden />}
                        title={t('board.day.noOrders')}
                        className="py-6"
                      />
                    ) : (
                      <ul className="flex flex-col divide-y divide-border">
                        {d.orders.map((o) => (
                          <li key={o.id}>
                            <Link
                              to="/orders/$id"
                              params={{ id: o.id }}
                              className="flex min-h-12 items-center gap-3 py-2 hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
                            >
                              <span className="w-12 shrink-0 text-xs text-3 tabular-nums">
                                {fmtTime(o.at)}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold">
                                  {o.shopName}
                                </span>
                                <span className="font-mono text-[11px] text-3">{o.number}</span>
                              </span>
                              <StatusBadge status={o.status} size="sm" />
                              <Money value={o.total} className="shrink-0 text-sm font-semibold" />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                </div>
              </div>
            );
          }}
        </QueryState>
      </PageBody>
    </>
  );
}
