import { useSession } from '@barff/core';
import { auditListSchema, type AuditEntry } from '@barff/shared';
import { Button, Card, EmptyState, Input, PageBody, PageHeader, Select } from '@barff/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { FileClock } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '../finance/common';
import { fmtDateTime } from '../finance/format';
import { BOARD_KEY, type AuditFilter } from './api';

const ALL = '_all';

function pretty(v: unknown): string {
  if (v === null || v === undefined) return '—';
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return '—';
  }
}

/** Audit jurnali (docs/07): kim, qachon, nimani o'zgartirdi — faqat ko'rish. */
export function AuditPage() {
  const { t } = useTranslation();
  const session = useSession();
  const [f, setF] = useState<AuditFilter>({ q: '', entity: '' });
  const q = useInfiniteQuery({
    queryKey: [...BOARD_KEY, 'audit', f.q.trim(), f.entity],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam, signal }) => {
      const p = new URLSearchParams();
      if (f.q.trim()) p.set('q', f.q.trim());
      if (f.entity) p.set('entity', f.entity);
      if (pageParam !== null) p.set('before', String(pageParam));
      const s = p.toString();
      return session.request(`/admin/audit${s ? `?${s}` : ''}`, auditListSchema, { signal });
    },
    getNextPageParam: (last) => last.nextBefore,
    placeholderData: (prev) => prev,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const entities = q.data?.pages[0]?.entities ?? [];
  return (
    <>
      <PageHeader title={t('board.audit.title')} subtitle={t('board.audit.subtitle')} />
      <PageBody className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <Input
            type="search"
            label={t('board.audit.search')}
            value={f.q}
            onChange={(e) => {
              setF({ ...f, q: e.target.value });
            }}
            containerClassName="min-w-60 flex-1"
          />
          <Select
            label={t('board.audit.entity')}
            value={f.entity || ALL}
            onValueChange={(v) => {
              setF({ ...f, entity: v === ALL ? '' : v });
            }}
            options={[
              { value: ALL, label: t('board.map.all') },
              ...entities.map((e) => ({ value: e, label: e })),
            ]}
            className="w-56"
          />
        </div>
        <QueryState
          pending={q.isPending}
          error={q.isError ? q.error : null}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
        >
          {() =>
            items.length === 0 ? (
              <EmptyState icon={<FileClock aria-hidden />} title={t('board.audit.empty')} />
            ) : (
              <>
                <Card padding="none">
                  <ol className="divide-y divide-border">
                    {items.map((e) => (
                      <AuditRow key={e.id} e={e} />
                    ))}
                  </ol>
                </Card>
                {q.hasNextPage ? (
                  <Button
                    variant="secondary"
                    className="mx-auto"
                    loading={q.isFetchingNextPage}
                    onClick={() => void q.fetchNextPage()}
                  >
                    {t('board.audit.more')}
                  </Button>
                ) : null}
              </>
            )
          }
        </QueryState>
      </PageBody>
    </>
  );
}

function AuditRow({ e }: { e: AuditEntry }) {
  const { t } = useTranslation();
  const hasDiff = e.before !== null || e.after !== null;
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm">
          <span className="font-semibold">{e.userName ?? t('board.feed.system')}</span>
          {e.role ? <span className="text-xs text-3"> · {t(`roles.${e.role}`)}</span> : null}
        </p>
        <span className="text-xs text-3 tabular-nums">{fmtDateTime(e.at)}</span>
      </div>
      <p className="mt-0.5 font-mono text-xs text-2">
        {e.action} · {e.entity}
        {e.entityId ? ` #${e.entityId}` : ''}
        {e.ip ? ` · ${e.ip}` : ''}
      </p>
      {hasDiff ? (
        <details className="mt-1.5">
          <summary className="min-h-8 cursor-pointer text-xs font-semibold text-primary">
            {t('board.audit.details')}
          </summary>
          <div className="mt-2 grid gap-2 md:grid-cols-2">
            <pre className="max-h-64 overflow-auto rounded-md bg-surface-2 p-2 text-[11px]">
              {t('board.audit.before')}
              {'\n'}
              {pretty(e.before)}
            </pre>
            <pre className="max-h-64 overflow-auto rounded-md bg-surface-2 p-2 text-[11px]">
              {t('board.audit.after')}
              {'\n'}
              {pretty(e.after)}
            </pre>
          </div>
        </details>
      ) : null}
    </li>
  );
}
