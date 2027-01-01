import { useSession } from '@barff/core';
import { konkursSettingsViewSchema, type KonkursAdminSettings } from '@barff/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  Input,
  Skeleton,
  Textarea,
  toast,
} from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, PauseCircle, PlayCircle, Save } from 'lucide-react';
import { useState } from 'react';

/**
 * B121: konkurs boshqaruvi — to'xtatish/davom ettirish, nom, boshlanish/tugash sanasi, bot matnlari.
 * Bot tokeni va AI kaliti maxfiy — ular faqat SMY Control'da kiritiladi.
 */
const KEY = ['konkurs', 'settings'] as const;
const TZ_MS = 5 * 3600_000; // Asia/Tashkent — UTC+5, yozgi vaqt yo'q
/** ISO (UTC) → `<input type="datetime-local">` qiymati (Toshkent vaqti). */
const toLocal = (iso: string | null) =>
  iso ? new Date(new Date(iso).getTime() + TZ_MS).toISOString().slice(0, 16) : '';
/** Toshkent vaqtidagi `YYYY-MM-DDTHH:mm` → ISO (UTC). */
const toIso = (v: string) => {
  if (!v) return null;
  const t = Date.parse(`${v}:00.000Z`);
  return Number.isNaN(t) ? null : new Date(t - TZ_MS).toISOString();
};
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Xatolik');

type TextKey = Extract<
  keyof KonkursAdminSettings,
  | 'welcomeText'
  | 'rulesText'
  | 'helpText'
  | 'successText'
  | 'closedText'
  | 'pausedText'
  | 'notBarffText'
>;
const TEXTS: { key: TextKey; label: string; max: number }[] = [
  { key: 'welcomeText', label: 'Salomlashish (/start)', max: 1500 },
  { key: 'rulesText', label: 'Qoidalar', max: 3500 },
  { key: 'helpText', label: 'Yordam', max: 1500 },
  { key: 'successText', label: 'Muvaffaqiyatli qatnashganda', max: 1000 },
  { key: 'closedText', label: 'Konkurs yopiq bo‘lganda', max: 1000 },
  { key: 'pausedText', label: 'To‘xtatilganda', max: 1000 },
  { key: 'notBarffText', label: 'Rasmda BARFF topilmasa', max: 500 },
];

export function Manage() {
  const session = useSession();
  const q = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) =>
      session.request('/konkurs/settings', konkursSettingsViewSchema, { signal }),
  });
  if (q.isPending) return <Skeleton className="h-64 w-full rounded-lg" />;
  if (q.isError)
    return (
      <ErrorState
        title="Sozlamalar olinmadi"
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      />
    );
  return <Form key={q.dataUpdatedAt} s={q.data.settings} bot={q.data.bot} />;
}

function Form({
  s,
  bot,
}: {
  s: KonkursAdminSettings;
  bot: { connected: boolean; username: string | null };
}) {
  const session = useSession();
  const qc = useQueryClient();
  const [title, setTitle] = useState(s.contestTitle);
  const [start, setStart] = useState(toLocal(s.contestStart));
  const [end, setEnd] = useState(toLocal(s.contestEnd));
  const [texts, setTexts] = useState<Record<TextKey, string>>(() => ({
    welcomeText: s.welcomeText,
    rulesText: s.rulesText,
    helpText: s.helpText,
    successText: s.successText,
    closedText: s.closedText,
    pausedText: s.pausedText,
    notBarffText: s.notBarffText,
  }));
  const [saving, setSaving] = useState<'main' | 'texts' | null>(null);
  const [askPause, setAskPause] = useState(false);

  const save = async (patch: Partial<KonkursAdminSettings>, which: 'main' | 'texts' | null) => {
    setSaving(which);
    try {
      await session.request('/konkurs/settings', konkursSettingsViewSchema, {
        method: 'PUT',
        body: patch,
      });
      toast.success('Saqlandi');
      await qc.invalidateQueries({ queryKey: ['konkurs'] });
    } catch (e) {
      toast.error(errText(e));
      throw e;
    } finally {
      setSaving(null);
    }
  };
  const startIso = toIso(start);
  const endIso = toIso(end);
  const datesBad = startIso !== null && endIso !== null && startIso >= endIso;
  const textsOk = TEXTS.every((t) => texts[t.key].trim().length >= 2);

  return (
    <div className="flex flex-col gap-4">
      <Card padding="lg" className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span
            className={`grid size-11 shrink-0 place-items-center rounded-full ${
              s.paused ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'
            }`}
          >
            {s.paused ? <PauseCircle aria-hidden /> : <PlayCircle aria-hidden />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              {s.paused ? 'Konkurs to‘xtatilgan' : 'Konkurs ishlayapti'}
            </p>
            <p className="text-sm text-2">
              {s.paused ? 'Yangi rasmlar qabul qilinmaydi.' : 'Mijozlar rasm yuborib qatnashmoqda.'}
            </p>
          </div>
        </div>
        <Button
          size="lg"
          variant={s.paused ? 'success' : 'danger'}
          onClick={() => {
            setAskPause(true);
          }}
        >
          {s.paused ? <PlayCircle aria-hidden size={18} /> : <PauseCircle aria-hidden size={18} />}
          {s.paused ? 'Davom ettirish' : 'To‘xtatish'}
        </Button>
        <p className="flex items-center gap-2 text-sm text-2">
          <Bot aria-hidden size={16} />
          {bot.connected
            ? `Bot: @${bot.username ?? ''} ulangan`
            : 'Bot ulanmagan — SMY Control’da ulang'}
        </p>
      </Card>
      <ConfirmDialog
        open={askPause}
        onOpenChange={setAskPause}
        tone={s.paused ? 'primary' : 'danger'}
        title={s.paused ? 'Konkurs davom ettirilsinmi?' : 'Konkurs to‘xtatilsinmi?'}
        description={
          s.paused
            ? 'Mijozlar yana rasm yubora oladi.'
            : 'Mijozlar rasm yubora olmaydi, botda "to‘xtatilgan" matni chiqadi.'
        }
        confirmLabel={s.paused ? 'Davom ettirish' : 'To‘xtatish'}
        onConfirm={async () => {
          await save({ paused: !s.paused }, null);
          setAskPause(false);
        }}
      />

      <Card padding="lg" className="flex flex-col gap-3">
        <h2 className="font-heading text-lg">Konkurs nomi va muddati</h2>
        <Input
          label="Nomi"
          value={title}
          maxLength={80}
          onChange={(e) => {
            setTitle(e.target.value);
          }}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            type="datetime-local"
            label="Boshlanishi (Toshkent vaqti)"
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
            }}
          />
          <Input
            type="datetime-local"
            label="Tugashi (Toshkent vaqti)"
            value={end}
            error={datesBad ? 'Tugash boshlanishdan keyin bo‘lsin' : undefined}
            onChange={(e) => {
              setEnd(e.target.value);
            }}
          />
        </div>
        <p className="text-xs text-2">Bo‘sh qoldirilsa — cheklov yo‘q.</p>
        <Button
          disabled={title.trim().length < 2 || datesBad}
          loading={saving === 'main'}
          onClick={() => {
            save(
              { contestTitle: title.trim(), contestStart: startIso, contestEnd: endIso },
              'main',
            ).catch(() => undefined);
          }}
        >
          <Save aria-hidden size={18} /> Saqlash
        </Button>
      </Card>

      <Card padding="lg" className="flex flex-col gap-3">
        <h2 className="font-heading text-lg">Bot matnlari</h2>
        {TEXTS.map((t) => (
          <Textarea
            key={t.key}
            label={t.label}
            value={texts[t.key]}
            maxLength={t.max}
            rows={t.key === 'rulesText' ? 6 : 3}
            onChange={(e) => {
              const v = e.target.value;
              setTexts((x) => ({ ...x, [t.key]: v }));
            }}
          />
        ))}
        <p className="text-xs text-2">Qalin yozish: &lt;b&gt;matn&lt;/b&gt;</p>
        <Button
          disabled={!textsOk}
          loading={saving === 'texts'}
          onClick={() => {
            const patch = Object.fromEntries(TEXTS.map((t) => [t.key, texts[t.key].trim()]));
            save(patch, 'texts').catch(() => undefined);
          }}
        >
          <Save aria-hidden size={18} /> Matnlarni saqlash
        </Button>
      </Card>
    </div>
  );
}
