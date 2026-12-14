import { errorMessage, useSession } from '@barff/core';
import { formatUzPhone, isWeakAccessCode, type StaffDevice, type StaffUser } from '@barff/shared';
import {
  Button,
  CodeInput,
  Dialog,
  EmptyState,
  ErrorState,
  SegmentedControl,
  Sheet,
  Skeleton,
  SkeletonGroup,
  toast,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, LockKeyholeOpen, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DEVICES_KEY,
  STAFF_KEY,
  devicesQuery,
  revokeDevice,
  setAccessCode,
  unblockDevice,
} from './api';
import { StaffAvatar } from './StaffAvatar';

const fmt = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('uz-UZ', {
        timeZone: 'Asia/Tashkent',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso))
    : '—';

/** Qurilma nomi — brauzer satridan qisqa (iPhone, Android, kompyuter). */
function deviceName(ua: string | null): string {
  if (!ua) return '—';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Android';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Mac OS/i.test(ua)) return 'Mac';
  return ua.slice(0, 40);
}

/**
 * B25 (R19): hodimga maxfiy kirish kodi. Admin o'zi yozadi yoki "Avtomatik" — server yaratadi.
 * Kod faqat shu oynada bir marta ko'rinadi (serverda faqat xeshi).
 */
export function AccessCodeDialog({
  user,
  onClose,
}: {
  user: StaffUser | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [mode, setMode] = useState<'auto' | 'manual'>('auto');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => {
      if (!user) throw new Error('no user');
      return setAccessCode(session, user.id, mode === 'manual' ? { code } : {});
    },
    onSuccess: (r) => {
      setResult(r.code);
      void qc.invalidateQueries({ queryKey: STAFF_KEY });
    },
    onError: (e) => {
      setError(errorMessage(t, e));
    },
  });

  const close = () => {
    setMode('auto');
    setCode('');
    setError(null);
    setResult(null);
    onClose();
  };

  const submit = () => {
    setError(null);
    if (mode === 'manual') {
      if (!/^\d{5}$/.test(code)) {
        setError(t('access.codeRequired'));
        return;
      }
      if (isWeakAccessCode(code)) {
        setError(t('staffAccess.weak'));
        return;
      }
    }
    save.mutate();
  };

  return (
    <Dialog
      open={user !== null}
      onOpenChange={(o) => {
        if (!o) close();
      }}
      title={t('staffAccess.title', { name: user?.fullName ?? '' })}
      description={result ? t('staffAccess.onceHint') : t('staffAccess.hint')}
    >
      {result ? (
        <div className="space-y-4">
          <p
            className="rounded-lg bg-surface-2 py-5 text-center font-heading text-4xl font-bold tracking-[0.4em] tabular-nums"
            data-access-code
          >
            {result}
          </p>
          <p className="text-sm text-2">{t('staffAccess.howTo')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              iconLeft={<Copy aria-hidden />}
              onClick={() => {
                void navigator.clipboard
                  .writeText(result)
                  .then(() => {
                    toast.success(t('staff.copied'));
                  })
                  .catch(() => {
                    toast.error(t('staff.copyFailed'));
                  });
              }}
            >
              {t('staff.copy')}
            </Button>
            <Button variant="secondary" onClick={close}>
              {t('staff.done')}
            </Button>
          </div>
        </div>
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {user?.accessCodeSetAt ? (
            <p className="rounded-md bg-warning-soft px-3.5 py-2.5 text-sm text-warning">
              {t('staffAccess.replaceWarn', { date: fmt(user.accessCodeSetAt) })}
            </p>
          ) : null}
          <SegmentedControl
            aria-label={t('staffAccess.mode')}
            fullWidth
            value={mode}
            onValueChange={(v) => {
              setMode(v === 'manual' ? 'manual' : 'auto');
              setError(null);
            }}
            items={[
              { value: 'auto', label: t('staffAccess.auto') },
              { value: 'manual', label: t('staffAccess.manual') },
            ]}
          />
          {mode === 'manual' ? (
            <CodeInput
              label={t('access.label')}
              value={code}
              onValueChange={setCode}
              error={error}
            />
          ) : error ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={save.isPending}>
              {t('staffAccess.create')}
            </Button>
            <Button type="button" variant="secondary" onClick={close}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function DeviceList({
  filter,
  userId,
  emptyTitle,
  emptyText,
}: {
  filter: 'blocked' | 'active';
  userId?: string;
  emptyTitle: string;
  emptyText: string;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const q = useQuery(devicesQuery(session, filter, userId));
  const act = useMutation({
    mutationFn: (d: StaffDevice) =>
      filter === 'blocked' ? unblockDevice(session, d.id) : revokeDevice(session, d.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: DEVICES_KEY });
      toast.success(t(filter === 'blocked' ? 'staffAccess.unblocked' : 'staffAccess.revoked'));
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });

  if (q.isPending) {
    return (
      <SkeletonGroup className="space-y-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </SkeletonGroup>
    );
  }
  if (q.isError) {
    return (
      <ErrorState
        description={errorMessage(t, q.error)}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      />
    );
  }
  if (q.data.items.length === 0) {
    return (
      <EmptyState
        icon={filter === 'blocked' ? <ShieldCheck aria-hidden /> : <Smartphone aria-hidden />}
        title={emptyTitle}
        description={emptyText}
      />
    );
  }
  return (
    <ul className="space-y-3">
      {q.data.items.map((d) => (
        <li
          key={d.id}
          className="rounded-lg border border-border bg-surface p-4"
          data-device={d.id}
        >
          <div className="flex items-start gap-3">
            {d.user ? (
              <StaffAvatar user={{ ...d.user }} />
            ) : (
              <span className="grid size-12 shrink-0 place-items-center rounded-full bg-surface-2 text-3">
                <Smartphone className="size-5" aria-hidden />
              </span>
            )}
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold">
                {d.appeal?.fullName ?? d.user?.fullName ?? t('staffAccess.unknown')}
              </p>
              {d.user && d.appeal && d.appeal.fullName !== d.user.fullName ? (
                <p className="text-2">{t('staffAccess.matches', { name: d.user.fullName })}</p>
              ) : null}
              {d.appeal?.phone ? (
                <p className="tabular-nums text-2">{formatUzPhone(d.appeal.phone)}</p>
              ) : null}
              {d.appeal?.note ? <p className="mt-1 text-2">«{d.appeal.note}»</p> : null}
              <p className="mt-1 text-xs text-3">
                {t(
                  `staff.appName.${d.user?.role ?? (d.app === 'diler' ? 'AGENT' : d.app === 'ombor' ? 'WAREHOUSE' : 'COURIER')}`,
                )}{' '}
                · {deviceName(d.userAgent)} ·{' '}
                {filter === 'blocked'
                  ? t('staffAccess.blockedAt', { date: fmt(d.blockedAt) })
                  : t('staffAccess.lastUsed', { date: fmt(d.lastUsedAt ?? d.unlockedAt) })}
              </p>
              {filter === 'blocked' && !d.appeal ? (
                <p className="mt-1 text-xs text-warning">{t('staffAccess.noAppeal')}</p>
              ) : null}
            </div>
          </div>
          <div className="mt-3 flex justify-end">
            <Button
              variant={filter === 'blocked' ? 'primary' : 'ghost'}
              className={filter === 'active' ? 'text-danger' : undefined}
              iconLeft={
                filter === 'blocked' ? <LockKeyholeOpen aria-hidden /> : <Trash2 aria-hidden />
              }
              loading={act.isPending && act.variables.id === d.id}
              onClick={() => {
                act.mutate(d);
              }}
            >
              {filter === 'blocked' ? t('staffAccess.unblock') : t('staffAccess.revoke')}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Murojaatlar: maxfiy kod 3 marta xato — bloklangan qurilmalar (R18). */
export function AppealsSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('staffAccess.appeals')}
      description={t('staffAccess.appealsHint')}
    >
      {open ? (
        <DeviceList
          filter="blocked"
          emptyTitle={t('staffAccess.noBlocked')}
          emptyText={t('staffAccess.noBlockedText')}
        />
      ) : null}
    </Sheet>
  );
}

/** Hodimning tasdiqlangan qurilmalari — bekor qilish (sessiya yopiladi, kod qayta so'raladi). */
export function DevicesSheet({ user, onClose }: { user: StaffUser | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Sheet
      open={user !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('staffAccess.devicesOf', { name: user?.fullName ?? '' })}
      description={t('staffAccess.devicesHint')}
    >
      {user ? (
        <DeviceList
          filter="active"
          userId={user.id}
          emptyTitle={t('staffAccess.noDevices')}
          emptyText={t('staffAccess.noDevicesText')}
        />
      ) : null}
    </Sheet>
  );
}
