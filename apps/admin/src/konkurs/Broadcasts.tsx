import { useSession } from '@barff/core';
import { konkursBroadcastsSchema, type KonkursBroadcastInput } from '@barff/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Select,
  Skeleton,
  Textarea,
  toast,
} from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Send, Square } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';

/** B121: botda e'lon yuborish (ishtirokchilar / ro'yxatdan o'tganlar / hammasi). */
const KEY = ['konkurs', 'broadcasts'] as const;
const AUDIENCE: Record<KonkursBroadcastInput['audience'], string> = {
  participants: 'Faqat ishtirokchilar',
  registered: 'Ro‘yxatdan o‘tganlar',
  all: 'Botga kirgan hamma',
};
const STATUS: Record<string, string> = {
  running: 'Yuborilmoqda',
  done: 'Yuborildi',
  stopped: 'To‘xtatildi',
};
const dt = new Intl.DateTimeFormat('uz-UZ', {
  timeZone: 'Asia/Tashkent',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : dt.format(d);
};
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Xatolik');
const sent = z.object({ id: z.number(), total: z.number() });
const ok = z.object({ ok: z.literal(true) });

export function Broadcasts() {
  const session = useSession();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) =>
      session.request('/konkurs/broadcasts', konkursBroadcastsSchema, { signal }),
    refetchInterval: (query) =>
      query.state.data?.items.some((b) => b.status === 'running') ? 4000 : false,
  });
  const [audience, setAudience] = useState<KonkursBroadcastInput['audience']>('all');
  const [text, setText] = useState('');
  const [ask, setAsk] = useState(false);
  const running = q.data?.items.some((b) => b.status === 'running') ?? false;

  return (
    <div className="flex flex-col gap-4">
      <Card padding="lg" className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 font-heading text-lg">
          <Megaphone aria-hidden size={20} className="text-primary" /> E’lon yuborish
        </h2>
        <Select
          label="Kimga"
          value={audience}
          onValueChange={(v) => {
            if (v === 'all' || v === 'participants' || v === 'registered') setAudience(v);
          }}
          options={Object.entries(AUDIENCE).map(([value, label]) => ({ value, label }))}
        />
        <Textarea
          label="Matn"
          value={text}
          maxLength={4000}
          rows={5}
          hint="Qalin yozish: <b>matn</b>"
          onChange={(e) => {
            setText(e.target.value);
          }}
        />
        <Button
          size="lg"
          disabled={text.trim().length < 2 || running}
          onClick={() => {
            setAsk(true);
          }}
        >
          <Send aria-hidden size={18} /> Yuborish
        </Button>
        {running ? (
          <p className="text-sm text-2">Oldingi e’lon yuborilmoqda — tugashini kuting.</p>
        ) : null}
      </Card>
      <ConfirmDialog
        open={ask}
        onOpenChange={setAsk}
        title="E’lon yuborilsinmi?"
        description={`${AUDIENCE[audience]} — botda xabar oladi.`}
        confirmLabel="Yuborish"
        onConfirm={async () => {
          try {
            const r = await session.request('/konkurs/broadcasts', sent, {
              method: 'POST',
              body: { audience, text: text.trim() },
            });
            toast.success(`Yuborish boshlandi: ${String(r.total)} kishi`);
            setText('');
            setAsk(false);
            await qc.invalidateQueries({ queryKey: KEY });
          } catch (e) {
            toast.error(errText(e));
            throw e;
          }
        }}
      />

      <Card padding="lg" className="flex flex-col gap-3">
        <h2 className="font-heading text-lg">Yuborilgan e’lonlar</h2>
        {q.isPending ? (
          <Skeleton className="h-20 w-full rounded-md" />
        ) : q.isError ? (
          <ErrorState
            title="E’lonlar olinmadi"
            onRetry={() => void q.refetch()}
            retrying={q.isFetching}
          />
        ) : q.data.items.length === 0 ? (
          <EmptyState icon={<Megaphone aria-hidden />} title="Hali e’lon yuborilmagan" />
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {q.data.items.map((b) => (
              <li key={b.id} className="flex flex-col gap-1 py-3">
                <p className="line-clamp-3 text-sm whitespace-pre-line">{b.text}</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-2">
                  <span className="font-medium text-1">{STATUS[b.status] ?? b.status}</span>
                  <span>
                    {b.sent}/{b.total}
                    {b.failed > 0 ? ` · ${String(b.failed)} xato` : ''}
                  </span>
                  <span>{when(b.createdAt)}</span>
                  <span>{(AUDIENCE as Record<string, string | undefined>)[b.audience] ?? ''}</span>
                </div>
                {b.status === 'running' ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="self-start"
                    onClick={() => {
                      session
                        .request(`/konkurs/broadcasts/${String(b.id)}/stop`, ok, {
                          method: 'POST',
                          body: {},
                        })
                        .then(() => qc.invalidateQueries({ queryKey: KEY }))
                        .catch((e: unknown) => {
                          toast.error(errText(e));
                        });
                    }}
                  >
                    <Square aria-hidden size={16} /> To‘xtatish
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
