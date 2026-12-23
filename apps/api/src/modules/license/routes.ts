import {
  appAboutSchema,
  licenseStatusRegionSchema,
  subscriptionPaymentListSchema,
} from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { renderReceiptPdf } from '../../lib/receipt-pdf';
import { clientIp } from '../../lib/runtime';
import { requireAuth, requireRole } from '../../plugins/auth';
import { readAbout } from './about';

function license(req: FastifyRequest) {
  const svc = req.server.license;
  if (!svc) throw AppError.serviceUnavailable();
  return svc;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database;
}

const paymentParams = z.object({ id: z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/) });

/**
 * Obuna (docs/09 §6). `/license/status` — obuna middleware istisnosi (to'xtatilganda ham
 * ishlaydi). Obunani boshqarish — B110 dan faqat SMY Control'da (modules/smy/connector.ts).
 */
export const licenseRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.get(
    '/license/status',
    {
      // Parol almashtirilmagan bo'lsa ham — SuspendedScreen/Banner ko'rsatilishi uchun.
      preHandler: requireAuth({ allowPasswordChange: true }),
      schema: {
        tags: ['license'],
        summary: 'Obuna holati (hamma). Summa — faqat ADMIN/OWNER/VENDOR',
        response: { 200: licenseStatusRegionSchema },
      },
    },
    async (req) => {
      const status = await license(req).licenseStatus(authOf(req).role);
      const region = req.server.region;
      // B95: VENDOR (SMY) hech qachon bloklanmaydi.
      if (!region || authOf(req).role === 'VENDOR') return status;
      const info = await region.publicInfo(clientIp(req), req.hostname);
      // Bloklangan — ilovalar to'xtatilgan holat ekranini ko'rsatadi (reason: REGION).
      return info.blocked
        ? { ...status, state: 'SUSPENDED' as const, reason: 'REGION' as const, region: info }
        : { ...status, region: info };
    },
  );

  app.get(
    '/license/payments',
    {
      preHandler: requireRole('ADMIN', 'OWNER'),
      schema: {
        tags: ['license'],
        summary: 'Obuna to‘lovlari tarixi (ko‘rish)',
        response: { 200: subscriptionPaymentListSchema },
      },
    },
    async (req) => ({ items: await license(req).payments() }),
  );

  // B50: "Ilova haqida" — hamma o'qiydi (Sozlamalar), faqat VENDOR yozadi (PUT /vendor/about).
  app.get(
    '/about',
    {
      preHandler: requireAuth({ allowPasswordChange: true }),
      schema: {
        tags: ['license'],
        summary: '"Ilova haqida" matni (hamma)',
        response: { 200: appAboutSchema },
      },
    },
    async (req) => readAbout(db(req).db),
  );

  app.get(
    '/vendor/payments/:id/receipt.pdf',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['vendor'],
        summary: 'To‘lov kvitansiyasi (PDF)',
        params: paymentParams,
      },
    },
    async (req, reply) => {
      const { payment, clientName, plan } = await license(req).payment(req.params.id);
      const pdf = await renderReceiptPdf({
        number: payment.publicId.slice(-8),
        paidAt: payment.paidAt,
        clientName,
        plan,
        months: payment.months,
        periodFrom: payment.periodFrom,
        periodTo: payment.periodTo,
        amount: payment.amount,
        method: payment.method,
        note: payment.note,
      });
      return reply
        .header('content-type', 'application/pdf')
        .header(
          'content-disposition',
          `inline; filename="kvitansiya-${payment.publicId.slice(-8)}.pdf"`,
        )
        .header('cache-control', 'private, no-store')
        .send(Buffer.from(pdf));
    },
  );

  done();
};
