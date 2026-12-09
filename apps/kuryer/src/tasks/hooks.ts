import { errorMessage, isApiError, useSession } from '@barff/core';
import { toast } from '@barff/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { KURYER_KEY, currentGeo, transition, type CourierTransitionBody } from './api';

export interface TransitionVars {
  order: { id: string; version: number };
  body: CourierTransitionBody;
  /** true — joylashuv qo'shilmaydi (masalan, allaqachon olingan). */
  skipGeo?: boolean;
}

/**
 * Kuryer o'tishi (If-Match). Joylashuv ruxsat bo'lsa qo'shiladi (ixtiyoriy, ≤ 4 s kutadi).
 * Boshqa xodim o'zgartirgan bo'lsa — xabar va yangilash.
 */
export function useCourierTransition(opts: { onSuccess?: (vars: TransitionVars) => void } = {}) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars: TransitionVars) => {
      const geo = vars.skipGeo || vars.body.geo ? undefined : await currentGeo();
      return transition(
        session,
        vars.order.id,
        geo ? { ...vars.body, geo } : vars.body,
        vars.order.version,
      );
    },
    onSuccess: (_res, vars) => {
      void qc.invalidateQueries({ queryKey: KURYER_KEY });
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
