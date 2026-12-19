import { errorMessage, useAuth, useSession } from '@barff/core';
import { Role, scheduleSettingsSchema, type ScheduleSettings } from '@barff/shared';
import { Button, Card, ErrorState, Input, Skeleton, cn, toast } from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const KEY = ['admin', 'settings', 'schedule'];
const DAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/**
 * B90: Tizim sozlamalari → Ish vaqti. Qaysi kunlari yetkaziladi (agent faqat shu kunlarni
 * tanlaydi), "bugun" uchun buyurtma qabul qilish tugash soati va yetkazish vaqt oraliqlari.
 */
export function ScheduleCard() {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) =>
      session.request('/admin/settings/schedule', scheduleSettingsSchema, { signal }),
  });

  if (q.isPending) return <Skeleton className="h-56" />;
  if (q.isError) {
    return (
      <ErrorState
        title={t('adminSettings.loadError')}
        description={errorMessage(t, q.error)}
        retryLabel={t('common.retry')}
        retrying={q.isFetching}
        onRetry={() => void q.refetch()}
      />
    );
  }
  return <ScheduleForm key={JSON.stringify(q.data)} initial={q.data} />;
}

interface SlotDraft {
  from: string;
  to: string;
}

const slotsOf = (s: string[]): SlotDraft[] =>
  s.map((v) => ({ from: v.slice(0, 5), to: v.slice(6) }));

function ScheduleForm({ initial }: { initial: ScheduleSettings }) {
  const { t } = useTranslation();
  const session = useSession();
  const { user } = useAuth();
  const qc = useQueryClient();
  const canEdit = user?.role === Role.ADMIN;
  const [days, setDays] = useState<number[]>(initial.workingDays);
  const [cutoff, setCutoff] = useState(initial.orderCutoffTime);
  const [slots, setSlots] = useState<SlotDraft[]>(() => slotsOf(initial.deliverySlots));
  const [busy, setBusy] = useState(false);

  const value = {
    workingDays: [...days].sort((a, b) => a - b),
    orderCutoffTime: cutoff,
    deliverySlots: slots.map((s) => `${s.from}-${s.to}`).sort(),
  };
  const parsed = scheduleSettingsSchema.safeParse(value);
  const dirty = JSON.stringify(value) !== JSON.stringify(initial);
  const issue = parsed.success ? null : (parsed.error.issues[0]?.message ?? null);

  const save = async () => {
    if (!parsed.success) return;
    setBusy(true);
    try {
      const next = await session.request('/admin/settings/schedule', scheduleSettingsSchema, {
        method: 'PUT',
        body: parsed.data,
      });
      qc.setQueryData(KEY, next);
      toast.success(t('adminSettings.saved'));
    } catch (err) {
      toast.error(errorMessage(t, err));
    } finally {
      setBusy(false);
    }
  };

  const setSlot = (i: number, patch: Partial<SlotDraft>) => {
    setSlots((all) => all.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  };

  return (
    <Card className="flex flex-col gap-4" data-testid="schedule-card">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary">
          <CalendarClock aria-hidden className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="font-heading text-md font-bold">{t('schedule.title')}</h2>
          <p className="text-sm text-2">{t('schedule.hint')}</p>
        </div>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[15px] font-semibold">{t('schedule.days')}</legend>
        <div className="grid grid-cols-7 gap-1.5">
          {DAYS.map((d) => {
            const on = days.includes(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                aria-label={t(`schedule.dayLong.d${d}`)}
                disabled={!canEdit}
                onClick={() => {
                  setDays((all) => (on ? all.filter((x) => x !== d) : [...all, d]));
                }}
                className={cn(
                  'min-h-11 rounded-md border text-sm font-bold transition-colors focus-visible:shadow-ring focus-visible:outline-none disabled:opacity-60',
                  on
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-border bg-surface-2 text-3 line-through',
                )}
              >
                {t(`schedule.dayShort.d${d}`)}
              </button>
            );
          })}
        </div>
        <p className="text-sm text-2">{t('schedule.daysHint')}</p>
      </fieldset>

      <Input
        type="time"
        label={t('schedule.cutoff')}
        hint={t('schedule.cutoffHint')}
        value={cutoff}
        disabled={!canEdit}
        onChange={(e) => {
          setCutoff(e.target.value.slice(0, 5));
        }}
      />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[15px] font-semibold">{t('schedule.slots')}</legend>
        {slots.map((s, i) => (
          <div key={i} className="flex items-end gap-2">
            <Input
              type="time"
              label={i === 0 ? t('schedule.from') : undefined}
              aria-label={t('schedule.from')}
              containerClassName="flex-1"
              value={s.from}
              disabled={!canEdit}
              onChange={(e) => {
                setSlot(i, { from: e.target.value.slice(0, 5) });
              }}
            />
            <Input
              type="time"
              label={i === 0 ? t('schedule.to') : undefined}
              aria-label={t('schedule.to')}
              containerClassName="flex-1"
              value={s.to}
              disabled={!canEdit}
              onChange={(e) => {
                setSlot(i, { to: e.target.value.slice(0, 5) });
              }}
            />
            <Button
              variant="ghost"
              aria-label={t('schedule.removeSlot')}
              className="size-11 shrink-0 px-0"
              disabled={!canEdit || slots.length <= 1}
              onClick={() => {
                setSlots((all) => all.filter((_, j) => j !== i));
              }}
            >
              <X aria-hidden className="size-5" />
            </Button>
          </div>
        ))}
        {slots.length < 8 ? (
          <Button
            variant="secondary"
            disabled={!canEdit}
            iconLeft={<Plus aria-hidden className="size-5" />}
            onClick={() => {
              setSlots((all) => [...all, { from: '09:00', to: '12:00' }]);
            }}
          >
            {t('schedule.addSlot')}
          </Button>
        ) : null}
      </fieldset>

      {issue && dirty ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {issue}
        </p>
      ) : null}
      {canEdit ? (
        <Button
          size="lg"
          disabled={!dirty || !parsed.success}
          loading={busy}
          onClick={() => void save()}
        >
          {t('common.save')}
        </Button>
      ) : null}
    </Card>
  );
}
