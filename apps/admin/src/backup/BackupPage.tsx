import { errorMessage, useSession } from '@barff/core';
import { shareOrDownload } from '@barff/core/receipt';
import {
  BACKUP_RESTORE_CONFIRM,
  backupCreateResultSchema,
  backupListSchema,
  backupRestoreResultSchema,
  backupUploadResultSchema,
  type BackupItem,
} from '@barff/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  PageBody,
  PageHeader,
  Skeleton,
  toast,
} from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  ArchiveRestore,
  DatabaseBackup,
  Download,
  FileUp,
  FolderCheck,
  FolderOpen,
  HardDriveDownload,
  ShieldCheck,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  backupFolderInfo,
  backupFolderState,
  forgetBackupFolder,
  grantBackupFolder,
  pickBackupFolder,
  syncBackupFolder,
  type BackupFolderState,
  type BackupFolderStatus,
} from './folder';

const LIST_KEY = ['admin', 'backups'];
const when = new Intl.DateTimeFormat('uz-UZ', {
  timeZone: 'Asia/Tashkent',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const fmtWhen = (iso: string | number) => when.format(new Date(iso));
function fmtSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
}

/**
 * B94: Tizim sozlamalari → Zaxira nusxalar. Server har kuni o'zi zaxira oladi (baza + rasmlar);
 * admin yuklab oladi, kompyuter papkasiga avtomatik saqlaydi, kerak bo'lsa tiklaydi.
 */
export function BackupPage() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader
        title={t('backup.title')}
        subtitle={t('backup.subtitle')}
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
        <ListCard />
        <FolderCard />
        <UploadCard />
      </PageBody>
    </>
  );
}

function ListCard() {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [restore, setRestore] = useState<BackupItem | null>(null);
  const list = useQuery({
    queryKey: LIST_KEY,
    queryFn: ({ signal }) => session.request('/admin/backups', backupListSchema, { signal }),
  });

  const create = async () => {
    setCreating(true);
    try {
      const r = await session.request('/admin/backups', backupCreateResultSchema, {
        method: 'POST',
      });
      toast.success(t('backup.created', { size: fmtSize(r.bytes), files: r.files }));
      await qc.invalidateQueries({ queryKey: LIST_KEY });
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setCreating(false);
    }
  };

  const download = async (b: BackupItem) => {
    try {
      const blob = await session.download(`/admin/backups/${b.name}`);
      await shareOrDownload(blob, b.name, t('backup.title'));
    } catch (e) {
      toast.error(errorMessage(t, e));
    }
  };

  if (list.isPending) return <Skeleton className="h-72" />;
  if (list.isError) {
    return (
      <ErrorState
        title={t('backup.loadError')}
        description={errorMessage(t, list.error)}
        retryLabel={t('common.retry')}
        retrying={list.isFetching}
        onRetry={() => void list.refetch()}
      />
    );
  }
  const data = list.data;
  return (
    <Card className="flex flex-col gap-3" data-testid="backup-list">
      <div className="flex items-start gap-3 rounded-lg bg-success-soft p-3 text-sm text-success">
        <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0" />
        <p>
          {t('backup.auto', { keep: data.keep })}
          {data.nextAutoAt ? ` ${t('backup.next', { at: fmtWhen(data.nextAutoAt) })}` : ''}
        </p>
      </div>
      <Button
        className="self-start"
        loading={creating || data.busy === 'backup'}
        disabled={data.busy !== null}
        iconLeft={<DatabaseBackup aria-hidden className="size-4.5" />}
        onClick={() => void create()}
      >
        {t('backup.createNow')}
      </Button>
      {data.items.length === 0 ? (
        <EmptyState
          icon={<DatabaseBackup aria-hidden />}
          title={t('backup.empty')}
          description={t('backup.emptyHint')}
        />
      ) : (
        <ul className="flex flex-col divide-y divide-border/70">
          {data.items.map((b, i) => (
            <li key={b.name} className="flex flex-wrap items-center gap-2 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold tabular-nums">
                  {fmtWhen(b.createdAt)}
                  {i === 0 ? (
                    <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">
                      {t('backup.newest')}
                    </span>
                  ) : null}
                </span>
                <span className="block text-sm text-2">
                  {fmtSize(b.bytes)} · {b.name}
                </span>
              </span>
              <Button
                variant="secondary"
                size="sm"
                aria-label={t('backup.downloadOne', { at: fmtWhen(b.createdAt) })}
                iconLeft={<Download aria-hidden className="size-4" />}
                onClick={() => void download(b)}
              >
                {t('backup.download')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={data.busy !== null}
                aria-label={t('backup.restoreOne', { at: fmtWhen(b.createdAt) })}
                iconLeft={<ArchiveRestore aria-hidden className="size-4" />}
                onClick={() => {
                  setRestore(b);
                }}
              >
                {t('backup.restore')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <RestoreDialog
        item={restore}
        onClose={() => {
          setRestore(null);
        }}
      />
    </Card>
  );
}

/** Tiklash: TIKLASH so'zi + admin paroli. Server avval joriy holatni saqlaydi. */
function RestoreDialog({ item, onClose }: { item: BackupItem | null; onClose: () => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [word, setWord] = useState('');
  const [password, setPassword] = useState('');

  const close = () => {
    setWord('');
    setPassword('');
    onClose();
  };

  const run = async () => {
    if (!item) return;
    if (word.trim().toUpperCase() !== BACKUP_RESTORE_CONFIRM) {
      toast.error(t('backup.typeWord', { word: BACKUP_RESTORE_CONFIRM }));
      throw new Error('confirm');
    }
    if (!password) {
      toast.error(t('backup.passwordNeeded'));
      throw new Error('password');
    }
    try {
      const r = await session.request(
        `/admin/backups/${item.name}/restore`,
        backupRestoreResultSchema,
        { method: 'POST', body: { confirm: BACKUP_RESTORE_CONFIRM, password } },
      );
      toast.success(t('backup.restored', { safety: r.safetyBackup }));
      close();
      await qc.invalidateQueries();
    } catch (e) {
      toast.error(errorMessage(t, e));
      throw e;
    }
  };

  return (
    <ConfirmDialog
      open={item !== null}
      onOpenChange={(o) => {
        if (!o) close();
      }}
      tone="danger"
      title={t('backup.confirmTitle')}
      description={t('backup.confirmText', {
        at: item ? fmtWhen(item.createdAt) : '',
        word: BACKUP_RESTORE_CONFIRM,
      })}
      confirmLabel={t('backup.restore')}
      cancelLabel={t('common.cancel')}
      onConfirm={run}
    >
      <div className="flex flex-col gap-3">
        <Input
          label={t('backup.typeWord', { word: BACKUP_RESTORE_CONFIRM })}
          value={word}
          autoComplete="off"
          autoCapitalize="characters"
          onChange={(e) => {
            setWord(e.target.value);
          }}
        />
        <Input
          label={t('backup.password')}
          type="password"
          value={password}
          autoComplete="current-password"
          onChange={(e) => {
            setPassword(e.target.value);
          }}
        />
      </div>
    </ConfirmDialog>
  );
}

function FolderCard() {
  const { t } = useTranslation();
  const session = useSession();
  const [info, setInfo] = useState<{ status: BackupFolderStatus; name: string | null } | null>(
    null,
  );
  const [state, setState] = useState<BackupFolderState | null>(null);
  const [busy, setBusy] = useState(false);

  const [gen, setGen] = useState(0);
  const refresh = useCallback(() => {
    setGen((g) => g + 1);
  }, []);
  useEffect(() => {
    let alive = true;
    void Promise.all([backupFolderInfo(), backupFolderState()]).then(([i, s]) => {
      if (!alive) return;
      setInfo(i);
      setState(s);
    });
    return () => {
      alive = false;
    };
  }, [gen]);

  const saveNow = async () => {
    setBusy(true);
    try {
      const name = await syncBackupFolder(session);
      toast.success(name ? t('backup.folder.saved', { name }) : t('backup.folder.upToDate'));
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setBusy(false);
      refresh();
    }
  };

  if (!info || !state) return <Skeleton className="h-40" />;
  return (
    <Card className="flex flex-col gap-3" data-testid="backup-folder">
      <div>
        <h2 className="font-heading text-md font-bold">{t('backup.folder.title')}</h2>
        <p className="text-sm text-2">{t('backup.folder.hint')}</p>
      </div>
      {info.status === 'unsupported' ? (
        <p className="rounded-lg bg-warning-soft p-3 text-sm text-warning">
          {t('backup.folder.unsupported')}
        </p>
      ) : info.status === 'none' ? (
        <Button
          className="self-start"
          iconLeft={<FolderOpen aria-hidden className="size-4.5" />}
          onClick={() => {
            void pickBackupFolder().then(async (ok) => {
              refresh();
              if (ok) await saveNow();
            });
          }}
        >
          {t('backup.folder.pick')}
        </Button>
      ) : (
        <>
          <div className="flex items-start gap-3 rounded-lg border border-border p-3">
            <FolderCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold">{info.name}</p>
              <p className="text-2">
                {state.lastName && state.lastAt
                  ? t('backup.folder.last', { name: state.lastName, at: fmtWhen(state.lastAt) })
                  : t('backup.folder.never')}
              </p>
              {state.error ? <p className="text-danger">{t('backup.folder.error')}</p> : null}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {info.status === 'prompt' ? (
              <Button
                onClick={() => {
                  void grantBackupFolder().then(async (ok) => {
                    refresh();
                    if (ok) await saveNow();
                  });
                }}
              >
                {t('backup.folder.grant')}
              </Button>
            ) : (
              <Button
                loading={busy}
                iconLeft={<HardDriveDownload aria-hidden className="size-4.5" />}
                onClick={() => void saveNow()}
              >
                {t('backup.folder.saveNow')}
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => {
                void forgetBackupFolder().then(refresh);
              }}
            >
              {t('backup.folder.forget')}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}

/** Kompyuterdagi zaxira faylini serverga qaytarish (keyin ro'yxatdan tiklanadi). */
function UploadCard() {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const send = async (file: File) => {
    setBusy(true);
    try {
      const r = await session.request('/admin/backups/upload', backupUploadResultSchema, {
        method: 'POST',
        rawBody: new Blob([file], { type: 'application/gzip' }),
      });
      toast.success(t('backup.uploaded', { at: r.takenAt ? fmtWhen(r.takenAt) : r.name }));
      await qc.invalidateQueries({ queryKey: LIST_KEY });
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="font-heading text-md font-bold">{t('backup.upload.title')}</h2>
        <p className="text-sm text-2">{t('backup.upload.hint')}</p>
      </div>
      <label className="flex min-h-13 cursor-pointer items-center gap-3 rounded-md border border-dashed border-border px-4 py-3 hover:bg-surface-2 focus-within:shadow-ring aria-busy:opacity-60">
        <FileUp aria-hidden className="size-5 shrink-0 text-2" />
        <span className="min-w-0 flex-1 truncate text-[15px]" aria-busy={busy || undefined}>
          {busy ? t('backup.upload.sending') : t('backup.upload.choose')}
        </span>
        <input
          ref={input}
          type="file"
          accept=".gz,application/gzip"
          className="sr-only"
          disabled={busy}
          aria-label={t('backup.upload.choose')}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void send(f);
          }}
        />
      </label>
    </Card>
  );
}
