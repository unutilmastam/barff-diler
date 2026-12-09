import { errorMessage, useSession } from '@barff/core';
import { formatMoney, type CourierConfig, type CourierTaskDetail } from '@barff/shared';
import {
  Button,
  Card,
  ErrorState,
  Icon,
  Input,
  Money,
  MoneyInput,
  PageBody,
  PageHeader,
  PhotoCapture,
  SignaturePad,
  Skeleton,
  Stepper,
  SwipeToConfirm,
  Textarea,
  buttonClass,
  haptic,
  toast,
  type SignaturePadHandle,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Eraser } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dataUrlToBlob, taskQuery, tasksQuery, uploadProofPhoto, uploadSignature } from './api';
import { DeliveryReceiptButton } from './DeliveryReceiptButton';
import { useCourierTransition, useParamId } from './hooks';

/** Kuryer → Topshirish (docs/06 §4): miqdor, naqd, rasm, imzo — surib tasdiqlash. */
export function DeliverPage() {
  const { t } = useTranslation();
  const session = useSession();
  const id = useParamId();
  const q = useQuery(taskQuery(session, id));
  const list = useQuery(tasksQuery(session));

  const back = (
    <Link
      to="/task/$id"
      params={{ id }}
      aria-label={t('courier.back')}
      className={buttonClass('ghost', 'sm')}
    >
      <ArrowLeft aria-hidden className="size-5" />
    </Link>
  );

  if (q.isPending || list.isPending) {
    return (
      <>
        <PageHeader title={t('courier.deliverPage.title')} leading={back} />
        <PageBody>
          <div className="flex flex-col gap-3" aria-busy="true">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        </PageBody>
      </>
    );
  }
  if (q.isError || list.isError) {
    const err = q.error ?? list.error;
    return (
      <>
        <PageHeader title={t('courier.deliverPage.title')} leading={back} />
        <PageBody>
          <ErrorState
            title={t('courier.detailError')}
            description={errorMessage(t, err)}
            onRetry={() => {
              void q.refetch();
              void list.refetch();
            }}
            retrying={q.isFetching || list.isFetching}
          />
        </PageBody>
      </>
    );
  }
  return <DeliverForm key={q.data.id} task={q.data} config={list.data.config} back={back} />;
}

interface Done {
  cash: number;
}

function DeliverForm({
  task,
  config,
  back,
}: {
  task: CourierTaskDetail;
  config: CourierConfig;
  back: React.ReactNode;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const navigate = useNavigate();
  const isCash = task.paymentMethod === 'CASH';
  const alreadyPaid = isCash ? task.total - task.cashToCollect : 0;

  const [qty, setQty] = useState<Record<string, number>>(() =>
    Object.fromEntries(task.items.map((i) => [i.productId, i.qtyPacks])),
  );
  const [cash, setCash] = useState<number | null>(isCash ? task.cashToCollect : null);
  const [cashTouched, setCashTouched] = useState(false);
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [receivedBy, setReceivedBy] = useState('');
  const [signed, setSigned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const sig = useRef<SignaturePadHandle>(null);

  const removed = task.items.reduce(
    (n, i) => n + (i.qtyPacks - (qty[i.productId] ?? i.qtyPacks)) * i.unitPrice,
    0,
  );
  const returnedPacks = task.items.reduce(
    (n, i) => n + (i.qtyPacks - (qty[i.productId] ?? i.qtyPacks)),
    0,
  );
  const newTotal = Math.max(task.total - removed, 0);
  const expected = isCash ? Math.max(newTotal - alreadyPaid, 0) : 0;
  // Miqdor o'zgarsa va kuryer summani qo'lda o'zgartirmagan bo'lsa — kutilganiga moslanadi.
  const cashValue = isCash ? (cashTouched ? cash : expected) : null;
  const diff = isCash && cashValue !== null ? cashValue - expected : 0;
  const nothing = task.items.every((i) => (qty[i.productId] ?? i.qtyPacks) === 0);

  const deliver = useCourierTransition({
    onSuccess: () => {
      haptic(60);
      toast.success(t('courier.deliverPage.success', { number: task.number }));
      setDone({ cash: cashValue ?? 0 });
    },
  });

  const validate = (): string | null => {
    if (nothing) return t('courier.deliverPage.nothing');
    if (isCash && cashValue === null) return t('courier.deliverPage.needCash');
    if (diff !== 0 && note.trim().length === 0) return t('courier.deliverPage.needNote');
    if (config.photoRequired && !photo) return t('courier.deliverPage.needPhoto');
    if (config.signatureMode === 'required' && !signed) {
      return t('courier.deliverPage.needSignature');
    }
    return null;
  };

  const submit = async () => {
    const problem = validate();
    if (problem) {
      haptic(80);
      toast.error(problem);
      return;
    }
    setBusy(true);
    let proofPhotoKey: string | undefined;
    let signatureKey: string | undefined;
    try {
      if (photo) proofPhotoKey = (await uploadProofPhoto(session, photo)).key;
      const png = signed && config.signatureMode !== 'off' ? sig.current?.toPNG() : undefined;
      if (png) signatureKey = (await uploadSignature(session, dataUrlToBlob(png))).key;
    } catch (e) {
      toast.error(errorMessage(t, e));
      return;
    } finally {
      setBusy(false);
    }
    const delivered = task.items
      .filter((i) => (qty[i.productId] ?? i.qtyPacks) < i.qtyPacks)
      .map((i) => ({ productId: i.productId, qty: qty[i.productId] ?? i.qtyPacks }));
    // Xato bo'lsa hook o'zi ko'rsatadi.
    await deliver
      .mutateAsync({
        order: task,
        body: {
          to: 'DELIVERED',
          ...(isCash && cashValue !== null ? { cashCollected: cashValue } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(proofPhotoKey ? { proofPhotoKey } : {}),
          ...(signatureKey ? { signatureKey } : {}),
          ...(receivedBy.trim() ? { receivedBy: receivedBy.trim() } : {}),
          ...(delivered.length > 0 ? { delivered } : {}),
        },
      })
      .catch(() => undefined);
  };

  if (done) {
    return (
      <>
        <PageHeader title={task.number} subtitle={task.shopName} />
        <PageBody>
          <div className="mx-auto flex w-full max-w-md flex-col items-center gap-4 py-8 text-center">
            <span className="flex size-20 items-center justify-center rounded-full bg-success-soft text-success">
              <Icon.OrderReady aria-hidden className="size-10" />
            </span>
            <h2 className="font-heading text-2xl font-bold text-1">{t('courier.doneTitle')}</h2>
            {isCash ? (
              <p className="text-lg text-1">
                {t('courier.doneCash', { sum: formatMoney(done.cash) })}
              </p>
            ) : null}
            {config.receiptEnabled ? (
              <DeliveryReceiptButton orderId={task.id} phone={task.ownerPhone} variant="primary" />
            ) : null}
            <Button
              variant={config.receiptEnabled ? 'ghost' : 'primary'}
              size="lg"
              fullWidth
              onClick={() => void navigate({ to: '/' })}
            >
              {t('courier.receipt.skip')}
            </Button>
          </div>
        </PageBody>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t('courier.deliverPage.title')} subtitle={task.shopName} leading={back} />
      <PageBody>
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
          <Card className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-1">{t('courier.deliverPage.qty')}</p>
            <p className="text-xs text-3">{t('courier.deliverPage.qtyHint')}</p>
            <ul className="divide-y divide-border">
              {task.items.map((i) => (
                <li key={i.productId} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-1">{i.name}</p>
                    <p className="text-xs text-3">
                      {i.volumeMl} ml · {i.qtyPacks}
                    </p>
                  </div>
                  <Stepper
                    label={i.name}
                    value={qty[i.productId] ?? i.qtyPacks}
                    min={0}
                    max={i.qtyPacks}
                    size="md"
                    onChange={(v) => {
                      setQty((prev) => ({ ...prev, [i.productId]: v }));
                    }}
                  />
                </li>
              ))}
            </ul>
            {returnedPacks > 0 ? (
              <div className="flex flex-col gap-1 rounded-md bg-warning-soft p-2 text-sm text-warning">
                <span>{t('courier.deliverPage.returned', { count: returnedPacks })}</span>
                <span className="font-semibold">
                  {t('courier.deliverPage.total', { sum: formatMoney(newTotal) })}
                </span>
              </div>
            ) : null}
          </Card>

          {isCash ? (
            <Card className="flex flex-col gap-2 border-2 border-pay-cash">
              <MoneyInput
                label={t('courier.deliverPage.cash')}
                value={cashValue}
                onValueChange={(v) => {
                  setCashTouched(true);
                  setCash(v);
                }}
                hint={t('courier.deliverPage.expected', { sum: formatMoney(expected) })}
              />
              {diff !== 0 ? (
                <p className="text-sm font-semibold text-danger">
                  {t('courier.deliverPage.diff', {
                    sum: `${diff > 0 ? '+' : '−'}${formatMoney(Math.abs(diff))}`,
                  })}
                </p>
              ) : null}
            </Card>
          ) : (
            <Card className="flex items-center justify-between gap-2">
              <span className="text-sm text-2">{t(`courier.pay.${task.paymentMethod}`)}</span>
              <Money value={newTotal} className="font-heading text-lg font-bold" />
            </Card>
          )}

          <Textarea
            label={t('courier.deliverPage.note')}
            placeholder={t('courier.deliverPage.notePlaceholder')}
            value={note}
            maxLength={500}
            rows={2}
            onChange={(e) => {
              setNote(e.target.value);
            }}
            {...(diff !== 0 && note.trim().length === 0
              ? { error: t('courier.deliverPage.needNote') }
              : {})}
          />

          <PhotoCapture
            value={photo}
            onChange={setPhoto}
            label={
              config.photoRequired
                ? t('courier.deliverPage.photoRequired')
                : t('courier.deliverPage.photo')
            }
          />

          {config.signatureMode !== 'off' ? (
            <Card className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-1">
                  {config.signatureMode === 'required'
                    ? t('courier.deliverPage.signatureRequired')
                    : t('courier.deliverPage.signature')}
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  iconLeft={<Eraser aria-hidden className="size-4" />}
                  onClick={() => {
                    sig.current?.clear();
                    setSigned(false);
                  }}
                >
                  {t('courier.deliverPage.clear')}
                </Button>
              </div>
              <SignaturePad
                ref={sig}
                label={t('courier.deliverPage.signature')}
                onChange={(empty) => {
                  setSigned(!empty);
                }}
              />
            </Card>
          ) : null}

          <Input
            label={t('courier.deliverPage.receivedBy')}
            placeholder={t('courier.deliverPage.receivedByPlaceholder')}
            value={receivedBy}
            maxLength={80}
            autoComplete="off"
            onChange={(e) => {
              setReceivedBy(e.target.value);
            }}
          />

          <div className="sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom))] z-20 -mx-4 border-t border-border bg-bg-elevated/95 px-4 py-3 backdrop-blur-md md:bottom-0 md:mx-0 md:rounded-t-xl md:border-x">
            <SwipeToConfirm
              label={t('courier.deliverPage.confirm')}
              {...(isCash && cashValue !== null ? { hint: formatMoney(cashValue) } : {})}
              loading={busy || deliver.isPending}
              onConfirm={submit}
            />
          </div>
        </div>
      </PageBody>
    </>
  );
}
