import { errorMessage, useSession } from '@barff/core';
import {
  addDays,
  bonusReportSchema,
  formatAmount,
  tashkentDate,
  toIsoDay,
  type BonusReportOrder,
} from '@barff/shared';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Money,
  SegmentedControl,
  Sheet,
  Skeleton,
  toast,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, ClipboardList, FileSpreadsheet, FileText, Gift, Store } from 'lucide-react';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const InvoiceSheet = lazy(() =>
  import('@barff/core/receipt').then((m) => ({ default: m.InvoiceSheet })),
);

const PERIODS = ['today', 'week', 'month', 'prevMonth'] as const;
type PeriodKey = (typeof PERIODS)[number];

/** Davr (Toshkent kuni bo'yicha): bugun, 7 kun, shu oy, o'tgan oy. */
function periodOf(key: PeriodKey, now = new Date()): { from: string; to: string } {
  const today = tashkentDate(now);
  const iso = toIsoDay(today);
  if (key === 'today') return { from: iso, to: iso };
  if (key === 'week') return { from: toIsoDay(addDays(today, -6)), to: iso };
  const first = { y: today.y, m: today.m, d: 1 };
  if (key === 'month') return { from: toIsoDay(first), to: iso };
  const lastPrev = addDays(first, -1);
  return { from: toIsoDay({ ...lastPrev, d: 1 }), to: toIsoDay(lastPrev) };
}

const DATE_TIME = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Tashkent',
});

const noOf = (o: BonusReportOrder) => (o.invoiceNo != null ? String(o.invoiceNo) : o.number);

/**
 * B91: agentning bonuslari — bosh ekrandagi "Bonuslar" kartasini bosganda to'liq oyna. Davr bo'yicha jami
 * blok va qiymati (so'm), mahsulot bo'yicha, har bir buyurtma bonusi va bonus nakladnoyi,
 * butun ro'yxat PDF / Excel.
 */
export function BonusesSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const [key, setKey] = useState<PeriodKey>('month');
  const [open, setOpen] = useState<BonusReportOrder | null>(null);
  const [busy, setBusy] = useState<'pdf' | 'xlsx' | null>(null);
  const period = periodOf(key);
  const qs = `from=${period.from}&to=${period.to}`;
  const q = useQuery({
    queryKey: ['agent', 'bonuses', period.from, period.to],
    queryFn: ({ signal }) => session.request(`/bonuses?${qs}`, bonusReportSchema, { signal }),
  });

  const download = async (format: 'pdf' | 'xlsx') => {
    setBusy(format);
    try {
      const blob = await session.download(`/bonuses?${qs}&format=${format}`);
      const { shareOrDownload } = await import('@barff/core/receipt');
      const name = `bonuslar-${period.from}${period.from === period.to ? '' : `_${period.to}`}`;
      const r = await shareOrDownload(blob, `${name}.${format}`, t('bonusPage.title'));
      if (r === 'downloaded') toast.success(t('bonusPage.saved'));
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setBusy(null);
    }
  };

  let body: ReactNode;
  if (q.isPending) {
    body = (
      <div className="grid gap-3" aria-busy="true">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-40" />
        <Skeleton className="h-64" />
      </div>
    );
  } else if (q.isError) {
    body = (
      <ErrorState
        title={t('bonusPage.loadError')}
        description={errorMessage(t, q.error)}
        retryLabel={t('common.retry')}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      />
    );
  } else if (q.data.orders.length === 0) {
    body = (
      <EmptyState
        icon={<Gift aria-hidden />}
        title={t('bonusPage.emptyTitle')}
        description={t('bonusPage.emptyText')}
      />
    );
  } else {
    const r = q.data;
    body = (
      <>
        <section
          aria-live="polite"
          className="relative overflow-hidden rounded-2xl bg-grad-primary p-5 text-on-primary shadow-primary"
        >
          <Gift
            aria-hidden
            className="pointer-events-none absolute -right-4 -bottom-6 size-36 opacity-15"
          />
          <p className="text-sm font-semibold opacity-90">{t('bonusPage.totalPacks')}</p>
          <p
            data-testid="bonus-page-packs"
            className="font-heading text-[40px] leading-tight font-extrabold tabular-nums"
          >
            {t('units.packs', { count: r.totals.packs })}
          </p>
          <p className="mt-1 text-sm font-semibold opacity-90">{t('bonusPage.totalValue')}</p>
          <span data-testid="bonus-page-value">
            <Money value={r.totals.value} className="font-heading text-2xl font-extrabold" />
          </span>
        </section>

        <div className="grid grid-cols-2 gap-2">
          <Tile icon={<ClipboardList aria-hidden />} label={t('bonusPage.orders')}>
            {r.totals.orders}
          </Tile>
          <Tile icon={<Store aria-hidden />} label={t('bonusPage.shops')}>
            {r.totals.shops}
          </Tile>
        </div>

        <Card className="flex flex-col gap-2">
          <h2 className="font-heading text-md font-bold">{t('bonusPage.byProduct')}</h2>
          <ul className="flex flex-col divide-y divide-border">
            {r.products.map((p) => (
              <li key={p.productId} className="flex min-h-12 items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {p.name} {formatAmount(p.volumeMl, p.measureUnit)}
                  </span>
                  <span className="block text-xs text-3">
                    {t('bonusPage.inOrders', { count: p.orders })}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-bold text-success tabular-nums">
                    +{t('units.packs', { count: p.packs })}
                  </span>
                  <Money value={p.value} className="block text-xs text-2" />
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="flex flex-col gap-2">
          <h2 className="font-heading text-md font-bold">
            {t('bonusPage.list', { count: r.orders.length })}
          </h2>
          <ul className="flex flex-col divide-y divide-border">
            {r.orders.map((o) => (
              <li key={o.orderId}>
                <button
                  type="button"
                  aria-label={`${t('bonusPage.invoice')} № ${noOf(o)}`}
                  onClick={() => {
                    setOpen(o);
                  }}
                  className="flex min-h-14 w-full items-center gap-3 py-2 text-left focus-visible:shadow-ring focus-visible:outline-none active:bg-surface-2"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-md bg-success-soft text-success">
                    <Gift aria-hidden className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{o.shopName}</span>
                    <span className="block truncate text-xs text-3">
                      {o.lines
                        .map(
                          (l) =>
                            `${l.name} ${formatAmount(l.volumeMl, l.measureUnit)} × ${String(l.packs)}`,
                        )
                        .join(', ')}
                    </span>
                    <span className="block truncate text-xs text-3 tabular-nums">
                      № {noOf(o)} · {DATE_TIME.format(new Date(o.createdAt))}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-bold text-success tabular-nums">
                      +{t('units.packs', { count: o.packs })}
                    </span>
                    <Money value={o.value} className="block text-xs text-2" />
                  </span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-3" />
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            size="lg"
            loading={busy === 'pdf'}
            iconLeft={<FileText aria-hidden className="size-5" />}
            onClick={() => void download('pdf')}
          >
            {t('bonusPage.pdf')}
          </Button>
          <Button
            variant="secondary"
            size="lg"
            loading={busy === 'xlsx'}
            iconLeft={<FileSpreadsheet aria-hidden className="size-5" />}
            onClick={() => void download('xlsx')}
          >
            Excel
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <Sheet
        open
        onOpenChange={(o) => {
          if (!o) onClose();
        }}
        side="bottom"
        title={t('bonusPage.title')}
        className="h-[94dvh] max-h-[94dvh]"
      >
        <div data-testid="bonus-sheet" className="flex flex-col gap-3 pb-4">
          <SegmentedControl
            aria-label={t('bonusPage.period')}
            fullWidth
            className="[&_button]:px-1 [&_button]:text-[13px] [&_button]:whitespace-nowrap"
            value={key}
            onValueChange={(v) => {
              const next = PERIODS.find((x) => x === v);
              if (next) setKey(next);
            }}
            items={PERIODS.map((x) => ({ value: x, label: t(`bonusPage.periods.${x}`) }))}
          />
          {body}
        </div>
      </Sheet>
      {open ? (
        <Suspense fallback={null}>
          <InvoiceSheet
            bonus
            orderId={open.orderId}
            number={noOf(open)}
            onClose={() => {
              setOpen(null);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}

function Tile({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-1">
      <span className="flex items-center gap-1.5 text-xs text-3 [&_svg]:size-4 [&_svg]:text-primary">
        {icon}
        {label}
      </span>
      <span className="font-display text-xl font-extrabold tabular-nums">{children}</span>
    </Card>
  );
}
