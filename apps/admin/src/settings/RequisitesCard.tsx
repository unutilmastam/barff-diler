import { errorMessage, useAuth, useSession } from '@barff/core';
import { Role, companyRequisitesSchema, type CompanyRequisites } from '@barff/shared';
import { Button, Card, ErrorState, Input, Skeleton, toast } from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';

const KEY = ['admin', 'settings', 'requisites'];
const FIELDS = ['name', 'inn', 'address', 'phone', 'bank', 'account', 'mfo'] as const;
const MAX: Record<(typeof FIELDS)[number], number> = {
  name: 120,
  inn: 14,
  address: 255,
  phone: 40,
  bank: 120,
  account: 30,
  mfo: 10,
};

/** Tizim sozlamalari → Nakladnoy rekvizitlari (B12, docs/02 §4.3). */
export function RequisitesCard() {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) =>
      session.request('/admin/settings/requisites', companyRequisitesSchema, { signal }),
  });

  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) {
    return (
      <ErrorState
        title={t('adminSettings.requisites.loadError')}
        description={errorMessage(t, q.error)}
        retrying={q.isFetching}
        onRetry={() => void q.refetch()}
      />
    );
  }
  return <RequisitesForm initial={q.data} />;
}

function RequisitesForm({ initial }: { initial: CompanyRequisites }) {
  const { t } = useTranslation();
  const session = useSession();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const readOnly = user?.role !== Role.ADMIN;
  const isMock = FIELDS.some((f) => v[f].includes('MOCK'));
  // Zavod nuqtasi (B18 xarita): matn ko'rinishida tahrirlanadi.
  const [point, setPoint] = useState(() => ({
    lat: initial.lat === null || initial.lat === undefined ? '' : String(initial.lat),
    lng: initial.lng === null || initial.lng === undefined ? '' : String(initial.lng),
  }));

  const save = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const lat = point.lat.trim() ? Number(point.lat.replace(',', '.')) : null;
    const lng = point.lng.trim() ? Number(point.lng.replace(',', '.')) : null;
    const badPoint =
      (lat === null) !== (lng === null) ||
      (lat !== null && !(Math.abs(lat) <= 90)) ||
      (lng !== null && !(Math.abs(lng) <= 180));
    const parsed = companyRequisitesSchema.safeParse({ ...v, lat, lng });
    if (badPoint || !parsed.success) {
      toast.error(t('adminSettings.requisites.invalid'));
      return;
    }
    setBusy(true);
    try {
      const next = await session.request('/admin/settings/requisites', companyRequisitesSchema, {
        method: 'PUT',
        body: parsed.data,
      });
      qc.setQueryData(KEY, next);
      setV(next);
      toast.success(t('adminSettings.saved'));
    } catch (err) {
      toast.error(errorMessage(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <form className="flex flex-col gap-4" onSubmit={(e) => void save(e)}>
        <div>
          <h2 className="font-heading text-md font-bold">{t('adminSettings.requisites.title')}</h2>
          <p className="text-sm text-2">{t('adminSettings.requisites.hint')}</p>
          {isMock ? (
            <p className="mt-1 text-sm font-semibold text-warning">
              {t('adminSettings.requisites.mock')}
            </p>
          ) : null}
        </div>
        <fieldset disabled={readOnly || busy} className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <Input
              key={f}
              label={t(`adminSettings.requisites.${f}`)}
              value={v[f]}
              maxLength={MAX[f]}
              required={f === 'name'}
              inputMode={f === 'inn' || f === 'account' || f === 'mfo' ? 'numeric' : undefined}
              containerClassName={f === 'name' || f === 'address' ? 'sm:col-span-2' : undefined}
              onChange={(e) => {
                setV({ ...v, [f]: e.target.value });
              }}
            />
          ))}
          <Input
            label={t('adminSettings.requisites.lat')}
            hint={t('adminSettings.requisites.pointHint')}
            value={point.lat}
            inputMode="decimal"
            maxLength={20}
            onChange={(e) => {
              setPoint({ ...point, lat: e.target.value });
            }}
          />
          <Input
            label={t('adminSettings.requisites.lng')}
            value={point.lng}
            inputMode="decimal"
            maxLength={20}
            onChange={(e) => {
              setPoint({ ...point, lng: e.target.value });
            }}
          />
        </fieldset>
        {readOnly ? null : (
          <Button type="submit" loading={busy} className="self-start">
            {t('adminSettings.save')}
          </Button>
        )}
      </form>
    </Card>
  );
}
