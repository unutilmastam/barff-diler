import {
  BonusTag,
  errorMessage,
  itemKey,
  pickUzRuName,
  useCatalogFormat,
  useSession,
} from '@barff/core';
import {
  splitUnits,
  totalUnits,
  type WarehouseOrderDetail,
  type WarehouseOrderLine,
} from '@barff/shared';
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  PageBody,
  PageHeader,
  PhotoCapture,
  ProductArt,
  Skeleton,
  StatusBadge,
  Stepper,
  Textarea,
  buttonClass,
  cn,
  toast,
  useMediaQuery,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, Check, FileText, MessageSquareText, TriangleAlert, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useInvoiceSheet } from './useInvoiceSheet';
import {
  loadMarks,
  orderQuery,
  saveMarks,
  uploadPackedPhoto,
  type PickMark,
  type PickMarks,
} from './api';
import { CourierSheet, type CourierTarget } from './CourierSheet';
import { slotText, useDayLabel } from './format';
import { StartPickButton } from './StartPickButton';
import { useOrderTransition } from './useOrderTransition';

function useParamId(): string {
  const params: unknown = useParams({ strict: false });
  if (params && typeof params === 'object' && 'id' in params) {
    const v = params.id;
    if (typeof v === 'string') return v;
  }
  return '';
}

/** Ombor → Yig'ish (preview.html "Ombor planshet"): qatorlarni belgilash, kamomad, "Tayyor". */
export function PickPage() {
  const { t } = useTranslation();
  const session = useSession();
  const orderId = useParamId();
  const q = useQuery(orderQuery(session, orderId));

  const back = (
    <Link to="/" aria-label={t('ombor.back')} className={buttonClass('ghost', 'sm')}>
      <ArrowLeft aria-hidden className="size-5" />
    </Link>
  );

  if (q.isPending) {
    return (
      <>
        <PageHeader title={t('ombor.pick.title')} leading={back} />
        <PageBody>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_270px]" aria-busy="true">
            <div className="grid gap-2">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-24 w-full" />
              ))}
            </div>
            <Skeleton className="h-64 w-full" />
          </div>
        </PageBody>
      </>
    );
  }
  if (q.isError) {
    return (
      <>
        <PageHeader title={t('ombor.pick.title')} leading={back} />
        <PageBody>
          <ErrorState
            title={t('ombor.pick.loadError')}
            description={errorMessage(t, q.error)}
            onRetry={() => void q.refetch()}
            retrying={q.isFetching}
          />
        </PageBody>
      </>
    );
  }
  // Kalit — buyurtma: boshqa buyurtmaga o'tilsa belgilar qaytadan o'qiladi.
  return <PickView key={q.data.id} order={q.data} back={back} />;
}

/** Planshet yotiq (≥ 1024px): yon panel (preview.html "Ombor planshet"). */
const MQ_WIDE = '(min-width: 1024px)';

/** Buyurtmadagi miqdor — DONADA (blok + dona, SAVOLLAR #128). */
const needOf = (line: WarehouseOrderLine) =>
  totalUnits(line.qtyPacks, line.qtyLoose, line.packSize);

/**
 * Serverdagi picked_qty dan (boshqa planshetda belgilangan bo'lsa) ham holat chiqaramiz.
 * Belgidagi `picked` — DONADA.
 */
function markOf(line: WarehouseOrderLine, marks: PickMarks): PickMark | undefined {
  const local = marks[line.productId];
  if (local) return local;
  if (line.pickedQty === null) return undefined;
  const picked = totalUnits(line.pickedQty, line.pickedLoose ?? 0, line.packSize);
  if (picked >= needOf(line)) return { kind: 'ok' };
  return { kind: 'issue', picked, note: line.pickNote ?? '' };
}

function PickView({ order, back }: { order: WarehouseOrderDetail; back: ReactNode }) {
  const { t, i18n } = useTranslation();
  const fmt = useCatalogFormat();
  const session = useSession();
  const navigate = useNavigate();
  const dayLabel = useDayLabel();
  const [marks, setMarksState] = useState<PickMarks>(() => loadMarks(order.id));
  const [issueFor, setIssueFor] = useState<WarehouseOrderLine | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [uploading, setUploading] = useState(false);
  const [courierFor, setCourierFor] = useState<CourierTarget | null>(null);
  // B38: "Tayyor" dan keyin kuryer tanlash avtomatik ochiladi (yangilangan buyurtma bilan).
  const [offerCourier, setOfferCourier] = useState(false);

  const wide = useMediaQuery(MQ_WIDE);
  const editable = order.status === 'PICKING';
  const setMarks = (next: PickMarks) => {
    setMarksState(next);
    saveMarks(order.id, next);
  };
  const setMark = (productId: string, mark: PickMark | null) => {
    const next: PickMarks = Object.fromEntries(
      Object.entries(marks).filter(([k]) => k !== productId),
    );
    if (mark) next[productId] = mark;
    setMarks(next);
  };

  // B75: bonus qatorlari alohida (bepul) — yig'ish belgilari va kamomad faqat pullik qatorlarda.
  const lines = order.items.filter((l) => l.isBonus !== true);
  const bonusLines = order.items.filter((l) => l.isBonus === true);
  const marked = lines.map((l) => ({
    line: l,
    mark: editable || order.status === 'PICK_ISSUE' ? markOf(l, marks) : undefined,
  }));
  const done = marked.filter((m) => m.mark).length;
  const issues = marked.filter(
    (m): m is { line: WarehouseOrderLine; mark: Extract<PickMark, { kind: 'issue' }> } =>
      m.mark?.kind === 'issue',
  );
  const allOk = lines.length > 0 && marked.every((m) => m.mark?.kind === 'ok');
  const progress = lines.length > 0 ? Math.round((done / lines.length) * 100) : 0;

  const finish = useOrderTransition({
    onSuccess: ({ body }) => {
      setMarks({});
      if (body.to === 'READY') {
        toast.success(t('ombor.pick.readyDone', { number: order.number }));
        setOfferCourier(true);
      } else if (body.to === 'PICK_ISSUE') {
        toast.success(t('ombor.pick.issueSent'));
      } else {
        toast.success(t('ombor.pick.continued'));
      }
    },
  });

  const sendReady = async () => {
    let photoKey: string | undefined;
    if (photo) {
      setUploading(true);
      try {
        photoKey = (await uploadPackedPhoto(session, photo)).key;
      } catch (e) {
        toast.error(errorMessage(t, e));
        return;
      } finally {
        setUploading(false);
      }
    }
    finish.mutate({
      order,
      body: {
        to: 'READY',
        items: lines.map((l) => ({ productId: l.productId, pickedUnits: needOf(l) })),
        ...(photoKey ? { photoKey } : {}),
      },
    });
  };

  const sendIssue = () => {
    finish.mutate({
      order,
      body: {
        to: 'PICK_ISSUE',
        items: marked.map(({ line, mark }) =>
          mark?.kind === 'issue'
            ? {
                productId: line.productId,
                pickedUnits: mark.picked,
                ...(mark.note.trim() ? { note: mark.note.trim() } : {}),
              }
            : { productId: line.productId, pickedUnits: needOf(line) },
        ),
      },
    });
  };

  const invoice = useInvoiceSheet();
  const invoiceButton = (
    <Button
      variant="secondary"
      fullWidth
      iconLeft={<FileText aria-hidden />}
      onClick={() => {
        invoice.open(order.id, order.number);
      }}
    >
      {t('ombor.invoice')}
    </Button>
  );

  let primary = null;
  if (order.status === 'NEW' || order.status === 'CONFIRMED') {
    primary = order.allowedTransitions.includes('PICKING') ? (
      <StartPickButton order={order} fullWidth size="lg" />
    ) : null;
  } else if (editable && issues.length > 0) {
    primary = (
      <Button
        fullWidth
        size="lg"
        variant="danger"
        loading={finish.isPending}
        disabled={done < lines.length}
        iconLeft={<TriangleAlert aria-hidden />}
        onClick={sendIssue}
      >
        {t('ombor.pick.sendIssue')}
      </Button>
    );
  } else if (editable) {
    primary = (
      <Button
        fullWidth
        size="lg"
        tone="ready"
        loading={finish.isPending || uploading}
        disabled={!allOk}
        iconLeft={<Icon.PickList aria-hidden />}
        onClick={() => void sendReady()}
      >
        {t('ombor.pick.ready')}
      </Button>
    );
  } else if (order.status === 'PICK_ISSUE' && order.allowedTransitions.includes('PICKING')) {
    primary = (
      <Button
        fullWidth
        size="lg"
        variant="secondary"
        loading={finish.isPending}
        onClick={() => {
          finish.mutate({ order, body: { to: 'PICKING' } });
        }}
      >
        {t('ombor.pick.continueReduced')}
      </Button>
    );
  } else if (order.status === 'READY' && order.allowedTransitions.includes('ASSIGNED')) {
    primary = (
      <Button
        fullWidth
        size="lg"
        tone="assigned"
        iconLeft={<Icon.DeliveryTruck aria-hidden />}
        onClick={() => {
          setCourierFor(order);
        }}
      >
        {t('ombor.giveCourier')}
      </Button>
    );
  }

  const canAssign = order.status === 'READY' && order.allowedTransitions.includes('ASSIGNED');
  const autoCourier = offerCourier && canAssign;

  let hint: string | null = null;
  if (editable && issues.length > 0 && done < lines.length) hint = t('ombor.pick.markAll');
  else if (editable && issues.length === 0 && !allOk) hint = t('ombor.pick.readyHint');

  const actionBlock =
    primary || hint ? (
      <div>
        {primary}
        {hint ? <p className="mt-1 text-center text-xs text-3">{hint}</p> : null}
      </div>
    ) : null;

  return (
    <>
      <PageHeader
        leading={back}
        title={t('ombor.pick.titleNumber', { number: order.number })}
        subtitle={`${order.shopName} · ${dayLabel(order.deliveryDate)} ${slotText(order.deliverySlot)}`}
        actions={<StatusBadge status={order.status} />}
      />
      <PageBody>
        {order.status === 'PICK_ISSUE' ? (
          <p className="mb-3 flex items-start gap-2 rounded-lg border border-st-issue bg-st-issue-bg p-3 text-sm">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-st-issue" />
            {t('ombor.pick.issueBanner')}
          </p>
        ) : null}
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_270px]">
          {lines.length === 0 ? (
            <EmptyState icon={<Icon.PickList aria-hidden />} title={t('ombor.pick.noLines')} />
          ) : (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-2" aria-label={t('ombor.pick.lines')}>
              {marked.map(({ line, mark }) => (
                <PickLine
                  key={line.productId}
                  line={line}
                  mark={mark}
                  lang={i18n.language}
                  editable={editable}
                  onToggle={() => {
                    setMark(line.productId, mark?.kind === 'ok' ? null : { kind: 'ok' });
                  }}
                  onIssue={() => {
                    setIssueFor(line);
                  }}
                />
              ))}
              {bonusLines.length > 0 ? (
                <li className="rounded-lg border border-success/40 bg-success-soft p-3">
                  <p className="mb-2 flex items-center gap-2 font-heading text-sm font-bold text-success">
                    <BonusTag />
                  </p>
                  <ul className="flex flex-col gap-1.5">
                    {bonusLines.map((b) => (
                      <li
                        key={itemKey(b)}
                        className="flex items-center justify-between gap-2 rounded-md bg-surface px-3 py-2 text-sm"
                      >
                        <span className="min-w-0 truncate font-semibold">
                          {pickUzRuName(b.name, i18n.language)} ·{' '}
                          {fmt.volume(b.volumeMl, b.measureUnit)}
                        </span>
                        <span className="shrink-0 font-heading text-base font-bold text-success tabular-nums">
                          {fmt.qty(b.qtyPacks, b.qtyLoose)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </li>
              ) : null}
            </ul>
          )}

          <aside className="space-y-3 rounded-lg border border-border bg-surface p-4 lg:sticky lg:top-20">
            {editable || order.status === 'PICK_ISSUE' ? (
              <div>
                <p className="text-xs text-3">{t('ombor.pick.done')}</p>
                <p className="font-heading text-3xl font-bold tabular-nums">
                  {done} / {lines.length}
                </p>
                <div
                  className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3"
                  role="progressbar"
                  aria-label={t('ombor.pick.done')}
                  aria-valuenow={progress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full rounded-full bg-primary transition-[width]"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            ) : (
              <p className="text-sm text-2">
                {t('ombor.packs', { count: order.totalPacks })} ·{' '}
                {t('ombor.lines', { count: lines.length })}
              </p>
            )}
            {issues.map(({ line, mark }) => (
              <p key={line.productId} className="rounded-md bg-st-issue-bg p-2 text-sm">
                <b className="text-st-issue">{t('ombor.pick.issueLabel')}</b>{' '}
                {t('ombor.pick.issueText', {
                  name: pickUzRuName(line.name, i18n.language),
                  need: fmt.qty(line.qtyPacks, line.qtyLoose),
                  picked: fmt.units(mark.picked, line.packSize),
                })}
                {mark.note ? <span className="block text-xs text-2">{mark.note}</span> : null}
              </p>
            ))}
            {order.comment ? (
              <p className="flex gap-2 rounded-md bg-surface-2 p-2 text-sm">
                <MessageSquareText aria-hidden className="mt-0.5 size-4 shrink-0 text-3" />
                <span>{order.comment}</span>
              </p>
            ) : null}
            {order.courier ? (
              <p className="flex items-center gap-2 text-sm text-2">
                <Icon.Courier aria-hidden className="size-4" />
                {order.courier.name}
              </p>
            ) : null}
            {invoiceButton}
            {invoice.sheet}
            {editable && issues.length === 0 ? (
              <PhotoCapture value={photo} onChange={setPhoto} label={t('ombor.pick.photo')} />
            ) : null}
            {order.packedPhotoUrl ? (
              <a href={order.packedPhotoUrl} target="_blank" rel="noreferrer" className="block">
                <img
                  src={order.packedPhotoUrl}
                  alt={t('ombor.pick.photoAlt')}
                  className="aspect-4/3 w-full rounded-md object-cover"
                  loading="lazy"
                />
              </a>
            ) : null}
            {wide ? actionBlock : null}
          </aside>
        </div>
        {/* Telefon va tik planshetda asosiy tugma pastda yopishib turadi, keng ekranda — panel ichida. */}
        {!wide && actionBlock ? (
          <div className="sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom))] [html[data-keyboard]_&]:bottom-0 z-20 -mx-4 mt-3 border-t border-border bg-surface p-3 md:bottom-0 md:-mx-6 md:px-6 md:pb-safe">
            {actionBlock}
          </div>
        ) : null}
      </PageBody>
      {issueFor ? (
        <IssueDialog
          line={issueFor}
          current={marks[issueFor.productId]}
          onClose={() => {
            setIssueFor(null);
          }}
          onSave={(mark) => {
            setMark(issueFor.productId, mark);
            setIssueFor(null);
          }}
        />
      ) : null}
      <CourierSheet
        order={courierFor ?? (autoCourier ? order : null)}
        onClose={() => {
          setCourierFor(null);
          setOfferCourier(false);
        }}
        onAssigned={() => {
          void navigate({ to: '/' });
        }}
      />
    </>
  );
}

/* ------------------------------------------------------------------ qator */

function PickLine({
  line,
  mark,
  lang,
  editable,
  onToggle,
  onIssue,
}: {
  line: WarehouseOrderLine;
  mark: PickMark | undefined;
  lang: string;
  editable: boolean;
  onToggle: () => void;
  onIssue: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useCatalogFormat();
  const name = pickUzRuName(line.name, lang);
  const low = line.onHand < needOf(line);
  return (
    <li
      data-pick-line={line.productId}
      data-mark={mark?.kind}
      className={cn(
        'flex items-center gap-3 rounded-lg border p-3 transition-colors',
        mark?.kind === 'ok' && 'border-primary bg-primary-soft',
        mark?.kind === 'issue' && 'border-st-issue bg-st-issue-bg',
        !mark && 'border-border bg-surface',
      )}
    >
      <ProductArt src={line.imageUrl} alt="" flavor={line.flavor} size="sm" />
      <button
        type="button"
        disabled={!editable}
        onClick={onIssue}
        aria-label={t('ombor.pick.issueFor', { name })}
        className="min-h-11 min-w-0 flex-1 rounded-md text-left focus-visible:shadow-ring focus-visible:outline-none disabled:cursor-default"
      >
        <span className="line-clamp-2 font-heading text-base leading-tight font-bold break-words sm:text-lg">
          {name}
        </span>
        <span className="block text-sm text-2">
          {fmt.volume(line.volumeMl, line.measureUnit)} ·{' '}
          {t('ombor.perPack', { count: line.packSize })}
        </span>
        {mark?.kind === 'issue' ? (
          <span className="block text-sm font-semibold text-st-issue">
            {t('ombor.pick.pickedOf', {
              picked: fmt.units(mark.picked, line.packSize),
              need: fmt.qty(line.qtyPacks, line.qtyLoose),
            })}
          </span>
        ) : low && editable ? (
          <span className="block text-xs font-semibold text-danger">
            {t('ombor.pick.lowStock', { qty: fmt.units(line.onHand, line.packSize) })}
          </span>
        ) : null}
      </button>
      {line.location ? (
        <span className="hidden rounded-md bg-surface-2 px-2 py-1 font-mono text-sm font-semibold text-2 sm:inline">
          {line.location}
        </span>
      ) : null}
      <span className="min-w-10 text-right font-heading text-2xl sm:min-w-14 sm:text-3xl leading-none font-bold tabular-nums">
        {line.qtyPacks > 0 || line.qtyLoose === 0 ? line.qtyPacks : line.qtyLoose}
        <small className="block text-xs font-normal text-3">
          {line.qtyPacks > 0 || line.qtyLoose === 0
            ? t('ombor.packUnit')
            : t('ombor.pick.actualPieces').toLowerCase()}
        </small>
        {line.qtyPacks > 0 && line.qtyLoose > 0 ? (
          <small className="block text-xs font-semibold text-st-issue">
            + {t('units.pcs', { count: line.qtyLoose })}
          </small>
        ) : null}
      </span>
      {editable ? (
        <IconButton
          size="lg"
          variant={mark?.kind === 'ok' ? 'primary' : 'secondary'}
          aria-pressed={mark?.kind === 'ok'}
          label={
            mark?.kind === 'ok' ? t('ombor.pick.unmark', { name }) : t('ombor.pick.mark', { name })
          }
          icon={mark?.kind === 'issue' ? <X aria-hidden /> : <Check aria-hidden />}
          onClick={onToggle}
        />
      ) : null}
    </li>
  );
}

/* ------------------------------------------------------------------ kamomad */

function IssueDialog({
  line,
  current,
  onClose,
  onSave,
}: {
  line: WarehouseOrderLine;
  current: PickMark | undefined;
  onClose: () => void;
  onSave: (mark: PickMark | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const fmt = useCatalogFormat();
  const name = pickUzRuName(line.name, i18n.language);
  const size = Math.max(line.packSize, 1);
  // Kamomad — buyurtmadan kam (DONADA).
  const max = Math.max(0, needOf(line) - 1);
  const [picked, setPicked] = useState(
    current?.kind === 'issue' ? current.picked : Math.min(max, Math.max(0, line.onHand)),
  );
  const parts = splitUnits(picked, size);
  const setParts = (packs: number, loose: number) => {
    setPicked(Math.max(0, Math.min(max, totalUnits(packs, loose, size))));
  };
  const [note, setNote] = useState(current?.kind === 'issue' ? current.note : '');

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('ombor.pick.issueTitle', { name })}
      description={t('ombor.pick.issueDesc', { need: fmt.qty(line.qtyPacks, line.qtyLoose) })}
      footer={
        <>
          {current?.kind === 'issue' ? (
            <Button
              variant="ghost"
              onClick={() => {
                onSave(null);
              }}
            >
              {t('ombor.pick.issueRemove')}
            </Button>
          ) : (
            <Button variant="secondary" onClick={onClose}>
              {t('common.cancel')}
            </Button>
          )}
          <Button
            onClick={() => {
              onSave({ kind: 'issue', picked, note: note.trim() });
            }}
          >
            {t('ombor.pick.issueSave')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-col items-center gap-2">
          <span className="text-sm text-2">{t('ombor.pick.actual')}</span>
          <div className="flex flex-wrap items-end justify-center gap-4">
            <div className="flex flex-col items-center gap-1">
              <span className="text-xs font-semibold text-3">{t('ombor.pick.actualPacks')}</span>
              <Stepper
                value={parts.packs}
                onChange={(v) => {
                  setParts(v, parts.loose);
                }}
                min={0}
                max={Math.floor(max / size)}
                size="lg"
                label={`${t('ombor.pick.actualFor', { name })} — ${t('ombor.pick.actualPacks')}`}
                unit={t('ombor.packUnit')}
              />
            </div>
            {size > 1 ? (
              <div className="flex flex-col items-center gap-1">
                <span className="text-xs font-semibold text-3">{t('ombor.pick.actualPieces')}</span>
                <Stepper
                  value={parts.loose}
                  onChange={(v) => {
                    setParts(parts.packs, v);
                  }}
                  min={0}
                  max={size - 1}
                  size="lg"
                  label={`${t('ombor.pick.actualFor', { name })} — ${t('ombor.pick.actualPieces')}`}
                  unit={t('ombor.pick.actualPieces').toLowerCase()}
                />
              </div>
            ) : null}
          </div>
          <span className="text-sm font-semibold text-2">{fmt.units(picked, size)}</span>
        </div>
        <Textarea
          label={t('ombor.pick.issueNote')}
          value={note}
          maxLength={255}
          rows={2}
          onChange={(e) => {
            setNote(e.target.value);
          }}
        />
      </div>
    </Dialog>
  );
}
