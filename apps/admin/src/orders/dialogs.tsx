import { useCatalogFormat } from '@barff/core';
import { PrepaidWarning } from '@barff/core/failed';
import {
  ORDER_STATUS_META,
  ORDER_STATUS_VALUES,
  type OrderStatus,
  type StockShortage,
} from '@barff/shared';
import { Button, Chip, Dialog, Select, Textarea } from '@barff/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Sabab so'raydigan oyna (Rad etish / Bekor qilish). */
export function ReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  warning,
  confirmLabel,
  chips,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** B100: nima bo'lishini tushuntirish (masalan, bekor — qoldiq qaytadi). */
  description?: string;
  /** B101: oldindan olingan pul bor — ajratilgan ogohlantirish. */
  warning?: string | undefined;
  confirmLabel: string;
  chips: readonly string[];
  busy: boolean;
  onConfirm: (reason: string) => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const ok = reason.trim().length >= 3;
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) setReason('');
        onOpenChange(v);
      }}
      title={title}
      description={description}
      footer={
        <>
          <Button
            variant="ghost"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            {t('common.back')}
          </Button>
          <Button
            variant="danger"
            disabled={!ok}
            loading={busy}
            onClick={() => {
              onConfirm(reason.trim());
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {warning ? <PrepaidWarning text={warning} /> : null}
        {chips.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {chips.map((c) => (
              <Chip
                key={c}
                selected={reason === c}
                onSelectedChange={() => {
                  setReason(c);
                }}
              >
                {c}
              </Chip>
            ))}
          </div>
        ) : null}
        <Textarea
          label={t('adminOrders.detail.rejectReason')}
          value={reason}
          maxLength={500}
          rows={3}
          onChange={(e) => {
            setReason(e.target.value);
          }}
        />
      </div>
    </Dialog>
  );
}

/** Qoldiq yetmaydi (409 STOCK_NOT_ENOUGH) — "Baribir tasdiqlash". */
export function ShortageDialog({
  lines,
  onClose,
  busy,
  onConfirm,
}: {
  lines: StockShortage[] | null;
  onClose: () => void;
  busy: boolean;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useCatalogFormat();
  return (
    <Dialog
      open={lines !== null}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
      title={t('adminOrders.detail.shortTitle')}
      description={t('adminOrders.detail.shortText')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" loading={busy} onClick={onConfirm}>
            {t('adminOrders.detail.shortConfirm')}
          </Button>
        </>
      }
    >
      <ul className="flex flex-col gap-1 text-sm">
        {(lines ?? []).map((l) => (
          <li key={l.productId} className="rounded-md bg-warning-soft px-3 py-2 text-1">
            {t('adminOrders.detail.shortLine', {
              name: l.name,
              need: fmt.units(l.need, l.packSize),
              available: fmt.units(l.available, l.packSize),
            })}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/** Majburiy holat tuzatish (faqat ADMIN). */
export function ForceDialog({
  open,
  onOpenChange,
  current,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: OrderStatus;
  busy: boolean;
  onConfirm: (to: OrderStatus, reason: string) => void;
}) {
  const { t } = useTranslation();
  const [to, setTo] = useState<OrderStatus | null>(null);
  const [reason, setReason] = useState('');
  const ok = to !== null && reason.trim().length >= 3;
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) {
          setTo(null);
          setReason('');
        }
        onOpenChange(v);
      }}
      title={t('adminOrders.detail.forceTitle')}
      description={t('adminOrders.detail.forceText')}
      footer={
        <>
          <Button
            variant="ghost"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            {t('common.cancel')}
          </Button>
          <Button
            variant="danger"
            disabled={!ok}
            loading={busy}
            onClick={() => {
              if (to) onConfirm(to, reason.trim());
            }}
          >
            {t('adminOrders.detail.force')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Select
          label={t('adminOrders.detail.forceTo')}
          value={to ?? undefined}
          onValueChange={(v) => {
            setTo(ORDER_STATUS_VALUES.find((s) => s === v) ?? null);
          }}
          options={ORDER_STATUS_VALUES.filter((s) => s !== current).map((s) => ({
            value: s,
            label: ORDER_STATUS_META[s].label,
          }))}
        />
        <Textarea
          label={t('adminOrders.detail.forceReason')}
          value={reason}
          maxLength={500}
          rows={3}
          onChange={(e) => {
            setReason(e.target.value);
          }}
        />
      </div>
    </Dialog>
  );
}
