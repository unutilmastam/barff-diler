import { errorMessage, useSession } from '@barff/core';
import {
  NOTIFICATION_EVENTS,
  PERSONAL_TARGETS,
  TELEGRAM_PURGE_HOURS,
  defaultPersonalRoute,
  formatUzPhone,
  telegramLinkedUserListSchema,
  telegramPersonalRouteSchema,
  telegramPurgeSchema,
  telegramRoleKeyListSchema,
  telegramRoleKeySchema,
  type TelegramKeyRole,
  type TelegramLinkedUser,
  type TelegramPersonalRoute,
  type TelegramRoleKey,
} from '@barff/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  Skeleton,
  SkeletonGroup,
  Switch,
  toast,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Eye, EyeOff, RefreshCw, Trash2, TriangleAlert, Unlink, Users } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

/**
 * B27 (docs/16 §8): hodim turi kalitlari, ulangan hodimlar, shaxsiy xabarlar matritsasi (R27)
 * va bot xabarlarini o'chirish (R26).
 */

const KEYS_KEY = ['admin', 'telegram', 'keys'];
const USERS_KEY = ['admin', 'telegram', 'users'];
const PERSONAL_KEY = ['admin', 'telegram', 'personal'];

function CardSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-3">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-14" />
      <Skeleton className="h-14" />
    </SkeletonGroup>
  );
}

/* ------------------------------------------------------------------ kalitlar */

export function RoleKeysCard() {
  const { t } = useTranslation();
  const session = useSession();
  const keys = useQuery({
    queryKey: KEYS_KEY,
    // Maxfiy kalitlar qurilma keshiga yozilmaydi (B23 so'rov keshi).
    meta: { persist: false },
    queryFn: ({ signal }) =>
      session.request('/admin/telegram/keys', telegramRoleKeyListSchema, { signal }),
  });

  return (
    <Card padding="lg" elevation="sm" className="flex flex-col gap-4">
      <div>
        <h2 className="font-heading text-lg font-semibold">{t('tg.keys')}</h2>
        <p className="text-sm text-2">{t('tg.keysText')}</p>
      </div>
      {keys.isPending ? (
        <CardSkeleton />
      ) : keys.isError ? (
        <ErrorState
          title={t('tg.loadError')}
          description={errorMessage(t, keys.error)}
          retryLabel={t('common.retry')}
          retrying={keys.isFetching}
          onRetry={() => void keys.refetch()}
        />
      ) : (
        <ul className="flex flex-col divide-y divide-border/70">
          {keys.data.map((k) => (
            <KeyRow key={k.role} item={k} />
          ))}
        </ul>
      )}
      <ol className="list-decimal space-y-1 rounded-lg bg-surface-2 p-3 pl-7 text-sm text-2">
        <li>{t('tg.keyStep1')}</li>
        <li>{t('tg.keyStep2')}</li>
        <li>{t('tg.keyStep3')}</li>
      </ol>
    </Card>
  );
}

function KeyRow({ item }: { item: TelegramRoleKey }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [shown, setShown] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const label = t(`tg.keyRole.${item.role}`);

  const rotate = async (role: TelegramKeyRole) => {
    const next = await session.request(`/admin/telegram/keys/${role}`, telegramRoleKeySchema, {
      method: 'POST',
    });
    qc.setQueryData<TelegramRoleKey[]>(KEYS_KEY, (list) =>
      list?.map((k) => (k.role === next.role ? next : k)),
    );
    setShown(true);
    toast.success(t('tg.keyRotated', { role: label }));
  };
  const create = useMutation({
    mutationFn: rotate,
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{label}</p>
        {item.key ? (
          <p className="font-mono text-sm tracking-wider text-2" aria-live="polite">
            {shown ? item.key : '••••-••••-••••'}
          </p>
        ) : (
          <p className="text-sm text-3">{t('tg.keyNone')}</p>
        )}
      </div>
      {item.key ? (
        <div className="flex items-center gap-1">
          <IconButton
            variant="ghost"
            label={shown ? t('tg.keyHide') : t('tg.keyShow')}
            icon={shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            onClick={() => {
              setShown((v) => !v);
            }}
          />
          <IconButton
            variant="ghost"
            label={t('tg.keyCopy', { role: label })}
            icon={<Copy aria-hidden />}
            onClick={() => {
              void navigator.clipboard.writeText(item.key ?? '').then(
                () => {
                  toast.success(t('tg.copied'));
                },
                () => {
                  toast.error(t('tg.copyFailed'));
                },
              );
            }}
          />
          <IconButton
            variant="ghost"
            label={t('tg.keyRotate', { role: label })}
            icon={<RefreshCw aria-hidden />}
            onClick={() => {
              setConfirm(true);
            }}
          />
        </div>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          loading={create.isPending}
          onClick={() => {
            create.mutate(item.role);
          }}
        >
          {t('tg.keyCreate')}
        </Button>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('tg.keyRotateConfirm', { role: label })}
        description={t('tg.keyRotateText')}
        confirmLabel={t('tg.keyRotateShort')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => rotate(item.role)}
      />
    </li>
  );
}

/* ------------------------------------------------------------------ ulangan hodimlar */

export function LinkedUsersCard() {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [unlinking, setUnlinking] = useState<TelegramLinkedUser | null>(null);
  const users = useQuery({
    queryKey: USERS_KEY,
    queryFn: ({ signal }) =>
      session.request('/admin/telegram/users', telegramLinkedUserListSchema, { signal }),
  });

  let body;
  if (users.isPending) body = <CardSkeleton />;
  else if (users.isError)
    body = (
      <ErrorState
        title={t('tg.loadError')}
        description={errorMessage(t, users.error)}
        retryLabel={t('common.retry')}
        retrying={users.isFetching}
        onRetry={() => void users.refetch()}
      />
    );
  else if (users.data.length === 0)
    body = (
      <EmptyState
        icon={<Users aria-hidden />}
        title={t('tg.linkedEmpty')}
        description={t('tg.linkedEmptyText')}
      />
    );
  else
    body = (
      <ul className="flex flex-col divide-y divide-border/70">
        {users.data.map((u) => (
          <li key={u.id} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{u.fullName}</p>
              <p className="truncate text-sm text-2">
                {t(`roles.${u.role}`, { defaultValue: u.role })}
                {u.username ? ` · @${u.username}` : ''}
                {u.linkedPhone ? ` · ${formatUzPhone(u.linkedPhone)}` : ` · ${t('tg.viaApp')}`}
              </p>
              {u.phoneChanged ? (
                <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-warning">
                  <TriangleAlert aria-hidden className="size-3.5" />
                  {t('tg.phoneChanged')}
                </p>
              ) : null}
            </div>
            <IconButton
              variant="ghost"
              label={t('tg.unlink', { name: u.fullName })}
              icon={<Unlink aria-hidden />}
              onClick={() => {
                setUnlinking(u);
              }}
            />
          </li>
        ))}
      </ul>
    );

  return (
    <Card padding="lg" elevation="sm" className="flex flex-col gap-4">
      <div>
        <h2 className="font-heading text-lg font-semibold">{t('tg.linked')}</h2>
        <p className="text-sm text-2">{t('tg.linkedText')}</p>
      </div>
      {body}
      <ConfirmDialog
        open={unlinking !== null}
        onOpenChange={(o) => {
          if (!o) setUnlinking(null);
        }}
        title={t('tg.unlinkConfirm', { name: unlinking?.fullName ?? '' })}
        description={t('tg.unlinkText')}
        confirmLabel={t('tg.unlinkShort')}
        cancelLabel={t('common.cancel')}
        tone="danger"
        onConfirm={async () => {
          if (!unlinking) return;
          await session.request(`/admin/telegram/users/${unlinking.id}`, z.unknown(), {
            method: 'DELETE',
          });
          toast.success(t('tg.unlinked'));
          void qc.invalidateQueries({ queryKey: USERS_KEY });
        }}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ shaxsiy xabarlar (R27) */

const routeKey = (r: Pick<TelegramPersonalRoute, 'event' | 'target'>) => `${r.event}:${r.target}`;

export function PersonalRoutesCard() {
  const { t } = useTranslation();
  const session = useSession();
  const routes = useQuery({
    queryKey: PERSONAL_KEY,
    queryFn: ({ signal }) =>
      session.request('/admin/telegram/personal-routes', z.array(telegramPersonalRouteSchema), {
        signal,
      }),
  });

  return (
    <Card padding="lg" elevation="sm" className="flex flex-col gap-4">
      <div>
        <h2 className="font-heading text-lg font-semibold">{t('tg.personal')}</h2>
        <p className="text-sm text-2">{t('tg.personalText')}</p>
      </div>
      {routes.isPending ? (
        <CardSkeleton />
      ) : routes.isError ? (
        <ErrorState
          title={t('tg.loadError')}
          description={errorMessage(t, routes.error)}
          retryLabel={t('common.retry')}
          retrying={routes.isFetching}
          onRetry={() => void routes.refetch()}
        />
      ) : (
        <PersonalTable routes={routes.data} />
      )}
    </Card>
  );
}

function PersonalTable({ routes }: { routes: TelegramPersonalRoute[] }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const initial = new Map(routes.map((r) => [routeKey(r), r.enabled]));
  const [draft, setDraft] = useState(initial);
  const dirty = [...draft].some(([k, v]) => initial.get(k) !== v);
  const events = NOTIFICATION_EVENTS.filter((e) =>
    PERSONAL_TARGETS.some((p) => defaultPersonalRoute(e, p) !== null),
  );

  const save = useMutation({
    mutationFn: () =>
      session.request('/admin/telegram/personal-routes', z.array(telegramPersonalRouteSchema), {
        method: 'PUT',
        body: {
          routes: routes.map((r) => ({ ...r, enabled: draft.get(routeKey(r)) ?? r.enabled })),
        },
      }),
    onSuccess: (next) => {
      qc.setQueryData(PERSONAL_KEY, next);
      toast.success(t('tg.routesSaved'));
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });

  return (
    <>
      <div className="-mx-2 overflow-x-auto">
        <table className="w-full min-w-120 border-separate border-spacing-x-2 text-sm">
          <thead>
            <tr className="text-left text-xs text-3">
              <th className="py-2 font-medium">{t('tg.event')}</th>
              {PERSONAL_TARGETS.map((p) => (
                <th key={p} className="py-2 text-center font-medium">
                  {t(`tg.target.${p}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {events.map((event) => (
              <tr key={event}>
                <td className="py-1.5 pr-2">{t(`tg.event_${event}`)}</td>
                {PERSONAL_TARGETS.map((target) => {
                  const k = routeKey({ event, target });
                  const value = draft.get(k);
                  return (
                    <td key={target} className="py-1.5 text-center">
                      {value === undefined ? (
                        <span className="text-3" aria-hidden>
                          —
                        </span>
                      ) : (
                        <Switch
                          aria-label={`${t(`tg.event_${event}`)} — ${t(`tg.target.${target}`)}`}
                          checked={value}
                          onCheckedChange={(v) => {
                            setDraft((m) => new Map(m).set(k, v));
                          }}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button
        className="self-end"
        disabled={!dirty}
        loading={save.isPending}
        onClick={() => {
          save.mutate();
        }}
      >
        {t('common.save')}
      </Button>
    </>
  );
}

/* ------------------------------------------------------------------ xabarlarni o'chirish (R26) */

export function PurgeCard() {
  const { t } = useTranslation();
  const session = useSession();
  const [open, setOpen] = useState(false);
  return (
    <Card padding="lg" elevation="sm" className="flex flex-col gap-3">
      <div>
        <h2 className="font-heading text-lg font-semibold">{t('tg.purge')}</h2>
        <p className="text-sm text-2">{t('tg.purgeText', { hours: TELEGRAM_PURGE_HOURS })}</p>
      </div>
      <Button
        variant="secondary"
        className="self-start"
        iconLeft={<Trash2 aria-hidden />}
        onClick={() => {
          setOpen(true);
        }}
      >
        {t('tg.purgeButton')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('tg.purgeConfirm')}
        description={t('tg.purgeText', { hours: TELEGRAM_PURGE_HOURS })}
        confirmLabel={t('tg.purgeButton')}
        cancelLabel={t('common.cancel')}
        tone="danger"
        onConfirm={async () => {
          const res = await session.request('/admin/telegram/purge', telegramPurgeSchema, {
            method: 'POST',
          });
          toast.success(t('tg.purgeDone', { deleted: res.deleted, failed: res.failed }));
        }}
      />
    </Card>
  );
}
