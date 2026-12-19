import { errorMessage, useSession, type AuthSession } from '@barff/core';
import {
  FULL_RESET_CONFIRM,
  MOCK_PURGE_CONFIRM,
  RESET_KEEP_DEFAULT,
  RESET_KEEP_KEYS,
  VENDOR_CONTACT,
  adminSetupControlsSchema,
  importReportSchema,
  parseResetKeyFile,
  mockPurgeResultSchema,
  mockSummarySchema,
  resetResultSchema,
  resetSummarySchema,
  type ImportKind,
  type ImportReport,
  type ResetKeepKey,
} from '@barff/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  Input,
  PageBody,
  PageHeader,
  Skeleton,
  Switch,
  toast,
} from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  Download,
  KeyRound,
  Phone,
  Send,
  FileUp,
  MessagesSquare,
  Package,
  Store,
  Trash2,
  UsersRound,
  Warehouse,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const SUMMARY_KEY = ['admin', 'mock-data'];

async function download(session: AuthSession, kind: ImportKind) {
  const blob = await session.download(`/admin/import/${kind}/template.xlsx`);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `barff-${kind}-namuna.xlsx`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 30_000);
}

/**
 * Tizim sozlamalari → Ma'lumotlarni yuklash (B20): Excel'dan mahsulot/magazin va sinov
 * ma'lumotlarini tozalash. Faqat ADMIN (server tekshiradi).
 */
export function DataSetupPage() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader
        title={t('setup.title')}
        subtitle={t('setup.subtitle')}
        leading={
          <Link
            to="/system-settings"
            aria-label={t('common.back')}
            className="grid size-11 place-items-center rounded-full text-2 hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
          >
            <ArrowLeft aria-hidden className="size-5.5" />
          </Link>
        }
      />
      <PageBody className="flex max-w-2xl flex-col gap-4 pb-6">
        <ImportCard kind="shops" />
        <CleanupCards />
      </PageBody>
    </>
  );
}

function ImportCard({ kind }: { kind: ImportKind }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState<'template' | 'check' | 'save' | null>(null);

  const send = async (dryRun: boolean) => {
    if (!file) return;
    setBusy(dryRun ? 'check' : 'save');
    try {
      const r = await session.request(
        `/admin/import/${kind}?dryRun=${dryRun ? '1' : '0'}`,
        importReportSchema,
        // iOS fayl turini bermasligi mumkin — aniq ko'rsatamiz.
        { method: 'POST', rawBody: new Blob([file], { type: XLSX }) },
      );
      setReport(r);
      if (!r.dryRun) {
        toast.success(t('setup.saved', { created: r.created, updated: r.updated }));
        setFile(null);
        if (input.current) input.current.value = '';
        await qc.invalidateQueries();
      }
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setBusy(null);
    }
  };

  const ok = report !== null && report.errors.length === 0;
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="font-heading text-md font-bold">{t(`setup.${kind}.title`)}</h2>
        <p className="text-sm text-2">{t(`setup.${kind}.hint`)}</p>
      </div>
      <Button
        variant="secondary"
        className="self-start"
        loading={busy === 'template'}
        iconLeft={<Download aria-hidden className="size-4.5" />}
        onClick={() => {
          setBusy('template');
          download(session, kind)
            .catch((e: unknown) => {
              toast.error(errorMessage(t, e));
            })
            .finally(() => {
              setBusy(null);
            });
        }}
      >
        {t('setup.template')}
      </Button>
      <label className="flex min-h-13 cursor-pointer items-center gap-3 rounded-md border border-dashed border-border px-4 py-3 hover:bg-surface-2 focus-within:shadow-ring">
        <FileUp aria-hidden className="size-5 shrink-0 text-2" />
        <span className="min-w-0 flex-1 truncate text-[15px]">
          {file ? file.name : t('setup.choose')}
        </span>
        <input
          ref={input}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          aria-label={t(`setup.${kind}.file`)}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setReport(null);
          }}
        />
      </label>
      {report ? <ReportView report={report} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={!file || busy !== null}
          loading={busy === 'check'}
          onClick={() => void send(true)}
        >
          {t('setup.check')}
        </Button>
        <Button
          disabled={!file || !ok || !report.dryRun || busy !== null}
          loading={busy === 'save'}
          onClick={() => void send(false)}
        >
          {t('setup.save')}
        </Button>
      </div>
    </Card>
  );
}

function ReportView({ report }: { report: ImportReport }) {
  const { t } = useTranslation();
  if (report.errors.length === 0) {
    return (
      <p
        role="status"
        className="flex items-start gap-2 rounded-lg bg-success-soft p-3 text-sm text-success"
      >
        <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
        {report.dryRun
          ? t('setup.ready', { created: report.created, updated: report.updated })
          : t('setup.saved', { created: report.created, updated: report.updated })}
      </p>
    );
  }
  return (
    <div
      role="alert"
      className="flex flex-col gap-2 rounded-lg bg-danger-soft p-3 text-sm text-danger"
    >
      <p className="flex items-start gap-2 font-semibold">
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        {t('setup.errors', { count: report.errors.length })}
      </p>
      <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto pl-6">
        {report.errors.map((e, i) => (
          <li key={`${String(e.row)}-${String(i)}`}>
            {t('setup.row', { row: e.row })}
            {e.column ? ` · ${e.column}` : ''}: {e.message}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PurgeCard() {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const summary = useQuery({
    queryKey: SUMMARY_KEY,
    queryFn: ({ signal }) => session.request('/admin/mock-data', mockSummarySchema, { signal }),
  });

  if (summary.isPending) return <Skeleton className="h-40" />;
  if (summary.isError) {
    return (
      <ErrorState
        title={t('setup.purge.loadError')}
        description={errorMessage(t, summary.error)}
        retryLabel={t('common.retry')}
        retrying={summary.isFetching}
        onRetry={() => void summary.refetch()}
      />
    );
  }
  const s = summary.data;
  const nothing = s.orders + s.payments + s.mockShops + s.mockProducts + s.mockUsers === 0;

  const purge = async () => {
    try {
      const r = await session.request('/admin/mock-data/purge', mockPurgeResultSchema, {
        method: 'POST',
        body: { confirm },
      });
      toast.success(t('setup.purge.done', { file: r.backupFile.split('/').pop() ?? '' }));
      setOpen(false);
      setConfirm('');
      await qc.invalidateQueries();
    } catch (e) {
      toast.error(errorMessage(t, e));
      throw e;
    }
  };

  const rows: [string, number][] = [
    [t('setup.purge.orders'), s.orders],
    [t('setup.purge.payments'), s.payments],
    [t('setup.purge.shops'), s.mockShops],
    [t('setup.purge.products'), s.mockProducts],
    [t('setup.purge.users'), s.mockUsers],
  ];
  return (
    <Card className="flex flex-col gap-3 border-danger/40">
      <div>
        <h2 className="font-heading text-md font-bold">{t('setup.purge.title')}</h2>
        <p className="text-sm text-2">{t('setup.purge.hint')}</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
        {rows.map(([label, n]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-2">{label}</dt>
            <dd className="font-semibold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-2">
        {t('setup.purge.keeps', { shops: s.realShops, products: s.realProducts })}
      </p>
      <Button
        variant="danger"
        className="self-start"
        disabled={nothing}
        iconLeft={<Trash2 aria-hidden className="size-4.5" />}
        onClick={() => {
          setOpen(true);
        }}
      >
        {nothing ? t('setup.purge.nothing') : t('setup.purge.button')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setConfirm('');
        }}
        tone="danger"
        title={t('setup.purge.confirmTitle')}
        description={t('setup.purge.confirmText', { word: MOCK_PURGE_CONFIRM })}
        confirmLabel={t('setup.purge.button')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          if (confirm.trim() !== MOCK_PURGE_CONFIRM) {
            toast.error(t('setup.purge.typeWord', { word: MOCK_PURGE_CONFIRM }));
            return Promise.reject(new Error('confirm'));
          }
          return purge();
        }}
      >
        <Input
          label={t('setup.purge.typeWord', { word: MOCK_PURGE_CONFIRM })}
          value={confirm}
          autoComplete="off"
          autoCapitalize="characters"
          onChange={(e) => {
            setConfirm(e.target.value);
          }}
        />
      </ConfirmDialog>
    </Card>
  );
}

const KEEP_ICON: Record<ResetKeepKey, ReactNode> = {
  staff: <UsersRound aria-hidden />,
  products: <Package aria-hidden />,
  shops: <Store aria-hidden />,
  stock: <Warehouse aria-hidden />,
  chat: <MessagesSquare aria-hidden />,
};

/**
 * B65/B92: to'liq tozalash — admin nimani qoldirishni belgilaydi (standart: xodimlar va
 * mahsulotlar), qolgan hammasi o'chadi. Buyurtma/to'lov/kassa/qarz tarixi har doim o'chadi.
 */
/** B97: qaysi tozalash bo'limi ko'rinadi — SMY Control hal qiladi (server ham tekshiradi). */
function CleanupCards() {
  const { t } = useTranslation();
  const session = useSession();
  const controls = useQuery({
    queryKey: ['admin', 'setup-controls'],
    queryFn: ({ signal }) =>
      session.request('/admin/setup-controls', adminSetupControlsSchema, { signal }),
  });
  if (controls.isPending) return <Skeleton className="h-40" />;
  if (controls.isError) {
    return (
      <ErrorState
        title={t('setup.purge.loadError')}
        description={errorMessage(t, controls.error)}
        retryLabel={t('common.retry')}
        retrying={controls.isFetching}
        onRetry={() => void controls.refetch()}
      />
    );
  }
  const c = controls.data;
  if (!c.mockPurge && !c.fullReset) {
    return <p className="text-sm text-2">{t('setup.disabled')}</p>;
  }
  return (
    <>
      {c.mockPurge ? <PurgeCard /> : null}
      {c.fullReset ? <ResetCard usbReady={c.usbKey} /> : null}
    </>
  );
}

function usbKeyError(e: unknown): boolean {
  if (typeof e !== 'object' || e === null || !('details' in e)) return false;
  const d = e.details;
  return typeof d === 'object' && d !== null && 'usbKey' in d;
}

/** B97: USB fleshkadagi kalit fayli — tanlanmasa yoki noto'g'ri bo'lsa murojaat oynasi. */
function UsbKeyStep({
  usbReady,
  keyText,
  failed,
  onKey,
  onFail,
}: {
  usbReady: boolean;
  keyText: string | null;
  failed: boolean;
  onKey: (text: string) => void;
  onFail: () => void;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  // Fayl tanlash oynasi yopilsa (fleshka ko'rinmadi) — murojaat oynasi.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.addEventListener('cancel', onFail);
    return () => {
      el.removeEventListener('cancel', onFail);
    };
  }, [onFail]);
  const showError = failed || !usbReady;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <div className="flex items-center gap-2">
        <KeyRound aria-hidden className="size-5 text-primary" />
        <h3 className="text-[15px] font-semibold">{t('setup.usb.title')}</h3>
      </div>
      <p className="text-sm text-2">{t('setup.usb.hint')}</p>
      <input
        ref={input}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="usb-key-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file || file.size > 4096) {
            onFail();
            return;
          }
          void file.text().then(
            (text) => {
              if (parseResetKeyFile(text)) onKey(text);
              else onFail();
            },
            () => {
              onFail();
            },
          );
        }}
      />
      {keyText && !failed ? (
        <p className="flex items-center gap-2 text-sm font-semibold text-success" role="status">
          <CircleCheck aria-hidden className="size-5" />
          {t('setup.usb.ok')}
        </p>
      ) : null}
      {showError ? (
        <div role="alert" className="flex flex-col gap-2 rounded-md bg-danger-soft p-3 text-danger">
          <p className="flex items-center gap-2 font-semibold">
            <CircleAlert aria-hidden className="size-5 shrink-0" />
            {t('setup.usb.errorTitle')}
          </p>
          <p className="text-sm">{t('setup.usb.errorText')}</p>
          <div className="flex flex-wrap gap-2">
            <a
              href={`tel:${VENDOR_CONTACT.phone}`}
              className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 font-semibold underline underline-offset-4 focus-visible:shadow-ring focus-visible:outline-none"
            >
              <Phone aria-hidden className="size-4.5" />
              {t('setup.usb.call')}
            </a>
            <a
              href={`https://t.me/${VENDOR_CONTACT.telegram}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 font-semibold underline underline-offset-4 focus-visible:shadow-ring focus-visible:outline-none"
            >
              <Send aria-hidden className="size-4.5" />
              {t('setup.usb.telegram')}
            </a>
          </div>
        </div>
      ) : null}
      <Button
        variant="secondary"
        className="self-start"
        iconLeft={<KeyRound aria-hidden className="size-4.5" />}
        onClick={() => {
          input.current?.click();
        }}
      >
        {keyText && !failed ? t('setup.usb.change') : t('setup.usb.pick')}
      </Button>
    </div>
  );
}

function ResetCard({ usbReady }: { usbReady: boolean }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [keyText, setKeyText] = useState<string | null>(null);
  const [keyFailed, setKeyFailed] = useState(false);
  const failKey = useCallback(() => {
    setKeyText(null);
    setKeyFailed(true);
  }, []);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [keep, setKeep] = useState<ResetKeepKey[]>([...RESET_KEEP_DEFAULT]);
  const summary = useQuery({
    queryKey: ['admin', 'data-reset'],
    queryFn: ({ signal }) => session.request('/admin/data-reset', resetSummarySchema, { signal }),
  });

  if (summary.isPending) return <Skeleton className="h-72" />;
  if (summary.isError) {
    return (
      <ErrorState
        title={t('setup.purge.loadError')}
        description={errorMessage(t, summary.error)}
        retryLabel={t('common.retry')}
        retrying={summary.isFetching}
        onRetry={() => void summary.refetch()}
      />
    );
  }
  const s = summary.data;
  const counts: Record<ResetKeepKey, number> = {
    staff: s.users,
    products: s.products,
    shops: s.shops,
    stock: s.stock,
    chat: s.chat,
  };
  // Mahsulot o'chsa — qoldiq ham o'chadi.
  const kept = (k: ResetKeepKey) =>
    keep.includes(k) && (k !== 'stock' || keep.includes('products'));
  const removed = RESET_KEEP_KEYS.filter((k) => !kept(k));

  const toggle = (k: ResetKeepKey, on: boolean) => {
    setKeep((all) => (on ? [...all.filter((x) => x !== k), k] : all.filter((x) => x !== k)));
  };

  const reset = async () => {
    try {
      const r = await session.request('/admin/data-reset', resetResultSchema, {
        method: 'POST',
        body: {
          confirm: confirm.trim().toUpperCase(),
          keep: RESET_KEEP_KEYS.filter((k) => kept(k)),
          ...(keyText ? { usbKey: keyText } : {}),
        },
      });
      toast.success(t('setup.reset.done', { file: r.backupFile.split('/').pop() ?? '' }));
      setOpen(false);
      setConfirm('');
      await qc.invalidateQueries();
    } catch (e) {
      if (usbKeyError(e)) {
        setKeyFailed(true);
        setOpen(false);
      }
      toast.error(errorMessage(t, e));
      throw e;
    }
  };
  const keyOk = usbReady && keyText !== null && !keyFailed;

  const rows: [string, number][] = [
    [t('setup.purge.orders'), s.orders],
    [t('setup.purge.payments'), s.payments],
  ];
  return (
    <Card className="flex flex-col gap-3 border-danger/40" data-testid="reset-card">
      <div>
        <h2 className="font-heading text-md font-bold">{t('setup.reset.title')}</h2>
        <p className="text-sm text-2">{t('setup.reset.hint')}</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {rows.map(([label, n]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-2">{label}</dt>
            <dd className="font-semibold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>

      <fieldset className="flex flex-col gap-1 rounded-lg border border-border p-3">
        <legend className="px-1 text-[15px] font-semibold">{t('setup.reset.keepTitle')}</legend>
        <p className="mb-1 text-sm text-2">{t('setup.reset.keepHint')}</p>
        {RESET_KEEP_KEYS.map((k) => {
          const disabled = k === 'stock' && !keep.includes('products');
          return (
            <label
              key={k}
              className="flex min-h-13 cursor-pointer items-center gap-3 aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
              aria-disabled={disabled || undefined}
            >
              <span
                className={
                  kept(k)
                    ? 'grid size-9 shrink-0 place-items-center rounded-md bg-success-soft text-success [&_svg]:size-5'
                    : 'grid size-9 shrink-0 place-items-center rounded-md bg-danger-soft text-danger [&_svg]:size-5'
                }
              >
                {KEEP_ICON[k]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium">{t(`setup.reset.keep.${k}`)}</span>
                <span className="block text-sm text-2">
                  {t('setup.reset.count', { count: counts[k] })} ·{' '}
                  {kept(k) ? t('setup.reset.stays') : t('setup.reset.goes')}
                </span>
              </span>
              <Switch
                aria-label={t(`setup.reset.keep.${k}`)}
                checked={kept(k)}
                disabled={disabled}
                onCheckedChange={(on) => {
                  toggle(k, on);
                }}
              />
            </label>
          );
        })}
      </fieldset>
      <p className="text-sm text-2">{t('setup.reset.always')}</p>

      <UsbKeyStep
        usbReady={usbReady}
        keyText={keyText}
        failed={keyFailed}
        onKey={(text) => {
          setKeyText(text);
          setKeyFailed(false);
        }}
        onFail={failKey}
      />

      <Button
        variant="danger"
        className="self-start"
        disabled={!keyOk}
        iconLeft={<Trash2 aria-hidden className="size-4.5" />}
        onClick={() => {
          setOpen(true);
        }}
      >
        {t('setup.reset.button')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setConfirm('');
        }}
        tone="danger"
        title={t('setup.reset.confirmTitle')}
        description={t('setup.reset.confirmText', {
          word: FULL_RESET_CONFIRM,
          list: [
            t('setup.reset.historyShort'),
            ...removed.map((k) => t(`setup.reset.keep.${k}`).toLowerCase()),
          ].join(', '),
        })}
        confirmLabel={t('setup.reset.button')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          if (confirm.trim().toUpperCase() !== FULL_RESET_CONFIRM) {
            toast.error(t('setup.purge.typeWord', { word: FULL_RESET_CONFIRM }));
            return Promise.reject(new Error('confirm'));
          }
          return reset();
        }}
      >
        <Input
          label={t('setup.purge.typeWord', { word: FULL_RESET_CONFIRM })}
          value={confirm}
          autoComplete="off"
          autoCapitalize="characters"
          onChange={(e) => {
            setConfirm(e.target.value);
          }}
        />
      </ConfirmDialog>
    </Card>
  );
}
