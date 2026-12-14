import { errorMessage, formatTashkentDate, useSession } from '@barff/core';
import {
  CHAT_PURPOSES,
  NOTIFICATION_EVENTS,
  telegramGroupCodeSchema,
  telegramRouteSchema,
  telegramStatusSchema,
  type ChatPurpose,
  type TelegramChatPurpose,
  type TelegramGroupCode,
  type TelegramRoute,
  type TelegramStatus,
} from '@barff/shared';
import {
  accentToneClass,
  Button,
  Card,
  cn,
  ConfirmDialog,
  ErrorState,
  Input,
  PageBody,
  PageHeader,
  Skeleton,
  SkeletonGroup,
  Switch,
  toast,
  type AccentTone,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Copy, KeyRound, Link2, Send, Trash2, Users } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { LinkedUsersCard, PersonalRoutesCard, PurgeCard, RoleKeysCard } from './TelegramStaffCards';

const KEY = ['admin', 'telegram'];
const BOTFATHER = 'https://t.me/BotFather';

const STATUS_TONE: Record<TelegramStatus['status'], AccentTone> = {
  CONNECTED: 'done',
  ERROR: 'danger',
  DISCONNECTED: 'neutral',
};

function useStatus() {
  const session = useSession();
  return useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => session.request('/admin/telegram', telegramStatusSchema, { signal }),
  });
}

function dateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const hm = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Asia/Tashkent',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
  return `${formatTashkentDate(iso)} ${hm}`;
}

/** Admin → Tizim sozlamalari → Telegram bot (docs/12 §2). */
export function TelegramPage() {
  const { t } = useTranslation();
  const status = useStatus();

  let body;
  if (status.isPending) {
    body = (
      <SkeletonGroup className="flex flex-col gap-3">
        <Skeleton className="h-48" />
        <Skeleton className="h-40" />
      </SkeletonGroup>
    );
  } else if (status.isError) {
    body = (
      <ErrorState
        title={t('tg.loadError')}
        description={errorMessage(t, status.error)}
        retryLabel={t('common.retry')}
        retrying={status.isFetching}
        onRetry={() => void status.refetch()}
      />
    );
  } else {
    const s = status.data;
    body =
      s.status === 'DISCONNECTED' ? (
        <ConnectCard status={s} />
      ) : (
        <>
          <StatusCard status={s} />
          <RoleKeysCard />
          <LinkedUsersCard />
          <PersonalRoutesCard />
          <PurgeCard />
          <GroupsCard status={s} />
          <RoutesCard status={s} />
        </>
      );
  }

  return (
    <>
      <PageHeader
        title={t('tg.title')}
        subtitle={t('tg.subtitle')}
        leading={
          <Link
            to="/system-settings"
            aria-label={t('common.back')}
            className="grid size-11 shrink-0 place-items-center rounded-full text-2 hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
          >
            <ArrowLeft aria-hidden className="size-5.5" />
          </Link>
        }
      />
      <PageBody className="flex max-w-2xl flex-col gap-4 pb-6">{body}</PageBody>
    </>
  );
}

function TokenForm({ onDone, submitLabel }: { onDone?: () => void; submitLabel: string }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (value: string) =>
      session.request('/admin/telegram/token', telegramStatusSchema, {
        method: 'PUT',
        body: { token: value },
        timeoutMs: 30_000,
      }),
    onSuccess: (next) => {
      qc.setQueryData(KEY, next);
      setToken('');
      toast.success(t('tg.connected'));
      onDone?.();
    },
    onError: (e) => {
      setError(errorMessage(t, e));
    },
  });
  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    save.mutate(token.trim());
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Input
        label={t('tg.token')}
        type="password"
        autoComplete="off"
        spellCheck={false}
        inputMode="text"
        placeholder="123456789:AA…"
        iconLeft={<KeyRound aria-hidden />}
        value={token}
        onChange={(e) => {
          setToken(e.target.value);
        }}
        hint={t('tg.tokenHint')}
        error={error ?? undefined}
      />
      <Button type="submit" loading={save.isPending} disabled={token.trim().length < 20}>
        {submitLabel}
      </Button>
    </form>
  );
}

function ConnectCard({ status }: { status: TelegramStatus }) {
  const { t } = useTranslation();
  const steps = [t('tg.step1'), t('tg.step2'), t('tg.step3')];
  return (
    <Card padding="lg" elevation="sm" className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="grid size-11 place-items-center rounded-full bg-info-soft text-info [&>svg]:size-5.5"
        >
          <Send />
        </span>
        <div className="min-w-0">
          <h2 className="font-heading text-lg font-semibold">{t('tg.connectTitle')}</h2>
          <p className="text-sm text-2">{t('tg.connectText')}</p>
        </div>
      </div>
      <ol className="flex flex-col gap-2">
        {steps.map((step, i) => (
          <li key={i} className="flex items-start gap-3 text-[15px]">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary tabular-nums">
              {i + 1}
            </span>
            <span className="pt-0.5">
              {step}
              {i === 0 ? (
                <>
                  {' '}
                  <a
                    href={BOTFATHER}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-primary underline-offset-2 hover:underline"
                  >
                    @BotFather
                  </a>
                </>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      {status.configured ? (
        <TokenForm submitLabel={t('tg.connect')} />
      ) : (
        <p role="alert" className="rounded-md bg-warning-soft p-3 text-sm text-warning">
          {t('tg.notConfigured')}
        </p>
      )}
      {status.lastError ? (
        <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-danger">
          {status.lastError}
        </p>
      ) : null}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md bg-surface-2 p-3">
      <dt className="text-xs text-3">{label}</dt>
      <dd className="mt-0.5 font-heading text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function StatusCard({ status: s }: { status: TelegramStatus }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [replace, setReplace] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  return (
    <Card padding="lg" elevation="sm" className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center rounded-full bg-info-soft text-info [&>svg]:size-5.5"
        >
          <Send />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-heading text-lg font-semibold">
            {s.bot ? s.bot.name : t('tg.title')}
          </h2>
          <p className="truncate text-sm text-2">
            {s.bot ? (
              <a
                href={`https://t.me/${s.bot.username}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline-offset-2 hover:underline"
              >
                @{s.bot.username}
              </a>
            ) : null}
            {s.tokenLast4 ? ` · ${t('tg.tokenEnds', { last4: s.tokenLast4 })}` : ''}
          </p>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold',
            accentToneClass[STATUS_TONE[s.status]],
          )}
        >
          {t(`tg.status.${s.status}`)}
        </span>
      </div>
      {s.lastError ? (
        <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-danger">
          {s.lastError}
        </p>
      ) : null}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={t('tg.linkedUsers')} value={s.linkedUsers} />
        <Stat label={t('tg.sent24h')} value={s.outbox.sent24h} />
        <Stat label={t('tg.pending')} value={s.outbox.pending} />
        <Stat label={t('tg.failed24h')} value={s.outbox.failed24h} />
      </dl>
      <p className="text-xs text-3">
        {t('tg.lastUpdate')}: {dateTime(s.lastUpdateAt)} · {t('tg.connectedAt')}:{' '}
        {dateTime(s.connectedAt)}
      </p>
      {replace ? (
        <TokenForm
          submitLabel={t('tg.replaceToken')}
          onDone={() => {
            setReplace(false);
          }}
        />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          iconLeft={<KeyRound aria-hidden />}
          onClick={() => {
            setReplace((v) => !v);
          }}
        >
          {replace ? t('common.cancel') : t('tg.replaceToken')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-danger"
          onClick={() => {
            setDisconnectOpen(true);
          }}
        >
          {t('tg.disconnect')}
        </Button>
      </div>
      <ConfirmDialog
        open={disconnectOpen}
        onOpenChange={setDisconnectOpen}
        title={t('tg.disconnectConfirm')}
        description={t('tg.disconnectText')}
        confirmLabel={t('tg.disconnect')}
        cancelLabel={t('common.cancel')}
        tone="danger"
        onConfirm={async () => {
          const next = await session.request('/admin/telegram/token', telegramStatusSchema, {
            method: 'DELETE',
          });
          qc.setQueryData(KEY, next);
          toast.success(t('tg.disconnected'));
        }}
      />
    </Card>
  );
}

function GroupsCard({ status: s }: { status: TelegramStatus }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [code, setCode] = useState<TelegramGroupCode | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);

  const makeCode = useMutation({
    mutationFn: (purpose: ChatPurpose) =>
      session.request('/admin/telegram/group-code', telegramGroupCodeSchema, {
        method: 'POST',
        body: { purpose },
      }),
    onSuccess: setCode,
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });
  const test = useMutation({
    mutationFn: (purpose: TelegramChatPurpose) =>
      session.request('/admin/telegram/test', z.object({ sent: z.number() }), {
        method: 'POST',
        body: { purpose },
      }),
    onSuccess: (r) => {
      if (r.sent > 0) toast.success(t('tg.testSent'));
      else toast.error(t('tg.testNone'));
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t('tg.copied'));
    } catch {
      // Clipboard ruxsati yo'q — matn ekranda ko'rinib turibdi.
    }
  };

  return (
    <Card padding="lg" elevation="sm" className="flex flex-col gap-4">
      <div>
        <h2 className="font-heading text-lg font-semibold">{t('tg.groups')}</h2>
        <p className="text-sm text-2">{t('tg.groupsText')}</p>
      </div>
      <ul className="divide-y divide-border/70 overflow-hidden rounded-md border border-border/70">
        {CHAT_PURPOSES.map((purpose) => {
          const linked = s.groups.filter((g) => g.purpose === purpose);
          return (
            <li key={purpose} className="flex flex-col gap-2 p-3">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-primary [&>svg]:size-4.5"
                >
                  <Users />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{t(`tg.purpose.${purpose}`)}</p>
                  {linked.length === 0 ? (
                    <p className="truncate text-sm text-3">{t('tg.notLinked')}</p>
                  ) : null}
                </div>
                {linked.length > 0 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={test.isPending && test.variables === purpose}
                    iconLeft={<Send aria-hidden />}
                    onClick={() => {
                      test.mutate(purpose);
                    }}
                  >
                    <span className="max-sm:sr-only">{t('tg.test')}</span>
                  </Button>
                ) : null}
                <Button
                  variant="secondary"
                  size="sm"
                  loading={makeCode.isPending && makeCode.variables === purpose}
                  iconLeft={<Link2 aria-hidden />}
                  onClick={() => {
                    makeCode.mutate(purpose);
                  }}
                >
                  <span className="max-sm:sr-only">{t('tg.link')}</span>
                </Button>
              </div>
              {linked.map((g) => (
                <div key={g.id} className="flex items-center gap-2 pl-12 text-sm">
                  <span className="min-w-0 flex-1 truncate text-2">
                    {g.title ?? `#${g.id}`} · {formatTashkentDate(g.linkedAt)}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t('tg.unlinkGroup')}
                    className="text-danger"
                    loading={removing === g.id}
                    onClick={() => {
                      setRemoving(g.id);
                      void session
                        .request(`/admin/telegram/chats/${g.id}`, null, { method: 'DELETE' })
                        .then(() => qc.invalidateQueries({ queryKey: KEY }))
                        .catch((e: unknown) => {
                          toast.error(errorMessage(t, e));
                        })
                        .finally(() => {
                          setRemoving(null);
                        });
                    }}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              ))}
              {code?.purpose === purpose ? (
                <div className="flex flex-col gap-2 rounded-md bg-surface-2 p-3 text-sm">
                  <p className="text-2">{t('tg.codeHelp', { bot: `@${code.botUsername}` })}</p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 rounded-sm bg-surface px-3 py-2 font-mono text-[15px] font-semibold tracking-wide">
                      /ulash {code.code}
                    </code>
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={t('tg.copy')}
                      iconLeft={<Copy aria-hidden />}
                      onClick={() => void copy(`/ulash ${code.code}`)}
                    >
                      <span className="max-sm:sr-only">{t('tg.copy')}</span>
                    </Button>
                  </div>
                  <p className="text-xs text-3">
                    {t('tg.codeExpires', { time: dateTime(code.expiresAt) })}
                  </p>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        iconLeft={<Send aria-hidden />}
        loading={test.isPending && test.variables === 'USER'}
        onClick={() => {
          test.mutate('USER');
        }}
      >
        {t('tg.testMe')}
      </Button>
    </Card>
  );
}

function routeKey(r: Pick<TelegramRoute, 'event' | 'purpose'>) {
  return `${r.event}:${r.purpose}`;
}

function RoutesCard({ status: s }: { status: TelegramStatus }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const initial = new Map(s.routes.map((r) => [routeKey(r), r.enabled]));
  const [draft, setDraft] = useState<Map<string, boolean>>(initial);
  const dirty = [...draft].some(([k, v]) => initial.get(k) !== v);

  const save = useMutation({
    mutationFn: () => {
      const routes: TelegramRoute[] = NOTIFICATION_EVENTS.flatMap((event) =>
        CHAT_PURPOSES.map((purpose) => ({
          event,
          purpose,
          enabled: draft.get(routeKey({ event, purpose })) ?? false,
        })),
      );
      return session.request('/admin/telegram/routes', z.array(telegramRouteSchema), {
        method: 'PUT',
        body: { routes },
      });
    },
    onSuccess: () => {
      toast.success(t('tg.routesSaved'));
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });

  return (
    <Card padding="lg" elevation="sm" className="flex flex-col gap-4">
      <div>
        <h2 className="font-heading text-lg font-semibold">{t('tg.routes')}</h2>
        <p className="text-sm text-2">{t('tg.routesText')}</p>
      </div>
      <div className="-mx-2 overflow-x-auto">
        <table className="w-full min-w-120 border-separate border-spacing-x-2 text-sm">
          <thead>
            <tr className="text-left text-xs text-3">
              <th className="py-2 font-medium">{t('tg.event')}</th>
              {CHAT_PURPOSES.map((p) => (
                <th key={p} className="py-2 text-center font-medium">
                  {t(`tg.purpose.${p}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {NOTIFICATION_EVENTS.map((event) => (
              <tr key={event} className="border-t border-border/70">
                <td className="py-1.5 pr-2">{t(`tg.event_${event}`)}</td>
                {CHAT_PURPOSES.map((purpose) => {
                  const k = routeKey({ event, purpose });
                  return (
                    <td key={purpose} className="py-1.5 text-center">
                      <Switch
                        aria-label={`${t(`tg.event_${event}`)} — ${t(`tg.purpose.${purpose}`)}`}
                        checked={draft.get(k) ?? false}
                        onCheckedChange={(v) => {
                          setDraft((m) => new Map(m).set(k, v));
                        }}
                      />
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
    </Card>
  );
}
