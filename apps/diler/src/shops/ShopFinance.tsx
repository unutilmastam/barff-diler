import { errorMessage, openPdf, useSession } from '@barff/core';
import { CURRENCY_SUFFIX, formatMoney, shopFinanceSchema, type ShopFinance } from '@barff/shared';
import { Button, Card, ErrorState, Money, MoneyInput, Sheet, Skeleton, cn, toast } from '@barff/ui';
import { queryOptions, useQueryClient, useQuery } from '@tanstack/react-query';
import { FileText, Lock, Pencil, ReceiptText } from 'lucide-react';
import { patchShop } from './api';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const shopFinanceQuery = (session: ReturnType<typeof useSession>, shopId: string) =>
  queryOptions({
    queryKey: ['agent', 'shop-finance', shopId],
    queryFn: ({ signal }) =>
      session.request(`/shops/${shopId}/finance`, shopFinanceSchema, { signal }),
  });

const tashkentToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date());

const dtf = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Tashkent',
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
});

/**
 * Magazin moliyasi (B17, docs/10 §A, docs/13 §6): qarz, limit, mavjud kredit, oxirgi
 * harakatlar va akt-sverka PDF — magazin egasiga ulashish uchun.
 */
export function ShopFinanceCard({ shopId, shopName }: { shopId: string; shopName: string }) {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery(shopFinanceQuery(session, shopId));
  const [all, setAll] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [editLimit, setEditLimit] = useState(false);

  const sharePdf = async () => {
    const to = tashkentToday();
    const path = `/shops/${shopId}/reconciliation.pdf?from=${to.slice(0, 4)}-01-01&to=${to}`;
    setSharing(true);
    try {
      const blob = await session.download(path);
      const file = new File([blob], `akt-sverka-${shopName}.pdf`, { type: 'application/pdf' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: t('shopFinance.actTitle') });
      } else {
        await openPdf(session, path);
      }
    } catch (e) {
      // Ulashish oynasini yopish — xato emas.
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        toast.error(errorMessage(t, e));
      }
    } finally {
      setSharing(false);
    }
  };

  if (q.isPending) {
    return (
      <Card padding="md" className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-16" />
        <Skeleton className="h-24" />
      </Card>
    );
  }
  if (q.isError) {
    return (
      <Card padding="md">
        <ErrorState
          title={t('shopFinance.loadError')}
          description={errorMessage(t, q.error)}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
        />
      </Card>
    );
  }
  const f: ShopFinance = q.data;
  const used = f.creditLimit > 0 ? Math.min(100, Math.round((f.debt / f.creditLimit) * 100)) : 0;
  const rows = all ? f.rows : f.rows.slice(0, 5);

  return (
    <Card padding="md" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-base font-bold">{t('shopFinance.title')}</h2>
        <Button
          variant="secondary"
          size="sm"
          loading={sharing}
          iconLeft={<FileText aria-hidden />}
          onClick={() => void sharePdf()}
        >
          {t('shopFinance.act')}
        </Button>
      </div>
      {f.creditBlocked ? (
        <p
          role="status"
          className="flex items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm font-semibold text-danger"
        >
          <Lock aria-hidden className="size-4 shrink-0" />
          {t('shopFinance.blocked')}
        </p>
      ) : null}
      {/* B79: katta shrift / tor ekranda ham summa kartadan chiqmasin. */}
      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <p className="text-xs text-3">
            {f.advance > 0 ? t('shopFinance.advance') : t('shopFinance.debt')}
          </p>
          <FinanceSum
            value={f.advance > 0 ? f.advance : f.debt}
            className={f.advance > 0 ? 'text-success' : f.debt > 0 ? 'text-danger' : 'text-1'}
          />
        </div>
        <div className="min-w-0 text-right">
          <p className="text-xs text-3">{t('shopFinance.available')}</p>
          <FinanceSum value={f.creditBlocked ? 0 : f.available} className="text-1" />
        </div>
      </div>
      {f.creditLimit > 0 ? (
        <div className="flex flex-col gap-1">
          <div
            className="h-2 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={used}
            aria-label={t('shopFinance.limitUsed')}
          >
            <div
              className={cn(
                'h-full rounded-full',
                used >= 90 ? 'bg-danger' : used >= 60 ? 'bg-warning' : 'bg-success',
              )}
              style={{ width: `${String(used)}%` }}
            />
          </div>
          <p className="text-xs text-3">
            {t('shopFinance.limit', { sum: formatMoney(f.creditLimit) })}
          </p>
        </div>
      ) : (
        <p className="text-xs text-3">{t('shopFinance.noLimit')}</p>
      )}
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        iconLeft={<Pencil aria-hidden />}
        onClick={() => {
          setEditLimit(true);
        }}
      >
        {t('shopFinance.editLimit')}
      </Button>
      {editLimit ? (
        <LimitSheet
          shopId={shopId}
          current={f.creditLimit}
          onClose={() => {
            setEditLimit(false);
          }}
        />
      ) : null}
      <div className="flex flex-col">
        <h3 className="text-sm font-semibold text-2">{t('shopFinance.movements')}</h3>
        {f.rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-3">
            <ReceiptText aria-hidden className="size-6" />
            {t('shopFinance.empty')}
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((r, i) => (
              <li
                key={`${r.date}-${String(i)}`}
                className="flex items-center justify-between gap-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {t(`shopFinance.kind.${r.kind}`)} · {r.ref}
                  </p>
                  <p className="text-xs text-3 tabular-nums">{dtf.format(new Date(r.date))}</p>
                </div>
                <span
                  className={cn(
                    'shrink-0 text-sm font-semibold tabular-nums',
                    r.amount < 0 ? 'text-success' : 'text-1',
                  )}
                >
                  {r.amount > 0 ? '+' : '−'}
                  {formatMoney(Math.abs(r.amount))}
                </span>
              </li>
            ))}
          </ul>
        )}
        {f.rows.length > 5 ? (
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => {
              setAll((v) => !v);
            }}
          >
            {all ? t('shopFinance.less') : t('shopFinance.more', { count: f.rows.length })}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

/** B70: agent magazin qarz limitini o'zgartiradi (o'zi qo'shgani — darhol, boshqasiniki — admin tasdig'i). */
function LimitSheet({
  shopId,
  current,
  onClose,
}: {
  shopId: string;
  current: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [value, setValue] = useState<number | null>(current);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const res = await patchShop(session, shopId, { creditLimit: value ?? 0 });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['agent', 'shop-finance', shopId] }),
        qc.invalidateQueries({ queryKey: ['shops'] }),
      ]);
      if (res.applied) toast.success(t('shopFinance.limitSaved'));
      else toast.info(t('shops.form.requestSent'));
      onClose();
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      side="bottom"
      title={t('shopFinance.editLimit')}
    >
      <form
        className="flex flex-col gap-4 pb-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <MoneyInput
          label={t('shops.form.creditLimit')}
          hint={t('shops.form.creditLimitHint')}
          value={value}
          onValueChange={setValue}
        />
        <Button type="submit" size="lg" fullWidth loading={busy}>
          {t('shops.form.save')}
        </Button>
      </form>
    </Sheet>
  );
}

/** Raqam katta, "so'm" kichik — uzun summa ikki qatorga bo'linadi, kartadan chiqmaydi. */
function FinanceSum({ value, className }: { value: number; className: string }) {
  return (
    <p
      className={cn('flex flex-wrap items-baseline gap-x-1 [.text-right>&]:justify-end', className)}
    >
      <Money
        value={value}
        suffix={false}
        className="font-display text-[clamp(1.05rem,5.4vw,1.25rem)] leading-tight font-bold"
      />
      {/* Matnda bo'sh joy saqlansin ("0 so'm") — ko'rinishda flex oralig'i. */}{' '}
      <span className="text-sm font-semibold">{CURRENCY_SUFFIX}</span>
    </p>
  );
}
