/**
 * B18 marshrutlari: Bosh sahifa, Faoliyat hisoboti (docs/15 §A3), Magazinlar xaritasi
 * (docs/10 §B), Hisobotlar, Audit, magazin boshqaruvi va so'rovlar, dilerlar.
 * Ko'rish — ADMIN/MANAGER/OWNER/ACCOUNTANT; tahrir — ADMIN/MANAGER; audit — ADMIN/OWNER.
 * Hammasi obuna middleware'i orqasida (app.ts global).
 */
import {
  AUDIT_VIEW_ROLES,
  BOARD_EDIT_ROLES,
  BOARD_REPORTS,
  BOARD_VIEW_ROLES,
  activityDayQuerySchema,
  activityExportQuerySchema,
  activityFeedQuerySchema,
  activityFeedSchema,
  activityRangeQuerySchema,
  activityRankingQuerySchema,
  activityRankingSchema,
  activitySummarySchema,
  activityUserDaySchema,
  adminShopDetailSchema,
  adminShopListSchema,
  adminShopPatchSchema,
  adminShopQuerySchema,
  agentBoardSchema,
  auditListSchema,
  auditQuerySchema,
  boardReportQuerySchema,
  dashboardQuerySchema,
  dashboardSchema,
  filterMapShops,
  formatMoney,
  mapFilterSchema,
  mapOrdersQuerySchema,
  mapOrdersSchema,
  shopMapSchema,
  shopRequestDecisionSchema,
  shopRequestListSchema,
  staffBoardQuerySchema,
  ulidSchema,
} from '@barff/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { renderXlsx } from '../../lib/xlsx';
import { requireRole } from '../../plugins/auth';
import { renderReport, type RenderedFile } from '../finance/reports';
import * as activity from './activity';
import * as admin from './admin';
import { dashboard } from './dashboard';
import { mapOrders, shopMap } from './map';
import { activityTable, boardReport, toView } from './reports';

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database.db;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

function sendFile(reply: FastifyReply, f: RenderedFile) {
  return reply
    .header('content-type', f.contentType)
    .header('content-disposition', `attachment; filename="${f.fileName}"`)
    .header('cache-control', 'private, no-store')
    .send(Buffer.from(f.data));
}

const idParams = z.object({ id: ulidSchema });
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const boardRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  const VIEW = requireRole(...BOARD_VIEW_ROLES);
  const EDIT = requireRole(...BOARD_EDIT_ROLES);
  const AUDIT = requireRole(...AUDIT_VIEW_ROLES);

  /* ---------------------------------------------------------------- bosh sahifa */

  app.get(
    '/admin/dashboard',
    {
      preHandler: VIEW,
      schema: {
        tags: ['board'],
        summary:
          'Bosh sahifa: KPI, savdo grafigi, top magazin/mahsulot, "Diqqat talab", mini-xarita',
        querystring: dashboardQuerySchema,
        response: { 200: dashboardSchema },
      },
    },
    async (req) => dashboard(db(req), req.query.days),
  );

  /* ---------------------------------------------------------------- faoliyat */

  app.get(
    '/admin/activity/summary',
    {
      preHandler: VIEW,
      schema: {
        tags: ['activity'],
        summary: 'Kim nima qildi: jami va xodim kartalari (`from`/`to`, `group`)',
        querystring: activityRangeQuerySchema,
        response: { 200: activitySummarySchema },
      },
    },
    async (req) => activity.activitySummary(db(req), req.query),
  );

  app.get(
    '/admin/activity/users/:id',
    {
      preHandler: VIEW,
      schema: {
        tags: ['activity'],
        summary: 'Xodim kuni: vaqt chizig‘i, tashriflar/iz, buyurtmalar',
        params: idParams,
        querystring: activityDayQuerySchema,
        response: { 200: activityUserDaySchema },
      },
    },
    async (req) => activity.activityUserDay(db(req), req.params.id, req.query.date),
  );

  app.get(
    '/admin/activity/feed',
    {
      preHandler: VIEW,
      schema: {
        tags: ['activity'],
        summary: 'Jonli lenta (`since` — yangilari, `before` — oldingilari)',
        querystring: activityFeedQuerySchema,
        response: { 200: activityFeedSchema },
      },
    },
    async (req) => activity.activityFeed(db(req), req.query),
  );

  app.get(
    '/admin/activity/ranking',
    {
      preHandler: VIEW,
      schema: {
        tags: ['activity'],
        summary: 'Reyting: dilerlar, kuryerlar, omborchilar (hafta/oy)',
        querystring: activityRankingQuerySchema,
        response: { 200: activityRankingSchema },
      },
    },
    async (req) => activity.activityRanking(db(req), req.query.period),
  );

  app.get(
    '/admin/activity/export',
    {
      preHandler: VIEW,
      schema: {
        tags: ['activity'],
        summary: 'Faoliyat hisoboti: PDF yoki Excel',
        querystring: activityExportQuerySchema,
      },
    },
    async (req, reply) => {
      const t = await activityTable(db(req), req.query);
      return sendFile(reply, await renderReport(db(req), t, req.query.format));
    },
  );

  /* ---------------------------------------------------------------- xarita */

  app.get(
    '/admin/shops/map',
    {
      preHandler: VIEW,
      schema: {
        tags: ['map'],
        summary: 'Magazinlar xaritasi: yengil ro‘yxat (rang, o‘lcham, uxlab yotgan), zavod nuqtasi',
        response: { 200: shopMapSchema },
      },
    },
    async (req) => shopMap(db(req)),
  );

  app.get(
    '/admin/shops/map/export',
    {
      preHandler: VIEW,
      schema: {
        tags: ['map'],
        summary: 'Filtrlangan magazinlar — Excel (xaritadagi filtr bilan bir xil)',
        querystring: mapFilterSchema,
      },
    },
    async (req, reply) => {
      const all = await shopMap(db(req));
      const items = filterMapShops(all.items, req.query);
      const data = renderXlsx({
        name: 'Magazinlar',
        preface: [
          'Magazinlar xaritasi',
          `Topildi: ${String(items.length)} · jami qarz ${formatMoney(items.reduce((a, x) => a + x.debt, 0))}`,
        ],
        header: [
          'Magazin',
          'Egasi',
          'Telefon',
          'Manzil',
          'Viloyat',
          'Tuman',
          'Diler',
          'Qarz',
          'Limit',
          'Oylik aylanma',
          'Oxirgi buyurtma',
          'Kenglik',
          'Uzunlik',
        ],
        rows: items.map((x) => [
          x.name,
          x.ownerFullName,
          x.phone,
          x.addressText,
          x.region,
          x.district,
          x.agentName ?? x.createdByName ?? '',
          x.debt,
          x.creditLimit,
          x.monthlyVolume,
          x.lastOrderAt ? x.lastOrderAt.slice(0, 10) : '',
          x.lat,
          x.lng,
        ]),
        widths: [28, 22, 16, 36, 20, 20, 20, 14, 14, 14, 14, 11, 11],
      });
      return sendFile(reply, { data, contentType: XLSX, fileName: 'magazinlar.xlsx' });
    },
  );

  app.get(
    '/admin/map/orders',
    {
      preHandler: VIEW,
      schema: {
        tags: ['map'],
        summary: 'Xarita qatlami: kun buyurtmalari (yetkazish manzili, holat)',
        querystring: mapOrdersQuerySchema,
        response: { 200: mapOrdersSchema },
      },
    },
    async (req) => mapOrders(db(req), req.query.date),
  );

  /* ---------------------------------------------------------------- hisobotlar */

  app.get(
    '/admin/reports/:kind',
    {
      preHandler: VIEW,
      schema: {
        tags: ['reports'],
        summary: 'Hisobot: `format=json` (ekran), `pdf` yoki `xlsx`',
        params: z.object({ kind: z.enum(BOARD_REPORTS) }),
        querystring: boardReportQuerySchema,
      },
    },
    async (req, reply) => {
      const t = await boardReport(db(req), req.params.kind, req.query);
      if (req.query.format === 'json') return toView(t);
      return sendFile(reply, await renderReport(db(req), t, req.query.format));
    },
  );

  /* ---------------------------------------------------------------- magazinlar */

  app.get(
    '/admin/shops',
    {
      preHandler: VIEW,
      schema: {
        tags: ['shops'],
        summary: 'Magazinlar (admin): qidiruv, holat, diler; sahifalash',
        querystring: adminShopQuerySchema,
        response: { 200: adminShopListSchema },
      },
    },
    async (req) => admin.adminShops(db(req), req.query),
  );

  app.get(
    '/admin/shops/requests',
    {
      preHandler: VIEW,
      schema: {
        tags: ['shops'],
        summary: 'Kutilayotgan o‘zgartirish so‘rovlari (diler boshqa magazinni tahrirlagan)',
        response: { 200: shopRequestListSchema },
      },
    },
    async (req) => admin.shopRequests(db(req)),
  );

  app.post(
    '/admin/shops/requests/:id',
    {
      preHandler: EDIT,
      schema: {
        tags: ['shops'],
        summary: 'So‘rovni tasdiqlash yoki rad etish',
        params: idParams,
        body: shopRequestDecisionSchema,
      },
    },
    async (req, reply) => {
      await admin.decideShopRequest(
        db(req),
        authOf(req),
        req.params.id,
        req.body.decision,
        req.body.comment,
      );
      return reply.status(204).send();
    },
  );

  app.get(
    '/admin/shops/:id',
    {
      preHandler: VIEW,
      schema: {
        tags: ['shops'],
        summary: 'Magazin profili: ma’lumot, qarz/limit, statistika, oxirgi buyurtmalar',
        params: idParams,
        response: { 200: adminShopDetailSchema },
      },
    },
    async (req) => admin.adminShopDetail(db(req), req.params.id),
  );

  app.patch(
    '/admin/shops/:id',
    {
      preHandler: EDIT,
      schema: {
        tags: ['shops'],
        summary: 'Admin: holat (bloklash), narx turi, diler, minimal summa, izoh',
        params: idParams,
        body: adminShopPatchSchema,
        response: { 200: adminShopDetailSchema },
      },
    },
    async (req) => admin.adminPatchShop(db(req), authOf(req), req.params.id, req.body, req.ip),
  );

  app.delete(
    '/admin/shops/:id',
    {
      preHandler: EDIT,
      schema: {
        tags: ['shops'],
        summary: 'B67: magazinni o‘chirish (faol buyurtma va qarz bo‘lmasa)',
        params: idParams,
      },
    },
    async (req, reply) => {
      await admin.adminDeleteShop(db(req), authOf(req), req.params.id, req.ip);
      return reply.status(204).send();
    },
  );

  /* ---------------------------------------------------------------- dilerlar */

  app.get(
    '/admin/agents',
    {
      preHandler: VIEW,
      schema: {
        tags: ['staff'],
        summary: 'Dilerlar (agentlar): magazinlar, bugungi va oylik savdo, qarz',
        querystring: staffBoardQuerySchema,
        response: { 200: agentBoardSchema },
      },
    },
    async (req) => admin.agentBoard(db(req), req.query.date),
  );

  /* ---------------------------------------------------------------- audit */

  app.get(
    '/admin/audit',
    {
      preHandler: AUDIT,
      schema: {
        tags: ['audit'],
        summary: 'Audit jurnali: kim, nima, qachon (oldin/keyin)',
        querystring: auditQuerySchema,
        response: { 200: auditListSchema },
      },
    },
    async (req) => admin.auditList(db(req), req.query),
  );

  done();
};
