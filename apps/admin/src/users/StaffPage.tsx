import { errorMessage, useSession } from '@barff/core';
import {
  STAFF_ROLES,
  formatUzPhone,
  roleNeedsAccessCode,
  type StaffRole,
  type StaffUser,
} from '@barff/shared';
import {
  Button,
  Chip,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  PageBody,
  PageHeader,
  PlateBadge,
  Skeleton,
  cn,
  toast,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  KeyRound,
  LockKeyhole,
  Pencil,
  Search,
  ShieldAlert,
  ShieldOff,
  ShieldCheck,
  Smartphone,
  UserPlus,
} from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessCodeDialog, AppealsSheet, DevicesSheet } from './AccessDialogs';
import { STAFF_KEY, deleteStaff, devicesQuery, staffQuery, updateStaff } from './api';
import { StaffAvatar } from './StaffAvatar';
import {
  CreateStaffSheet,
  CredentialsDialog,
  EditStaffSheet,
  PasswordDialog,
  type Credentials,
} from './StaffDialogs';

const roleTone: Record<StaffRole, string> = {
  AGENT: 'bg-primary-soft text-primary',
  WAREHOUSE: 'bg-st-picking-bg text-st-picking',
  COURIER: 'bg-st-way-bg text-st-way',
  MANAGER: 'bg-info-soft text-info',
};

/**
 * Admin → Foydalanuvchilar: admin Agent, Omborchi, Kuryer va Menejerni o'zi qo'shadi va parol
 * beradi; xodim shu parol bilan o'z ilovasiga kiradi. Yangi parol, tahrir, bloklash.
 */
export function StaffPage() {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [role, setRole] = useState<StaffRole | ''>('');
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search);
  const list = useQuery(staffQuery(session, role, q));
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<StaffUser | null>(null);
  const [pwFor, setPwFor] = useState<StaffUser | null>(null);
  const [blockFor, setBlockFor] = useState<StaffUser | null>(null);
  const [deleteFor, setDeleteFor] = useState<StaffUser | null>(null);
  const [creds, setCreds] = useState<Credentials | null>(null);
  const [codeFor, setCodeFor] = useState<StaffUser | null>(null);
  const [devicesFor, setDevicesFor] = useState<StaffUser | null>(null);
  const [appealsOpen, setAppealsOpen] = useState(false);
  const blocked = useQuery({ ...devicesQuery(session, 'blocked'), refetchInterval: 60_000 });
  const blockedCount = blocked.data?.blockedCount ?? 0;

  const toggleActive = useMutation({
    mutationFn: (u: StaffUser) => updateStaff(session, u.id, { isActive: !u.isActive }),
    onSuccess: (u) => {
      void qc.invalidateQueries({ queryKey: STAFF_KEY });
      toast.success(t(u.isActive ? 'staff.activated' : 'staff.blocked', { name: u.fullName }));
      setBlockFor(null);
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });

  const remove = useMutation({
    mutationFn: (u: StaffUser) => deleteStaff(session, u.id),
    onSuccess: (_r, u) => {
      void qc.invalidateQueries({ queryKey: STAFF_KEY });
      toast.success(t('staff.deleted', { name: u.fullName }));
      setDeleteFor(null);
      setEditing(null);
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });

  let body;
  if (list.isPending) {
    body = (
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-36 w-full" />
        ))}
      </div>
    );
  } else if (list.isError) {
    body = (
      <ErrorState
        title={t('staff.loadError')}
        description={errorMessage(t, list.error)}
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
      />
    );
  } else if (list.data.items.length === 0) {
    body = (
      <EmptyState
        icon={<UserPlus aria-hidden />}
        title={q || role ? t('staff.notFound') : t('staff.emptyTitle')}
        description={q || role ? t('staff.notFoundText') : t('staff.emptyText')}
        action={
          q || role ? null : (
            <Button
              iconLeft={<UserPlus aria-hidden />}
              onClick={() => {
                setCreating(true);
              }}
            >
              {t('staff.add')}
            </Button>
          )
        }
      />
    );
  } else {
    body = (
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.data.items.map((u) => (
          <li key={u.id}>
            <article
              data-staff={u.fullName}
              className={cn(
                'flex h-full flex-col rounded-lg border border-border bg-surface p-4 shadow-xs',
                !u.isActive && 'bg-surface-2',
              )}
            >
              <div className="flex items-start gap-3">
                <StaffAvatar user={u} className={cn(!u.isActive && 'opacity-60')} />
                <div className="min-w-0 flex-1">
                  <h3 className={cn('truncate font-semibold', !u.isActive && 'text-3')}>
                    {u.fullName}
                  </h3>
                  {u.phone ? (
                    <p className="text-sm tabular-nums text-2">{formatUzPhone(u.phone)}</p>
                  ) : null}
                  {u.login ? (
                    <p className="text-sm text-2">
                      {t('staff.login')}: <span className="font-mono">{u.login}</span>
                    </p>
                  ) : null}
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-xs font-semibold',
                        roleTone[u.role],
                      )}
                    >
                      {t(`roles.${u.role}`)}
                    </span>
                    {!u.isActive ? (
                      <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">
                        {t('staff.inactive')}
                      </span>
                    ) : null}
                    {roleNeedsAccessCode(u.role) && !u.accessCodeSetAt ? (
                      <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
                        {t('staffAccess.noCode')}
                      </span>
                    ) : null}
                    {u.mustChangePassword ? (
                      <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
                        {t('staff.mustChangeBadge')}
                      </span>
                    ) : null}
                  </div>
                  {u.vehicle ? <PlateBadge value={u.vehicle} className="mt-1.5 text-xs" /> : null}
                </div>
              </div>
              <div className="mt-auto flex flex-wrap gap-1 pt-3">
                <IconButton
                  variant="ghost"
                  label={t('staff.edit', { name: u.fullName })}
                  icon={<Pencil aria-hidden />}
                  onClick={() => {
                    setEditing(u);
                  }}
                />
                <Button
                  variant="ghost"
                  iconLeft={<KeyRound aria-hidden />}
                  aria-label={t('staff.newPasswordFor', { name: u.fullName })}
                  onClick={() => {
                    setPwFor(u);
                  }}
                >
                  {t('staff.newPassword')}
                </Button>
                {roleNeedsAccessCode(u.role) ? (
                  <>
                    <Button
                      variant="ghost"
                      iconLeft={<LockKeyhole aria-hidden />}
                      aria-label={t('staffAccess.buttonFor', { name: u.fullName })}
                      onClick={() => {
                        setCodeFor(u);
                      }}
                    >
                      {t('staffAccess.button')}
                    </Button>
                    <IconButton
                      variant="ghost"
                      label={t('staffAccess.devicesFor', { name: u.fullName })}
                      icon={<Smartphone aria-hidden />}
                      onClick={() => {
                        setDevicesFor(u);
                      }}
                    />
                  </>
                ) : null}
                <Button
                  variant="ghost"
                  className={cn('ml-auto', u.isActive && 'text-danger')}
                  iconLeft={u.isActive ? <ShieldOff aria-hidden /> : <ShieldCheck aria-hidden />}
                  aria-label={t(u.isActive ? 'staff.blockFor' : 'staff.activateFor', {
                    name: u.fullName,
                  })}
                  onClick={() => {
                    if (u.isActive) setBlockFor(u);
                    else toggleActive.mutate(u);
                  }}
                >
                  {u.isActive ? t('staff.block') : t('staff.activate')}
                </Button>
              </div>
            </article>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      <PageHeader
        title={t('staff.title')}
        subtitle={t('staff.subtitle')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant={blockedCount > 0 ? 'danger' : 'secondary'}
              iconLeft={<ShieldAlert aria-hidden />}
              onClick={() => {
                setAppealsOpen(true);
              }}
            >
              {/* Telefonda (360px) faqat ikonka + son — sarlavha sig'ishi uchun. */}
              <span className="max-sm:sr-only">
                {blockedCount > 0
                  ? t('staffAccess.appealsCount', { count: blockedCount })
                  : t('staffAccess.appeals')}
              </span>
              {blockedCount > 0 ? (
                <span aria-hidden className="tabular-nums sm:hidden">
                  {blockedCount}
                </span>
              ) : null}
            </Button>
            <Button
              iconLeft={<UserPlus aria-hidden />}
              onClick={() => {
                setCreating(true);
              }}
            >
              {/* B54: sarlavhada chat ham bor — telefonda faqat ikonka. */}
              <span className="max-sm:sr-only">{t('staff.add')}</span>
            </Button>
          </div>
        }
      />
      <PageBody className="space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <Input
            type="search"
            aria-label={t('staff.search')}
            placeholder={t('staff.search')}
            iconLeft={<Search aria-hidden />}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
            }}
            containerClassName="md:max-w-xs md:flex-1"
          />
          <div
            className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]"
            role="group"
            aria-label={t('staff.role')}
          >
            <Chip
              selected={role === ''}
              onClick={() => {
                setRole('');
              }}
            >
              {t('staff.all')}
            </Chip>
            {STAFF_ROLES.map((r) => (
              <Chip
                key={r}
                selected={role === r}
                onClick={() => {
                  setRole(r);
                }}
              >
                {t(`roles.${r}`)}
              </Chip>
            ))}
          </div>
        </div>
        {body}
      </PageBody>

      <CreateStaffSheet
        open={creating}
        onOpenChange={setCreating}
        onCreated={(c) => {
          setCreating(false);
          setCreds(c);
        }}
      />
      <EditStaffSheet
        user={editing}
        onClose={() => {
          setEditing(null);
        }}
        onDelete={setDeleteFor}
      />
      <PasswordDialog
        user={pwFor}
        onClose={() => {
          setPwFor(null);
        }}
        onDone={(c) => {
          setPwFor(null);
          setCreds(c);
        }}
      />
      <AccessCodeDialog
        user={codeFor}
        onClose={() => {
          setCodeFor(null);
        }}
      />
      <DevicesSheet
        user={devicesFor}
        onClose={() => {
          setDevicesFor(null);
        }}
      />
      <AppealsSheet open={appealsOpen} onOpenChange={setAppealsOpen} />
      <CredentialsDialog
        creds={creds}
        onClose={() => {
          setCreds(null);
        }}
      />
      <ConfirmDialog
        open={blockFor !== null}
        onOpenChange={(o) => {
          if (!o) setBlockFor(null);
        }}
        tone="danger"
        title={t('staff.blockTitle', { name: blockFor?.fullName ?? '' })}
        description={t('staff.blockText')}
        confirmLabel={t('staff.block')}
        onConfirm={async () => {
          if (blockFor) await toggleActive.mutateAsync(blockFor).catch(() => undefined);
        }}
      />
      <ConfirmDialog
        open={deleteFor !== null}
        onOpenChange={(o) => {
          if (!o) setDeleteFor(null);
        }}
        tone="danger"
        title={t('staff.deleteTitle', { name: deleteFor?.fullName ?? '' })}
        description={t('staff.deleteText')}
        confirmLabel={t('staff.delete')}
        onConfirm={async () => {
          if (deleteFor) await remove.mutateAsync(deleteFor).catch(() => undefined);
        }}
      />
    </>
  );
}
