import { errorMessage, isApiError, useSession } from '@barff/core';
import type { StockShortage } from '@barff/shared';
import { toast } from '@barff/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { OMBOR_KEY, shortageOf, transition, type TransitionBody } from './api';

export interface TransitionTarget {
  id: string;
  version: number;
}

export interface TransitionVars {
  order: TransitionTarget;
  body: TransitionBody;
}

/**
 * Holat o'tishi (If-Match bilan). Boshqa xodim o'zgartirgan bo'lsa — xabar va yangilash;
 * qoldiq yetmasa — `onShortage` (ombor "baribir boshlash" ni tanlashi mumkin).
 */
export function useOrderTransition(opts: {
  onSuccess?: (vars: TransitionVars) => void;
  onShortage?: (lines: StockShortage[], vars: TransitionVars) => void;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: TransitionVars) =>
      transition(session, vars.order.id, vars.body, vars.order.version),
    onSuccess: (_res, vars) => {
      void qc.invalidateQueries({ queryKey: OMBOR_KEY });
      opts.onSuccess?.(vars);
    },
    onError: (e, vars) => {
      const lines = shortageOf(e);
      if (lines && opts.onShortage) {
        opts.onShortage(lines, vars);
        return;
      }
      if (isApiError(e, 'VERSION_CONFLICT') || isApiError(e, 'INVALID_TRANSITION')) {
        toast.error(t('ombor.conflict'));
        void qc.invalidateQueries({ queryKey: OMBOR_KEY });
        return;
      }
      toast.error(errorMessage(t, e));
    },
  });
}
