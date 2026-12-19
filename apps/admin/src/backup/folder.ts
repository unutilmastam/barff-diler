import { cacheGet, cacheSet, type AuthSession } from '@barff/core';
import { backupListSchema } from '@barff/shared';

/**
 * B94: zaxirani kompyuter papkasiga har kuni avtomatik saqlash (File System Access API —
 * kompyuterdagi Chrome/Edge). Admin bir marta papka tanlaydi; admin ilovasi ochiq bo'lgan har
 * kuni serverdagi eng yangi zaxira `BARFF zaxira/` ichiga yoziladi. Papkadan hech narsa
 * o'chirilmaydi — eski nusxalar kompyuterda qoladi.
 */
const HANDLE_KEY = 'backup:folder';
const STATE_KEY = 'backup:folderState';
const SUB_DIR = 'BARFF zaxira';
const HOUR = 3_600_000;

type Perm = 'granted' | 'denied' | 'prompt';
interface PermHandle {
  queryPermission(d: { mode: 'readwrite' }): Promise<Perm>;
  requestPermission(d: { mode: 'readwrite' }): Promise<Perm>;
}
type DirHandle = FileSystemDirectoryHandle & PermHandle;
interface PickerWindow {
  showDirectoryPicker(o: { id: string; mode: 'readwrite'; startIn: string }): Promise<DirHandle>;
}

export type BackupFolderStatus = 'unsupported' | 'none' | 'granted' | 'prompt';

export interface BackupFolderState {
  /** Papkaga oxirgi yozilgan zaxira nomi. */
  lastName: string | null;
  /** Oxirgi muvaffaqiyatli tekshiruv/yozish vaqti (ms). */
  lastAt: number | null;
  error: string | null;
}

const EMPTY: BackupFolderState = { lastName: null, lastAt: null, error: null };

export function backupFolderSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

async function handle(): Promise<DirHandle | null> {
  return (await cacheGet<DirHandle>(HANDLE_KEY))?.value ?? null;
}

export async function backupFolderState(): Promise<BackupFolderState> {
  return (await cacheGet<BackupFolderState>(STATE_KEY))?.value ?? EMPTY;
}

async function setState(patch: Partial<BackupFolderState>): Promise<BackupFolderState> {
  const next = { ...(await backupFolderState()), ...patch };
  await cacheSet(STATE_KEY, next);
  return next;
}

export async function backupFolderInfo(): Promise<{
  status: BackupFolderStatus;
  name: string | null;
}> {
  if (!backupFolderSupported()) return { status: 'unsupported', name: null };
  const h = await handle();
  if (!h) return { status: 'none', name: null };
  try {
    const p = await h.queryPermission({ mode: 'readwrite' });
    return { status: p === 'granted' ? 'granted' : 'prompt', name: h.name };
  } catch {
    return { status: 'prompt', name: h.name };
  }
}

/** Papka tanlash (tugma bosilganda). */
export async function pickBackupFolder(): Promise<boolean> {
  if (!backupFolderSupported()) return false;
  try {
    const h = await (window as unknown as PickerWindow).showDirectoryPicker({
      id: 'barff-backup',
      mode: 'readwrite',
      startIn: 'documents',
    });
    await cacheSet(HANDLE_KEY, h);
    await setState(EMPTY);
    return true;
  } catch {
    return false;
  }
}

/** Brauzer qayta ochilganda ruxsat so'raladi (tugma bosilganda). */
export async function grantBackupFolder(): Promise<boolean> {
  const h = await handle();
  if (!h) return false;
  try {
    return (await h.requestPermission({ mode: 'readwrite' })) === 'granted';
  } catch {
    return false;
  }
}

export async function forgetBackupFolder(): Promise<void> {
  await cacheSet(HANDLE_KEY, null);
  await setState(EMPTY);
}

async function exists(dir: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try {
    const f = await (await dir.getFileHandle(name)).getFile();
    return f.size > 0;
  } catch {
    return false;
  }
}

/**
 * Serverdagi eng yangi zaxira papkada bo'lmasa — yuklab yoziladi. Hajmi tekshiriladi;
 * `createWritable` faylni faqat `close()` da almashtiradi — yarim yozilgan fayl qolmaydi.
 * Qaytaradi: yozilgan fayl nomi yoki `null` (allaqachon bor / papka yo'q).
 */
export async function syncBackupFolder(session: AuthSession): Promise<string | null> {
  const h = await handle();
  if (!h) return null;
  if ((await h.queryPermission({ mode: 'readwrite' })) !== 'granted') return null;
  try {
    const list = await session.request('/admin/backups', backupListSchema);
    const newest = list.items[0];
    if (!newest) {
      await setState({ lastAt: Date.now(), error: null });
      return null;
    }
    const dir = await h.getDirectoryHandle(SUB_DIR, { create: true });
    if (await exists(dir, newest.name)) {
      await setState({ lastName: newest.name, lastAt: Date.now(), error: null });
      return null;
    }
    const blob = await session.download(`/admin/backups/${newest.name}`);
    if (blob.size !== newest.bytes) throw new Error('size');
    const file = await dir.getFileHandle(newest.name, { create: true });
    const w = await file.createWritable();
    await w.write(blob);
    await w.close();
    await setState({ lastName: newest.name, lastAt: Date.now(), error: null });
    return newest.name;
  } catch (e) {
    await setState({ error: e instanceof Error ? e.message : 'failed' });
    throw e;
  }
}

let started = false;

/** Admin ilovasi ochilganda: hozir va har soatda tekshiradi (faqat ADMIN, papka tanlangan bo'lsa). */
export function startBackupFolder(session: AuthSession): void {
  if (started || !backupFolderSupported()) return;
  started = true;
  const tick = () => {
    if (session.user?.role !== 'ADMIN' || document.visibilityState === 'hidden') return;
    void syncBackupFolder(session).catch(() => undefined);
  };
  tick();
  setInterval(tick, HOUR);
  document.addEventListener('visibilitychange', tick);
}
