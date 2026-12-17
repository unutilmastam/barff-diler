import { useCatalogFormat, useSession } from '@barff/core';
import {
  AGENT_PAYMENT_METHODS,
  ORDER_MAX_PACKS,
  formatMoney,
  lineTotalOf,
  type AdminOrderDetail,
  type AgentPaymentMethod,
} from '@barff/shared';
import {
  Button,
  Combobox,
  IconButton,
  Input,
  Select,
  Sheet,
  Stepper,
  Textarea,
  toast,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { shopCatalogQuery, tashkentDay } from './api';

export interface EditValues {
  items: { productId: string; qtyPacks: number; qtyLoose: number }[];
  deliveryDate: string;
  deliverySlot: string;
  paymentMethod: AgentPaymentMethod;
  comment: string;
}

interface Line {
  productId: string;
  name: string;
  /** Blok soni. */
  qty: number;
  /** Ortiqcha dona (0…packSize−1). */
  loose: number;
  packSize: number;
  /** Mavjud qatorda muzlatilgan narx, yangisida — joriy. */
  price: number;
}

const SLOT = /^\d{2}:\d{2}-\d{2}:\d{2}$/;

/**
 * Admin tahriri (docs/00 §5): istalgan faol buyurtma — miqdor, qator qo'shish/o'chirish, sana,
 * vaqt, to'lov, izoh. Mavjud qatorlar narxi o'zgarmaydi (server ham shunday).
 */
export function EditSheet({
  detail,
  open,
  onOpenChange,
  busy,
  onSave,
}: {
  detail: AdminOrderDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onSave: (v: EditValues) => void;
}) {
  const { t, i18n } = useTranslation();
  const fmt = useCatalogFormat();
  const session = useSession();
  const o = detail.order;
  const name = (n: { uz: string; ru: string }) => (i18n.language === 'ru' ? n.ru : n.uz);
  const [lines, setLines] = useState<Line[]>(() =>
    o.items
      .filter((i) => i.isBonus !== true)
      .map((i) => ({
        productId: i.productId,
        name: name(i.name),
        qty: i.qtyPacks,
        loose: i.qtyLoose,
        packSize: Math.max(i.packSize, 1),
        price: i.unitPrice,
      })),
  );
  const [date, setDate] = useState(o.deliveryDate);
  const [slot, setSlot] = useState(o.deliverySlot);
  const [payment, setPayment] = useState<AgentPaymentMethod>(
    AGENT_PAYMENT_METHODS.find((m) => m === o.paymentMethod) ?? 'CASH',
  );
  const [comment, setComment] = useState(o.comment ?? '');
  const catalog = useQuery({ ...shopCatalogQuery(session, o.shop.id), enabled: open });

  const options = useMemo(
    () =>
      (catalog.data?.items ?? [])
        .filter((p) => p.packPrice !== null && !lines.some((l) => l.productId === p.id))
        .map((p) => ({
          value: p.id,
          label: i18n.language === 'ru' ? p.name.ru : p.name.uz,
          description: formatMoney(p.packPrice ?? 0),
        })),
    [catalog.data, lines, i18n.language],
  );

  const sumOf = (l: Line) => lineTotalOf(l.qty, l.loose, l.price, l.packSize);
  const total = lines.reduce((a, l) => a + sumOf(l), 0);
  const slotOk = SLOT.test(slot);
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= tashkentDay(0);
  const valid = lines.length > 0 && lines.every((l) => l.qty + l.loose > 0) && slotOk && dateOk;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      side="right"
      title={t('adminOrders.edit.title', { number: o.number })}
      description={t('adminOrders.edit.priceNote')}
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <span className="font-heading text-lg font-bold tabular-nums">{formatMoney(total)}</span>
          <Button
            variant="primary"
            disabled={!valid}
            loading={busy}
            onClick={() => {
              if (!valid) {
                toast.error(t('adminOrders.edit.noLines'));
                return;
              }
              onSave({
                items: lines.map((l) => ({
                  productId: l.productId,
                  qtyPacks: l.qty,
                  qtyLoose: l.loose,
                })),
                deliveryDate: date,
                deliverySlot: slot,
                paymentMethod: payment,
                comment,
              });
            }}
          >
            {t('adminOrders.edit.save')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 pb-4">
        <ul className="flex flex-col divide-y divide-border">
          {lines.map((l) => (
            <li key={l.productId} className="flex flex-wrap items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{l.name}</p>
                <p className="text-xs text-3 tabular-nums">
                  {formatMoney(l.price)} × {fmt.qty(l.qty, l.loose)} = {formatMoney(sumOf(l))}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <Stepper
                  value={l.qty}
                  min={0}
                  max={ORDER_MAX_PACKS}
                  size="sm"
                  label={t('adminOrders.edit.qtyLabel', { name: l.name })}
                  unit={t('stock.packs')}
                  onChange={(v) => {
                    setLines((ls) =>
                      ls.map((x) => (x.productId === l.productId ? { ...x, qty: v } : x)),
                    );
                  }}
                />
                {l.packSize > 1 ? (
                  <Stepper
                    value={l.loose}
                    min={0}
                    max={l.packSize - 1}
                    size="sm"
                    label={`${t('adminOrders.edit.qtyLabel', { name: l.name })} — ${t('stock.pieces')}`}
                    unit={t('stock.pieces')}
                    onChange={(v) => {
                      setLines((ls) =>
                        ls.map((x) => (x.productId === l.productId ? { ...x, loose: v } : x)),
                      );
                    }}
                  />
                ) : null}
              </div>
              <IconButton
                variant="ghost"
                label={t('adminOrders.edit.remove')}
                icon={<Trash2 aria-hidden />}
                onClick={() => {
                  setLines((ls) => ls.filter((x) => x.productId !== l.productId));
                }}
              />
            </li>
          ))}
        </ul>
        {lines.length === 0 ? (
          <p className="text-sm text-danger">{t('adminOrders.edit.noLines')}</p>
        ) : null}
        <Combobox
          label={t('adminOrders.edit.add')}
          placeholder={t('adminOrders.edit.addPlaceholder')}
          options={options}
          value={null}
          disabled={catalog.isPending}
          onValueChange={(id) => {
            const p = catalog.data?.items.find((x) => x.id === id);
            if (p?.packPrice == null) return;
            setLines((ls) => [
              ...ls,
              {
                productId: p.id,
                name: i18n.language === 'ru' ? p.name.ru : p.name.uz,
                qty: 1,
                loose: 0,
                packSize: Math.max(p.packSize, 1),
                price: p.packPrice ?? 0,
              },
            ]);
          }}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            type="date"
            label={t('adminOrders.edit.date')}
            value={date}
            min={tashkentDay(0)}
            onChange={(e) => {
              setDate(e.target.value);
            }}
          />
          <Input
            label={t('adminOrders.edit.slot')}
            value={slot}
            inputMode="numeric"
            placeholder="09:00-12:00"
            error={slotOk ? undefined : '09:00-12:00'}
            onChange={(e) => {
              setSlot(e.target.value.trim());
            }}
          />
        </div>
        <Select
          label={t('adminOrders.edit.payment')}
          value={payment}
          onValueChange={(v) => {
            setPayment(AGENT_PAYMENT_METHODS.find((m) => m === v) ?? 'CASH');
          }}
          options={AGENT_PAYMENT_METHODS.map((m) => ({
            value: m,
            label: t(`adminOrders.pay.${m}`),
          }))}
        />
        <Textarea
          label={t('adminOrders.edit.comment')}
          value={comment}
          maxLength={500}
          rows={2}
          onChange={(e) => {
            setComment(e.target.value);
          }}
        />
      </div>
    </Sheet>
  );
}
