import { errorMessage, useSession } from '@barff/core';
import {
  Button,
  ErrorState,
  Input,
  SegmentedControl,
  Skeleton,
  SkeletonGroup,
  toast,
} from '@barff/ui';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { tashkentDay } from '../dispatch/api';
import { downloadFile, type Period } from './api';
import { defaultPeriod } from './format';

type Preset = 'today' | 'week' | 'month' | 'custom';

/** Davr tanlash: tezkor (bugun / 7 kun / oy) yoki sana oralig'i. */
export function PeriodBar({
  value,
  onChange,
  initialPreset = 'month',
}: {
  value: Period;
  onChange: (p: Period) => void;
  /** Boshlang'ich tanlov (B77 reestr — "bugun"). */
  initialPreset?: Preset;
}) {
  const { t } = useTranslation();
  const [preset, setPreset] = useState<Preset>(initialPreset);
  const apply = (p: Preset) => {
    setPreset(p);
    const today = tashkentDay();
    if (p === 'today') onChange({ from: today, to: today });
    else if (p === 'week') onChange({ from: tashkentDay(-6), to: today });
    else if (p === 'month') onChange(defaultPeriod());
  };
  return (
    <div className="flex flex-wrap items-end gap-3">
      <SegmentedControl
        aria-label={t('finance.period.label')}
        size="sm"
        value={preset}
        onValueChange={(v) => {
          if (v === 'today' || v === 'week' || v === 'month' || v === 'custom') apply(v);
        }}
        items={(['today', 'week', 'month', 'custom'] as const).map((p) => ({
          value: p,
          label: t(`finance.period.${p}`),
        }))}
      />
      {preset === 'custom' ? (
        <div className="grid grid-cols-2 gap-2">
          <Input
            type="date"
            label={t('finance.period.from')}
            value={value.from}
            max={value.to}
            onChange={(e) => {
              if (e.target.value) onChange({ ...value, from: e.target.value });
            }}
          />
          <Input
            type="date"
            label={t('finance.period.to')}
            value={value.to}
            min={value.from}
            max={tashkentDay()}
            onChange={(e) => {
              if (e.target.value) onChange({ ...value, to: e.target.value });
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

/** PDF / Excel yuklab olish tugmalari. */
export function ExportButtons({ pdf, xlsx, name }: { pdf?: string; xlsx?: string; name: string }) {
  const { t } = useTranslation();
  const session = useSession();
  const [busy, setBusy] = useState<'pdf' | 'xlsx' | null>(null);
  const run = async (kind: 'pdf' | 'xlsx', path: string) => {
    setBusy(kind);
    try {
      await downloadFile(session, path, `${name}.${kind}`);
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex gap-2">
      {pdf ? (
        <Button
          variant="secondary"
          size="sm"
          loading={busy === 'pdf'}
          iconLeft={<FileText aria-hidden />}
          onClick={() => void run('pdf', pdf)}
        >
          PDF
        </Button>
      ) : null}
      {xlsx ? (
        <Button
          variant="secondary"
          size="sm"
          loading={busy === 'xlsx'}
          iconLeft={<FileSpreadsheet aria-hidden />}
          onClick={() => void run('xlsx', xlsx)}
        >
          Excel
        </Button>
      ) : null}
    </div>
  );
}

/** Yuklanish / xato holatlari uchun umumiy o'ram. */
export function QueryState({
  pending,
  error,
  onRetry,
  retrying,
  children,
  skeleton,
}: {
  pending: boolean;
  error: unknown;
  onRetry: () => void;
  retrying: boolean;
  children: () => ReactNode;
  skeleton?: ReactNode;
}) {
  const { t } = useTranslation();
  if (pending) {
    return (
      skeleton ?? (
        <SkeletonGroup>
          <div className="flex flex-col gap-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        </SkeletonGroup>
      )
    );
  }
  if (error) {
    return (
      <ErrorState
        title={t('finance.loadError')}
        description={errorMessage(t, error)}
        onRetry={onRetry}
        retrying={retrying}
      />
    );
  }
  return <>{children()}</>;
}
