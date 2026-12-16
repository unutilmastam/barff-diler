/**
 * Moliya API (B17, docs/10 §A, docs/04 "Moliya"). Ruxsatlar (docs/10 jadvali):
 * ADMIN/ACCOUNTANT — hammasi; MANAGER — to'lovlar, qarzdorlar, to'lov qabul qilish;
 * OWNER — faqat ko'rish. Storno, xarajat, kassa yopish/o'tkazma, limit — ADMIN/ACCOUNTANT.
 * Hammasi obuna middleware'i orqasida (app.ts global).
 */
import {
  FINANCE_EDIT_ROLES,
  FINANCE_PARTIAL_ROLES,
  FINANCE_RECEIVE_ROLES,
  FINANCE_REPORTS,
  FINANCE_VIEW_ROLES,
  cashAccountInputSchema,
  cashAccountPatchSchema,
  cashAccountSchema,
  cashClosingInputSchema,
  cashClosingPreviewSchema,
  cashClosingSchema,
  cashMovementListSchema,
  cashMovementQuerySchema,
  cashTransferInputSchema,
  courierCashTripSchema,
  debtorLimitInputSchema,
  debtorListSchema,
  debtorQuerySchema,
  debtorRemindResultSchema,
  expenseCancelInputSchema,
  expenseCategoryInputSchema,
  expenseCategoryPatchSchema,
  expenseCategorySchema,
  expenseInputSchema,
  expenseListSchema,
  expenseQuerySchema,
  financeOverviewSchema,
  financeRangeQuerySchema,
  financeReportQuerySchema,
  financeSettingsSchema,
  isoDaySchema,
  paymentInputSchema,
  paymentListQuerySchema,
  paymentListSchema,
  paymentResultSchema,
  paymentReverseInputSchema,
  paymentSchema,
  profitSchema,
  reconciliationQuerySchema,
  reconciliationSchema,
  shopDebtSchema,
  shopFinanceSchema,
  staffCashHolderSchema,
  staffDebtPayInputSchema,
  staffDebtSchema,
  handoverInputSchema,
  ulidSchema,
} from '@barff/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod, ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import {
  type ExpenseReceiptStore,
  PHOTO_CONTENT_TYPES,
  SHOP_PHOTO_MAX_BYTES,
} from '../../lib/files';
import { requireRole } from '../../plugins/auth';
import { findVisible } from '../shops/service';
import { companyRequisites } from '../warehouse/service';
import * as analytics from './analytics';
import * as cash from './cash';
import { financeSettings, saveFinanceSettings } from './common';
import * as expenses from './expenses';
import * as payments from './payments';
import * as staffCash from './staff-cash';
import {
  type RenderedFile,
  receiptTable,
  reconciliationTable,
  renderReport,
  reportTable,
  zReportTable,
} from './reports';

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database.db;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

function sendFile(reply: FastifyReply, f: RenderedFile, inline: boolean) {
  return reply
    .header('content-type', f.contentType)
    .header('content-disposition', `${inline ? 'inline' : 'attachment'}; filename="${f.fileName}"`)
    .header('cache-control', 'private, no-store')
    .send(Buffer.from(f.data));
}

const numId = z.object({ id: z.coerce.number().int().positive() });
const shopParams = z.object({ id: ulidSchema });
const shopIdParams = z.object({ shopId: ulidSchema });
const tags = ['finance'];

export interface FinanceRoutesOptions {
  receipts: ExpenseReceiptStore;
}

export const financeRoutes: FastifyPluginCallbackZod<FinanceRoutesOptions> = (app, opts, done) => {
  const VIEW = requireRole(...FINANCE_VIEW_ROLES);
  const PARTIAL = requireRole(...FINANCE_PARTIAL_ROLES);
  const EDIT = requireRole(...FINANCE_EDIT_ROLES);
  const RECEIVE = requireRole(...FINANCE_RECEIVE_ROLES);

  /* ---------------------------------------------------------------- umumiy */

  app.get(
    '/admin/finance/overview',
    {
      preHandler: VIEW,
      schema: {
        tags,
        summary: 'Moliya: KPI, kunlik grafik, qarz yoshi, to‘lov usullari, top qarzdorlar',
        querystring: financeRangeQuerySchema,
        response: { 200: financeOverviewSchema },
      },
    },
    async (req) => analytics.overview(db(req), req.query),
  );

  app.get(
    '/admin/finance/profit',
    {
      preHandler: VIEW,
      schema: {
        tags,
        summary: 'Foyda: tushum − tannarx − xarajat (tannarx yo‘q bo‘lsa — hisoblanmaydi)',
        querystring: financeRangeQuerySchema,
        response: { 200: profitSchema },
      },
    },
    async (req) => analytics.profit(db(req), req.query),
  );

  app.get(
    '/admin/finance/settings',
    {
      preHandler: PARTIAL,
      schema: {
        tags,
        summary: 'Qarz muddati va bloklash',
        response: { 200: financeSettingsSchema },
      },
    },
    async (req) => financeSettings(db(req)),
  );

  app.put(
    '/admin/finance/settings',
    {
      preHandler: EDIT,
      schema: {
        tags,
        summary: 'Qarz muddati (kun) va N kundan eski qarzda "Qarzga" yopish',
        body: financeSettingsSchema,
        response: { 200: financeSettingsSchema },
      },
    },
    async (req) => saveFinanceSettings(db(req), req.body),
  );

  app.get(
    '/admin/finance/reports/:kind',
    {
      preHandler: VIEW,
      schema: {
        tags,
        summary: 'Hisobot: PDF yoki Excel',
        params: z.object({ kind: z.enum(FINANCE_REPORTS) }),
        querystring: financeReportQuerySchema,
      },
    },
    async (req, reply) => {
      const t = await reportTable(db(req), req.params.kind, req.query);
      return sendFile(reply, await renderReport(db(req), t, req.query.format), false);
    },
  );

  /* ---------------------------------------------------------------- to'lovlar */

  app.get(
    '/admin/payments',
    {
      preHandler: PARTIAL,
      schema: {
        tags,
        summary: 'To‘lovlar jurnali (davr, magazin, sahifalash)',
        querystring: paymentListQuerySchema,
        response: { 200: paymentListSchema },
      },
    },
    async (req) => payments.listPayments(db(req), req.query),
  );

  app.post(
    '/admin/payments',
    {
      preHandler: RECEIVE,
      schema: {
        tags,
        summary: 'To‘lov qabul qilish: FIFO yoki buyurtmalarga qo‘lda; ortig‘i — avans',
        body: paymentInputSchema,
        response: { 201: paymentResultSchema },
      },
    },
    async (req, reply) => {
      const res = await payments.receivePayment(db(req), authOf(req), req.body);
      return reply.code(201).send(res);
    },
  );

  app.post(
    '/admin/payments/:id/reverse',
    {
      preHandler: EDIT,
      schema: {
        tags,
        summary: 'Storno: teskari yozuv (o‘chirilmaydi), sabab majburiy',
        params: numId,
        body: paymentReverseInputSchema,
        response: { 200: paymentSchema },
      },
    },
    async (req) =>
      payments.reversePayment(db(req), authOf(req), req.params.id, req.body.reason, req.ip),
  );

  app.get(
    '/admin/payments/:id/receipt.pdf',
    {
      preHandler: PARTIAL,
      schema: { tags, summary: 'To‘lov kvitansiyasi (PDF)', params: numId },
    },
    async (req, reply) => {
      const p = await payments.paymentById(db(req), req.params.id);
      return sendFile(reply, await renderReport(db(req), receiptTable(p), 'pdf'), true);
    },
  );

  app.get(
    '/admin/shops/:id/debt',
    {
      preHandler: PARTIAL,
      schema: {
        tags,
        summary: 'Magazin qarzi va ochiq buyurtmalari (to‘lov oynasi)',
        params: shopParams,
        response: { 200: shopDebtSchema },
      },
    },
    async (req) => payments.shopDebt(db(req), req.params.id),
  );

  app.get(
    '/admin/shops/:id/reconciliation',
    {
      preHandler: PARTIAL,
      schema: {
        tags,
        summary: 'Akt-sverka: JSON, PDF yoki Excel (`format`)',
        params: shopParams,
        querystring: reconciliationQuerySchema.extend({
          format: z.enum(['json', 'pdf', 'xlsx']).default('json'),
        }),
      },
    },
    async (req, reply) => {
      const rec = await analytics.reconciliation(db(req), req.params.id, req.query);
      if (req.query.format === 'json') return reply.send(reconciliationSchema.parse(rec));
      const rq = await companyRequisites(db(req));
      const t = reconciliationTable(rec, rq.name);
      return sendFile(reply, await renderReport(db(req), t, req.query.format), false);
    },
  );

  /* ---------------------------------------------------------------- qarzdorlar */

  app.get(
    '/admin/debtors',
    {
      preHandler: PARTIAL,
      schema: {
        tags,
        summary: 'Qarzdorlar: muddati o‘tgan, limitdan oshgan, bloklangan',
        querystring: debtorQuerySchema,
        response: { 200: debtorListSchema },
      },
    },
    async (req) => analytics.debtors(db(req), req.query),
  );

  app.patch(
    '/admin/debtors/:shopId',
    {
      preHandler: EDIT,
      schema: {
        tags,
        summary: 'Qarz limiti va "Qarzga" bloklash',
        params: shopIdParams,
        body: debtorLimitInputSchema,
      },
    },
    async (req, reply) => {
      await analytics.setDebtorLimit(db(req), authOf(req), req.params.shopId, req.body, req.ip);
      return reply.code(204).send(null);
    },
  );

  app.post(
    '/admin/debtors/:shopId/remind',
    {
      preHandler: RECEIVE,
      schema: {
        tags,
        summary: 'Eslatma: magazin agentiga push + Telegram',
        params: shopIdParams,
        response: { 200: debtorRemindResultSchema },
      },
    },
    async (req) => analytics.remindDebtor(db(req), req.params.shopId),
  );

  /* ---------------------------------------------------------------- kassa */

  app.get(
    '/admin/cash-accounts',
    {
      preHandler: PARTIAL,
      schema: {
        tags,
        summary: 'Kassalar va qoldiqlar',
        response: { 200: z.array(cashAccountSchema) },
      },
    },
    async (req) => cash.listAccounts(db(req)),
  );

  app.post(
    '/admin/cash-accounts',
    {
      preHandler: EDIT,
      schema: {
        tags,
        summary: 'Yangi kassa',
        body: cashAccountInputSchema,
        response: { 201: cashAccountSchema },
      },
    },
    async (req, reply) => reply.code(201).send(await cash.createAccount(db(req), req.body)),
  );

  app.patch(
    '/admin/cash-accounts/:id',
    {
      preHandler: EDIT,
      schema: {
        tags,
        summary: 'Kassa nomi / yopish (qoldiq 0 bo‘lsa)',
        params: numId,
        body: cashAccountPatchSchema,
        response: { 200: cashAccountSchema },
      },
    },
    async (req) => cash.patchAccount(db(req), req.params.id, req.body),
  );

  app.get(
    '/admin/cash-movements',
    {
      preHandler: VIEW,
      schema: {
        tags,
        summary: 'Kassa harakatlari',
        querystring: cashMovementQuerySchema,
        response: { 200: cashMovementListSchema },
      },
    },
    async (req) => cash.listMovements(db(req), req.query),
  );

  app.post(
    '/admin/cash-transfers',
    {
      preHandler: EDIT,
      schema: {
        tags,
        summary: 'Kassadan kassaga o‘tkazma',
        body: cashTransferInputSchema,
        response: { 200: z.array(cashAccountSchema) },
      },
    },
    async (req) => cash.transfer(db(req), authOf(req), req.body),
  );

  app.get(
    '/admin/courier-cash',
    {
      preHandler: PARTIAL,
      schema: {
        tags,
        summary: 'Kuryerlar qo‘lidagi naqd (topshirilmagan reyslar)',
        response: { 200: z.array(courierCashTripSchema) },
      },
    },
    async (req) => cash.pendingCourierCash(db(req)),
  );

  /* B64: xodimlar (agent ...) qo'lidagi naqd va xodim qarzlari. */
  const userParams = z.object({ userId: ulidSchema });

  app.get(
    '/admin/staff-cash',
    {
      preHandler: PARTIAL,
      schema: {
        tags,
        summary: 'Agent va boshqa xodimlar qo‘lidagi naqd (kassaga topshirilmagan)',
        response: { 200: z.array(staffCashHolderSchema) },
      },
    },
    async (req) => staffCash.staffCashHolders(db(req)),
  );

  app.post(
    '/admin/staff-cash/:userId/handover',
    {
      preHandler: RECEIVE,
      schema: {
        tags,
        summary: 'Xodim naqdini qabul qilish → kassaga; kam bo‘lsa farq xodim qarziga',
        params: userParams,
        body: handoverInputSchema.nullish(),
        response: {
          200: z.object({ expected: z.number(), counted: z.number(), debt: z.number() }),
        },
      },
    },
    async (req) =>
      staffCash.handoverStaffCash(db(req), authOf(req), req.params.userId, req.body ?? {}),
  );

  app.get(
    '/admin/staff-debts',
    {
      preHandler: PARTIAL,
      schema: {
        tags,
        summary: 'Xodim qarzlari (naqdni kam topshirgan)',
        response: { 200: z.array(staffDebtSchema) },
      },
    },
    async (req) => staffCash.staffDebts(db(req)),
  );

  app.post(
    '/admin/staff-debts/:userId/pay',
    {
      preHandler: RECEIVE,
      schema: {
        tags,
        summary: 'Xodim qarzini qaytarish → kassaga',
        params: userParams,
        body: staffDebtPayInputSchema,
        response: { 200: z.object({ outstanding: z.number() }) },
      },
    },
    async (req) => staffCash.payStaffDebt(db(req), authOf(req), req.params.userId, req.body),
  );

  app.get(
    '/admin/cash-closings',
    {
      preHandler: VIEW,
      schema: {
        tags,
        summary: 'Yopilgan kunlar (Z-hisobot)',
        querystring: z.object({ accountId: z.coerce.number().int().positive().optional() }),
        response: { 200: z.array(cashClosingSchema) },
      },
    },
    async (req) => cash.listClosings(db(req), req.query.accountId),
  );

  app.get(
    '/admin/cash-closings/preview',
    {
      preHandler: VIEW,
      schema: {
        tags,
        summary: 'Kun yopishdan oldin: boshlang‘ich, kirim, chiqim, hisob bo‘yicha qoldiq',
        querystring: z.object({
          accountId: z.coerce.number().int().positive(),
          date: isoDaySchema,
        }),
        response: { 200: cashClosingPreviewSchema },
      },
    },
    async (req) => cash.closingPreview(db(req), req.query.accountId, req.query.date),
  );

  app.post(
    '/admin/cash-closings',
    {
      preHandler: EDIT,
      schema: {
        tags,
        summary: 'Kunni yopish (Z-hisobot); farq bo‘lsa izoh majburiy',
        body: cashClosingInputSchema,
        response: { 201: cashClosingSchema },
      },
    },
    async (req, reply) => reply.code(201).send(await cash.closeDay(db(req), authOf(req), req.body)),
  );

  app.get(
    '/admin/cash-closings/:id/report.pdf',
    {
      preHandler: VIEW,
      schema: { tags, summary: 'Z-hisobot (PDF)', params: numId },
    },
    async (req, reply) => {
      const t = await zReportTable(db(req), req.params.id);
      return sendFile(reply, await renderReport(db(req), t, 'pdf'), true);
    },
  );

  /* ---------------------------------------------------------------- xarajatlar */

  app.get(
    '/admin/expense-categories',
    {
      preHandler: VIEW,
      schema: {
        tags,
        summary: 'Xarajat kategoriyalari',
        response: { 200: z.array(expenseCategorySchema) },
      },
    },
    async (req) => expenses.listCategories(db(req)),
  );

  app.post(
    '/admin/expense-categories',
    {
      preHandler: EDIT,
      schema: {
        tags,
        summary: 'Yangi kategoriya',
        body: expenseCategoryInputSchema,
        response: { 201: expenseCategorySchema },
      },
    },
    async (req, reply) => reply.code(201).send(await expenses.createCategory(db(req), req.body)),
  );

  app.patch(
    '/admin/expense-categories/:id',
    {
      preHandler: EDIT,
      schema: {
        tags,
        summary: 'Kategoriya: nom, ikonka, faol',
        params: numId,
        body: expenseCategoryPatchSchema,
        response: { 200: expenseCategorySchema },
      },
    },
    async (req) => expenses.patchCategory(db(req), req.params.id, req.body),
  );

  app.get(
    '/admin/expenses',
    {
      preHandler: VIEW,
      schema: {
        tags,
        summary: 'Xarajatlar + kategoriya bo‘yicha (oldingi davr bilan)',
        querystring: expenseQuerySchema,
        response: { 200: expenseListSchema },
      },
    },
    async (req) => expenses.listExpenses(db(req), req.query),
  );

  app.post(
    '/admin/expenses',
    {
      preHandler: EDIT,
      schema: { tags, summary: 'Xarajat: kassadan chiqim', body: expenseInputSchema },
    },
    async (req, reply) => {
      await expenses.createExpense(db(req), authOf(req), req.body, (k) => opts.receipts.exists(k));
      return reply.code(201).send(null);
    },
  );

  app.post(
    '/admin/expenses/:id/cancel',
    {
      preHandler: EDIT,
      schema: {
        tags,
        summary: 'Xarajatni bekor qilish (kassaga qaytadi), sabab majburiy',
        params: numId,
        body: expenseCancelInputSchema,
      },
    },
    async (req, reply) => {
      await expenses.cancelExpense(db(req), authOf(req), req.params.id, req.body.reason);
      return reply.code(204).send(null);
    },
  );

  app.get(
    '/files/expenses/:name',
    {
      preHandler: VIEW,
      schema: {
        tags: ['files'],
        summary: 'Xarajat cheki rasmi',
        params: z.object({ name: z.string().max(40) }),
      },
    },
    async (req, reply) => {
      const file = await opts.receipts.read(req.params.name);
      if (!file) throw AppError.notFound('Rasm topilmadi');
      return reply
        .header('content-type', file.contentType)
        .header('cache-control', 'private, max-age=31536000, immutable')
        .header('x-content-type-options', 'nosniff')
        .send(file.data);
    },
  );

  app.register((scope, _o, next) => {
    const up = scope.withTypeProvider<ZodTypeProvider>();
    up.addContentTypeParser(
      [...PHOTO_CONTENT_TYPES],
      { parseAs: 'buffer', bodyLimit: SHOP_PHOTO_MAX_BYTES },
      (_req, body, cb) => {
        cb(null, body);
      },
    );
    up.post(
      '/admin/expenses/receipt',
      {
        preHandler: EDIT,
        bodyLimit: SHOP_PHOTO_MAX_BYTES,
        schema: {
          tags,
          summary: 'Chek rasmi (WebP/JPEG/PNG, ≤ 2 MB) → `receiptKey`',
          response: { 201: z.object({ key: z.string() }) },
        },
      },
      async (req, reply) => {
        if (!Buffer.isBuffer(req.body)) throw AppError.badRequest('Rasm yuboring');
        const saved = await opts.receipts.save(req.body);
        if (!saved) throw AppError.badRequest('Rasm formati noto‘g‘ri');
        return reply.code(201).send(saved);
      },
    );
    next();
  });

  /* ---------------------------------------------------------------- Diler: magazin moliyasi */

  app.get(
    '/shops/:id/finance',
    {
      preHandler: requireRole('AGENT', ...FINANCE_PARTIAL_ROLES),
      schema: {
        tags,
        summary: 'Magazin: qarz, limit, oxirgi harakatlar (Diler magazin sahifasi)',
        params: shopParams,
        response: { 200: shopFinanceSchema },
      },
    },
    async (req) => {
      const { shop } = await findVisible(db(req), authOf(req), req.params.id);
      return analytics.shopFinance(db(req), shop.id);
    },
  );

  app.get(
    '/shops/:id/reconciliation.pdf',
    {
      preHandler: requireRole('AGENT', ...FINANCE_PARTIAL_ROLES),
      schema: {
        tags,
        summary: 'Akt-sverka PDF (magazin egasiga ulashish)',
        params: shopParams,
        querystring: reconciliationQuerySchema,
      },
    },
    async (req, reply) => {
      await findVisible(db(req), authOf(req), req.params.id);
      const rec = await analytics.reconciliation(db(req), req.params.id, req.query);
      const rq = await companyRequisites(db(req));
      const f = await renderReport(db(req), reconciliationTable(rec, rq.name), 'pdf');
      return sendFile(reply, f, true);
    },
  );

  done();
};
