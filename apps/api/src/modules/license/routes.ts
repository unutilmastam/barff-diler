import {
  appAboutSchema,
  extendSubscriptionSchema,
  licenseStatusRegionSchema,
  lockSubscriptionSchema,
  subscriptionNavSchema,
  subscriptionPaymentListSchema,
  updateAppAboutSchema,
  regionSettingsSchema,
  updateSubscriptionSchema,
  vendorHealthSchema,
  vendorRegionSchema,
  vendorSubscriptionSchema,
  vendorUsageSchema,
} from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { renderReceiptPdf } from '../../lib/receipt-pdf';
import { clientIp } from '../../lib/runtime';
import { requireAuth, requireRole } from '../../plugins/auth';
import { readAbout, saveAbout } from './about';
import * as usage from './usage';

function license(req: FastifyRequest) {
  const svc = req.server.license;
  if (!svc) throw AppError.serviceUnavailable();
  return svc;
}

function regionOf(req: FastifyRequest) {
  const svc = req.server.region;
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
 * Obuna (docs/09 §6). `/license/status` va `/vendor/*` — obuna middleware istisnosi
 * (to'xtatilganda ham ishlaydi). `/license/payments` — himoya ortida.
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

  /* ---------------------------------------------------------------- VENDOR (SMY ilovasi) */

  app.put(
    '/vendor/about',
    {
      preHandler: requireRole('VENDOR'),
      schema: {
        tags: ['vendor'],
        summary: '"Ilova haqida" matnini o‘zgartirish (faqat obuna nazoratchisi)',
        body: updateAppAboutSchema,
        response: { 200: appAboutSchema },
      },
    },
    async (req) =>
      saveAbout(db(req).db, req.body, { userId: authOf(req).userId, ip: clientIp(req) }),
  );

  // B95: davlat va domen cheklovi — faqat SMY Control.
  app.get(
    '/vendor/region',
    {
      preHandler: requireRole('VENDOR'),
      schema: {
        tags: ['vendor'],
        summary: 'Davlat/domen cheklovi: sozlamalar, sizning IP, bloklangan urinishlar',
        response: { 200: vendorRegionSchema },
      },
    },
    async (req) => {
      const region = regionOf(req);
      return region.vendorView(await region.settings(), clientIp(req), req.hostname);
    },
  );

  app.put(
    '/vendor/region',
    {
      preHandler: requireRole('VENDOR'),
      schema: {
        tags: ['vendor'],
        summary: 'Davlat/domen cheklovini saqlash (SMY ilovasining o‘ziga ta’sir qilmaydi)',
        body: regionSettingsSchema,
        response: { 200: vendorRegionSchema },
      },
    },
    async (req) => {
      const region = regionOf(req);
      const saved = await region.save(req.body, { userId: authOf(req).userId, ip: clientIp(req) });
      return region.vendorView(saved, clientIp(req), req.hostname);
    },
  );

  app.get(
    '/vendor/subscription',
    {
      preHandler: requireRole('VENDOR'),
      schema: {
        tags: ['vendor'],
        summary: 'Obuna: holat, sozlamalar, hodisalar',
        response: { 200: vendorSubscriptionSchema },
      },
    },
    async (req) => license(req).vendorView(),
  );

  app.post(
    '/vendor/subscription/extend',
    {
      preHandler: requireRole('VENDOR'),
      schema: {
        tags: ['vendor'],
        summary: 'To‘lov qayd etish: paid_until = max(now, paid_until) + N oy',
        body: extendSubscriptionSchema,
        response: { 200: vendorSubscriptionSchema },
      },
    },
    async (req) => license(req).extend(authOf(req).userId, req.body, clientIp(req)),
  );

  app.patch(
    '/vendor/subscription',
    {
      preHandler: requireRole('VENDOR'),
      schema: {
        tags: ['vendor'],
        summary: 'Oylik summa, imtiyozli kunlar, tarif',
        body: updateSubscriptionSchema,
        response: { 200: vendorSubscriptionSchema },
      },
    },
    async (req) => license(req).update(authOf(req).userId, req.body, clientIp(req)),
  );

  app.put(
    '/vendor/subscription/nav',
    {
      preHandler: requireRole('VENDOR'),
      schema: {
        tags: ['vendor'],
        summary:
          'B64: admin ilovasidagi "Obuna" tugmasini yashirish/ko‘rsatish (obuna o‘zgarmaydi)',
        body: subscriptionNavSchema,
        response: { 200: vendorSubscriptionSchema },
      },
    },
    async (req) => license(req).setNavHidden(authOf(req).userId, req.body.hidden, clientIp(req)),
  );

  app.post(
    '/vendor/subscription/lock',
    {
      preHandler: requireRole('VENDOR'),
      schema: {
        tags: ['vendor'],
        summary: 'Tizimni qo‘lda bloklash',
        body: lockSubscriptionSchema,
        response: { 200: vendorSubscriptionSchema },
      },
    },
    async (req) => license(req).lock(authOf(req).userId, req.body.reason, clientIp(req)),
  );

  app.post(
    '/vendor/subscription/unlock',
    {
      preHandler: requireRole('VENDOR'),
      schema: {
        tags: ['vendor'],
        summary: 'Blokdan chiqarish',
        body: lockSubscriptionSchema,
        response: { 200: vendorSubscriptionSchema },
      },
    },
    async (req) => license(req).unlock(authOf(req).userId, req.body.reason, clientIp(req)),
  );

  app.get(
    '/vendor/payments',
    {
      preHandler: requireRole('VENDOR'),
      schema: {
        tags: ['vendor'],
        summary: 'Obuna to‘lovlari',
        response: { 200: subscriptionPaymentListSchema },
      },
    },
    async (req) => ({ items: await license(req).payments() }),
  );

  app.get(
    '/vendor/usage',
    {
      preHandler: requireRole('VENDOR'),
      schema: {
        tags: ['vendor'],
        summary: 'Foydalanish statistikasi — faqat sonlar, summalarsiz',
        response: { 200: vendorUsageSchema },
      },
    },
    async (req) => usage.vendorUsage(db(req).db, new Date()),
  );

  app.get(
    '/vendor/health',
    {
      preHandler: requireRole('VENDOR'),
      schema: {
        tags: ['vendor'],
        summary: 'Tizim salomatligi: versiya, ishlash vaqti, baza, xatolar',
        response: { 200: vendorHealthSchema },
      },
    },
    async (req) => usage.vendorHealth(db(req)),
  );

  app.get(
    '/vendor/payments/:id/receipt.pdf',
    {
      preHandler: requireRole('VENDOR', 'ADMIN'),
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
