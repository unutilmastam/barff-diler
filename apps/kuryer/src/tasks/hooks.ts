import { errorMessage, isApiError, useSession } from '@barff/core';
import { toast } from '@barff/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { KURYER_KEY, currentGeo, type CourierTransitionBody } from './api';
import { enqueue, isOfflineError, sendTransition, type QueuedFiles } from './queue';

export interface TransitionVars {
  order: { id: string; version: number; number: string };
  body: CourierTransitionBody;
  /** Dalil rasmi va imzo — onlayn bo'lsa shu yerda yuklanadi, oflayn bo'lsa navbatga. */
  files?: QueuedFiles;
  /** true — joylashuv qo'shilmaydi (masalan, allaqachon olingan). */
  skipGeo?: boolean;
}

/** `queued` — internet yo'q, harakat navbatga yozildi (internet qaytganda yuboriladi). */
export type TransitionResult = 'sent' | 'queued';

/**
 * Kuryer o'tishi (If-Match). Internet yo'q bo'lsa — navbatga (docs/08 §5, ./queue.ts). Joylashuv ruxsat bo'lsa qo'shiladi (ixtiyoriy, ≤ 4 s kutadi).
 * Boshqa xodim o'zgartirgan bo'lsa — xabar va yangilash.
 */
export function useCourierTransition(opts: { onSuccess?: (vars: TransitionVars) => void } = {}) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars: TransitionVars): Promise<TransitionResult> => {
      const geo = vars.skipGeo || vars.body.geo ? undefined : await currentGeo();
      const body = geo ? { ...vars.body, geo } : vars.body;
      const queue = async (): Promise<TransitionResult> => {
        const userId = session.user?.id;
        if (!userId) throw new Error('no session');
        await enqueue({
          userId,
          orderId: vars.order.id,
          number: vars.order.number,
          version: vars.order.version,
          body,
          ...(vars.files ? { files: vars.files } : {}),
        });
        return 'queued';
      };
      if (typeof navigator !== 'undefined' && !navigator.onLine) return queue();
      try {
        await sendTransition(session, vars.order.id, vars.order.version, body, vars.files);
        return 'sent';
      } catch (e) {
        if (isOfflineError(e)) return queue();
        throw e;
      }
    },
    onSuccess: (res, vars) => {
      if (res === 'queued') toast.info(t('courier.queue.saved'));
      else void qc.invalidateQueries({ queryKey: KURYER_KEY });
      opts.onSuccess?.(vars);
    },
    onError: (e) => {
      if (isApiError(e, 'COURIER_OFF_DUTY')) {
        toast.error(t('courier.status.needOnDuty'));
        void qc.invalidateQueries({ queryKey: KURYER_KEY });
        return;
      }
      if (isApiError(e, 'VERSION_CONFLICT') || isApiError(e, 'INVALID_TRANSITION')) {
        toast.error(t('courier.conflict'));
        void qc.invalidateQueries({ queryKey: KURYER_KEY });
        return;
      }
      toast.error(errorMessage(t, e));
    },
  });
}

/** Marshrutdagi `$id`. */
export function useParamId(): string {
  const params: unknown = useParams({ strict: false });
  if (params && typeof params === 'object' && 'id' in params) {
    const v = params.id;
    if (typeof v === 'string') return v;
  }
  return '';
}
