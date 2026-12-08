import { API_PREFIX, ErrorCode, isLicenseExemptPath } from '@barff/shared';
import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import { AppError } from '../lib/errors';
import type { LicenseService } from '../modules/license/service';

declare module 'fastify' {
  interface FastifyInstance {
    /** Obuna xizmati; baza yo'q bo'lsa (ba'zi testlar) — null, tekshiruv o'tkazib yuboriladi. */
    license: LicenseService | null;
  }
}

/**
 * Global obuna himoyasi (docs/09 §3, CLAUDE.md §16): SUSPENDED holatda har qanday API so'rov
 * `402 SUBSCRIPTION_EXPIRED`. Istisnolar: /health, /auth/*, /license/status, /vendor/*.
 * Yangi endpointlar avtomatik shu himoya ortida bo'ladi.
 */
export const subscriptionPlugin = fp(
  (app: FastifyInstance, opts: { license: LicenseService | null }, done) => {
    app.decorate('license', opts.license);
    app.addHook('onRequest', async (req) => {
      const license = app.license;
      if (!license) return;
      const url = req.url;
      if (!url.startsWith(`${API_PREFIX}/`)) return;
      const path = url.slice(API_PREFIX.length);
      if (isLicenseExemptPath(path)) return;
      const { status } = await license.snapshot();
      if (status.state === 'SUSPENDED') {
        throw new AppError(
          402,
          ErrorCode.SUBSCRIPTION_EXPIRED,
          'Obuna muddati tugagan — tizim vaqtincha ishlamayapti',
          { reason: status.reason },
        );
      }
    });
    done();
  },
  { name: 'subscription' },
);
