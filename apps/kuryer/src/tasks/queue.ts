import { cacheGet, cacheSet, isApiError, type AuthSession } from '@barff/core';
import { transition, uploadProofPhoto, uploadSignature, type CourierTransitionBody } from './api';

/**
 * Kuryer harakatlari navbati (docs/08 §5): internet yo'q bo'lsa "Qabul qildim", "Yo'lga chiqdim",
 * "Topshirdim" (rasm va imzo bilan) IndexedDB'ga yoziladi va internet qaytganda TARTIB BILAN
 * yuboriladi. Bir buyurtmaning ketma-ket o'tishlari: har muvaffaqiyatli o'tishdan keyin
 * server versiyasi +1 — keyingi yozuvning If-Match qiymati shunga moslanadi.
 */
export interface QueuedFiles {
  photo?: Blob;
  signature?: Blob;
}

export interface QueuedAction {
  id: string;
  userId: string;
  orderId: string;
  number: string;
  version: number;
  body: CourierTransitionBody;
  files?: QueuedFiles;
  createdAt: number;
}

export interface FlushReport {
  sent: number;
  rejected: { number: string; message: string }[];
  /** Internet yana uzildi — qolganlari navbatda. */
  stopped: boolean;
}

const KEY = 'kuryer-queue';
const listeners = new Set<() => void>();

function notify(): void {
  for (const l of listeners) l();
}

export function subscribeQueue(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

async function readAll(): Promise<QueuedAction[]> {
  const e = await cacheGet<QueuedAction[]>(KEY);
  return e?.value ?? [];
}

async function writeAll(list: QueuedAction[]): Promise<void> {
  await cacheSet(KEY, list);
  notify();
}

export async function queueList(userId: string): Promise<QueuedAction[]> {
  return (await readAll()).filter((a) => a.userId === userId);
}

export async function enqueue(a: Omit<QueuedAction, 'id' | 'createdAt'>): Promise<void> {
  const list = await readAll();
  list.push({
    ...a,
    id: `${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  });
  await writeAll(list);
}

/** Tarmoq xatosimi (navbatga yozish kerak) — server javob bergan xato emas. */
export function isOfflineError(e: unknown): boolean {
  return isApiError(e) ? e.isNetwork : e instanceof TypeError;
}

/** Fayllarni yuklab, o'tish so'rovini yuboradi (onlayn yo'l ham, navbat ham shuni ishlatadi). */
export async function sendTransition(
  session: AuthSession,
  orderId: string,
  version: number,
  body: CourierTransitionBody,
  files?: QueuedFiles,
): Promise<void> {
  let full = body;
  if (files?.photo)
    full = { ...full, proofPhotoKey: (await uploadProofPhoto(session, files.photo)).key };
  if (files?.signature) {
    full = { ...full, signatureKey: (await uploadSignature(session, files.signature)).key };
  }
  await transition(session, orderId, full, version);
}

let flushing: Promise<FlushReport> | null = null;

/** Navbatni yuboradi (bir vaqtda bitta). */
export function flushQueue(session: AuthSession, userId: string): Promise<FlushReport> {
  flushing ??= doFlush(session, userId).finally(() => {
    flushing = null;
  });
  return flushing;
}

async function doFlush(session: AuthSession, userId: string): Promise<FlushReport> {
  const report: FlushReport = { sent: 0, rejected: [], stopped: false };
  for (;;) {
    const all = await readAll();
    const next = all.find((a) => a.userId === userId);
    if (!next) break;
    try {
      await sendTransition(session, next.orderId, next.version, next.body, next.files);
      report.sent += 1;
      // Shu buyurtmaning keyingi yozuvlari — yangi versiya bilan.
      const rest = (await readAll())
        .filter((a) => a.id !== next.id)
        .map((a) =>
          a.orderId === next.orderId && a.version <= next.version
            ? { ...a, version: next.version + 1 }
            : a,
        );
      await writeAll(rest);
    } catch (e) {
      if (isOfflineError(e)) {
        report.stopped = true;
        break;
      }
      // Server rad etdi (boshqa xodim o'zgartirgan va h.k.) — qayta yuborish ma'nosiz.
      report.rejected.push({
        number: next.number,
        message: e instanceof Error ? e.message : String(e),
      });
      await writeAll((await readAll()).filter((a) => a.id !== next.id));
    }
  }
  return report;
}
