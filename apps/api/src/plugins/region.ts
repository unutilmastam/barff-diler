import { API_PREFIX, ErrorCode, isLicenseExemptPath } from '@barff/shared';
import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import { AppError } from '../lib/errors';
import { clientIp } from '../lib/runtime';
import type { RegionService } from '../modules/license/region';

declare module 'fastify' {
  interface FastifyInstance {
    /** B95: davlat/domen cheklovi; baza yo'q bo'lsa — null. */
    region: RegionService | null;
  }
}

function bearer(header: string | undefined): string | null {
  const m = header ? /^Bearer\s+(.+)$/i.exec(header) : null;
  return m?.[1] ?? null;
}

/**
 * B95: SMY Control o'chirgan davlatdan (IP) yoki begona domendan kelgan so'rov —
 * `402 SUBSCRIPTION_EXPIRED` (details.region), ilovalar holatni qayta so'rab "ruxsat yo'q"
 * ekranini ko'rsatadi (`/license/status` → reason REGION).
 * Istisnolar: obuna istisnolari (/health, /auth/*, /license/status, /vendor/*, ...) va
 * VENDOR (SMY Control egasi) — u qayerda bo'lmasin, SMY doim ishlaydi.
 */
export const regionPlugin = fp(
  (app: FastifyInstance, opts: { region: RegionService | null }, done) => {
    app.decorate('region', opts.region);
    app.addHook('onRequest', async (req) => {
      const region = app.region;
      if (!region) return;
      const url = req.url;
      if (!url.startsWith(`${API_PREFIX}/`)) return;
      const path = url.slice(API_PREFIX.length);
      if (isLicenseExemptPath(path)) return;
      const token = bearer(req.headers.authorization);
      if (token) {
        const claims = await app.tokens.verifyAccess(token);
        if (claims?.role === 'VENDOR') return;
      }
      const d = await region.check(clientIp(req), req.hostname, path);
      if (d.blocked) {
        throw new AppError(
          402,
          ErrorCode.SUBSCRIPTION_EXPIRED,
          d.blocked === 'DOMAIN'
            ? 'Ilova faqat rasmiy manzilda ishlaydi'
            : 'Ilova bu hududda ishlatilishi mumkin emas',
          { region: d.blocked, country: d.country },
        );
      }
    });
    done();
  },
  { name: 'region', dependencies: ['auth'] },
);
