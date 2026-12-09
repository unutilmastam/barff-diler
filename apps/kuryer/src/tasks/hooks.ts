import { errorMessage, isApiError, useSession } from '@barff/core';
import { toast } from '@barff/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KURYER_KEY,
  currentGeo,
  sendLocation,
  transition,
  type CourierTransitionBody,
} from './api';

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
      if (isApiError(e, 'VERSION_CONFLICT') || isApiError(e, 'INVALID_TRANSITION')) {
        toast.error(t('courier.conflict'));
        void qc.invalidateQueries({ queryKey: KURYER_KEY });
        return;
      }
      toast.error(errorMessage(t, e));
    },
  });
}

/** Telefon joylashuvi (docs/11 §3): faqat yo'lda (`active`), 30 s da bir marta. */
export const LOCATION_EVERY_MS = 30_000;

export function useLocationReporter(active: boolean): void {
  const session = useSession();
  const last = useRef(0);
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('geolocation' in navigator)) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - last.current < LOCATION_EVERY_MS) return;
        last.current = now;
        void sendLocation(session, {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Math.min(pos.coords.accuracy, 100_000),
        }).catch(() => undefined);
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 15_000 },
    );
    return () => {
      navigator.geolocation.clearWatch(id);
    };
  }, [active, session]);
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
