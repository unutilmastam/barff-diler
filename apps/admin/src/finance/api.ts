import type { AuthSession } from '@barff/core';
import {
  cashAccountSchema,
  cashClosingPreviewSchema,
  cashClosingSchema,
  cashMovementListSchema,
  courierCashTripSchema,
  staffCashHolderSchema,
  staffDebtSchema,
  debtorListSchema,
  expenseCategorySchema,
  expenseListSchema,
  financeOverviewSchema,
  financeSettingsSchema,
  paymentListSchema,
  paymentResultSchema,
  paymentSchema,
  profitSchema,
  reconciliationSchema,
  shopDebtSchema,
  shopListSchema,
  type CashAccountType,
  type DebtorFilter,
  type FinanceReport,
  type FinanceSettings,
  type PaymentInput,
} from '@barff/shared';
import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

/** Admin → Moliya (B17, docs/10 §A). */
export const FINANCE_KEY = ['admin', 'finance'] as const;

export interface Period {
  from: string;
  to: string;
}

const range = (p: Period) => `from=${p.from}&to=${p.to}`;

export const overviewQuery = (session: AuthSession, p: Period) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'overview', p.from, p.to],
    queryFn: ({ signal }) =>
      session.request(`/admin/finance/overview?${range(p)}`, financeOverviewSchema, { signal }),
    placeholderData: (prev) => prev,
  });

export const profitQuery = (session: AuthSession, p: Period) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'profit', p.from, p.to],
    queryFn: ({ signal }) =>
      session.request(`/admin/finance/profit?${range(p)}`, profitSchema, { signal }),
    placeholderData: (prev) => prev,
  });

export const settingsQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'settings'],
    queryFn: ({ signal }) =>
      session.request('/admin/finance/settings', financeSettingsSchema, { signal }),
  });

export const saveSettings = (session: AuthSession, body: FinanceSettings) =>
  session.request('/admin/finance/settings', financeSettingsSchema, { method: 'PUT', body });

export const paymentsQuery = (session: AuthSession, p: Period, shopId?: string) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'payments', p.from, p.to, shopId ?? ''],
    queryFn: ({ signal }) =>
      session.request(
        `/admin/payments?${range(p)}&limit=200${shopId ? `&shopId=${shopId}` : ''}`,
        paymentListSchema,
        { signal },
      ),
    placeholderData: (prev) => prev,
  });

export const receivePayment = (session: AuthSession, body: PaymentInput) =>
  session.request('/admin/payments', paymentResultSchema, { method: 'POST', body });

export const reversePayment = (session: AuthSession, id: number, reason: string) =>
  session.request(`/admin/payments/${String(id)}/reverse`, paymentSchema, {
    method: 'POST',
    body: { reason },
  });

export const shopDebtQuery = (session: AuthSession, shopId: string | null) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'shop-debt', shopId ?? ''],
    queryFn: ({ signal }) =>
      session.request(`/admin/shops/${shopId ?? ''}/debt`, shopDebtSchema, { signal }),
    enabled: shopId !== null,
  });

export const shopOptionsQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'shop-options'],
    queryFn: ({ signal }) =>
      session.request('/shops?sort=name&limit=200', shopListSchema, { signal }),
    staleTime: 60_000,
  });

export const debtorsQuery = (session: AuthSession, filter: DebtorFilter, q: string) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'debtors', filter, q],
    queryFn: ({ signal }) =>
      session.request(
        `/admin/debtors?filter=${filter}${q ? `&q=${encodeURIComponent(q)}` : ''}`,
        debtorListSchema,
        { signal },
      ),
    placeholderData: (prev) => prev,
  });

export const setDebtorLimit = (
  session: AuthSession,
  shopId: string,
  body: { creditLimit?: number; creditBlocked?: boolean },
) => session.request(`/admin/debtors/${shopId}`, null, { method: 'PATCH', body });

export const remindDebtor = (session: AuthSession, shopId: string) =>
  session.request(`/admin/debtors/${shopId}/remind`, z.object({ sent: z.number() }), {
    method: 'POST',
  });

export const accountsQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'accounts'],
    queryFn: ({ signal }) =>
      session.request('/admin/cash-accounts', z.array(cashAccountSchema), { signal }),
  });

export const createAccount = (
  session: AuthSession,
  body: { name: string; type: CashAccountType },
) => session.request('/admin/cash-accounts', cashAccountSchema, { method: 'POST', body });

export const movementsQuery = (session: AuthSession, p: Period, accountId: number | null) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'movements', p.from, p.to, accountId ?? 0],
    queryFn: ({ signal }) =>
      session.request(
        `/admin/cash-movements?${range(p)}&limit=200${accountId ? `&accountId=${String(accountId)}` : ''}`,
        cashMovementListSchema,
        { signal },
      ),
    placeholderData: (prev) => prev,
  });

export const transferCash = (
  session: AuthSession,
  body: { fromId: number; toId: number; amount: number; note?: string },
) => session.request('/admin/cash-transfers', z.array(cashAccountSchema), { method: 'POST', body });

export const courierCashQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'courier-cash'],
    queryFn: ({ signal }) =>
      session.request('/admin/courier-cash', z.array(courierCashTripSchema), { signal }),
  });

export const handoverTrip = (
  session: AuthSession,
  tripId: string,
  body: { counted?: number; note?: string },
) => session.request(`/admin/trips/${tripId}/handover`, null, { method: 'POST', body });

/* B64: xodimlar (agent ...) qo'lidagi naqd va xodim qarzlari. */
export const staffCashQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'staff-cash'],
    queryFn: ({ signal }) =>
      session.request('/admin/staff-cash', z.array(staffCashHolderSchema), { signal }),
  });

export const staffDebtsQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'staff-debts'],
    queryFn: ({ signal }) =>
      session.request('/admin/staff-debts', z.array(staffDebtSchema), { signal }),
  });

export const handoverStaff = (
  session: AuthSession,
  userId: string,
  body: { counted?: number; note?: string },
) => session.request(`/admin/staff-cash/${userId}/handover`, null, { method: 'POST', body });

export const payStaffDebt = (
  session: AuthSession,
  userId: string,
  body: { amount: number; note?: string },
) => session.request(`/admin/staff-debts/${userId}/pay`, null, { method: 'POST', body });

export const closingsQuery = (session: AuthSession, accountId: number | null) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'closings', accountId ?? 0],
    queryFn: ({ signal }) =>
      session.request(
        `/admin/cash-closings${accountId ? `?accountId=${String(accountId)}` : ''}`,
        z.array(cashClosingSchema),
        { signal },
      ),
  });

export const closingPreviewQuery = (session: AuthSession, accountId: number, date: string) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'closing-preview', accountId, date],
    queryFn: ({ signal }) =>
      session.request(
        `/admin/cash-closings/preview?accountId=${String(accountId)}&date=${date}`,
        cashClosingPreviewSchema,
        { signal },
      ),
    enabled: accountId > 0,
  });

export const closeDay = (
  session: AuthSession,
  body: { accountId: number; date: string; counted: number; note?: string },
) => session.request('/admin/cash-closings', cashClosingSchema, { method: 'POST', body });

export const categoriesQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'expense-categories'],
    queryFn: ({ signal }) =>
      session.request('/admin/expense-categories', z.array(expenseCategorySchema), { signal }),
    staleTime: 5 * 60_000,
  });

export const expensesQuery = (session: AuthSession, p: Period, categoryId: number | null) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'expenses', p.from, p.to, categoryId ?? 0],
    queryFn: ({ signal }) =>
      session.request(
        `/admin/expenses?${range(p)}${categoryId ? `&categoryId=${String(categoryId)}` : ''}`,
        expenseListSchema,
        { signal },
      ),
    placeholderData: (prev) => prev,
  });

export const uploadReceipt = (session: AuthSession, file: Blob) =>
  session.request('/admin/expenses/receipt', z.object({ key: z.string() }), {
    method: 'POST',
    rawBody: file,
    timeoutMs: 60_000,
  });

export const createExpense = (
  session: AuthSession,
  body: {
    categoryId: number;
    accountId: number;
    amount: number;
    spentAt: string;
    note?: string;
    receiptKey?: string;
  },
) => session.request('/admin/expenses', null, { method: 'POST', body });

export const cancelExpense = (session: AuthSession, id: number, reason: string) =>
  session.request(`/admin/expenses/${String(id)}/cancel`, null, {
    method: 'POST',
    body: { reason },
  });

export const reconciliationQuery = (session: AuthSession, shopId: string | null, p: Period) =>
  queryOptions({
    queryKey: [...FINANCE_KEY, 'reconciliation', shopId ?? '', p.from, p.to],
    queryFn: ({ signal }) =>
      session.request(
        `/admin/shops/${shopId ?? ''}/reconciliation?${range(p)}`,
        reconciliationSchema,
        { signal },
      ),
    enabled: shopId !== null,
  });

/** Faylni (Excel/PDF) Bearer bilan yuklab, saqlashga beradi. */
export async function downloadFile(
  session: AuthSession,
  path: string,
  fileName: string,
): Promise<void> {
  const blob = await session.download(path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 30_000);
}

export const reportPath = (kind: FinanceReport, p: Period, format: 'pdf' | 'xlsx') =>
  `/admin/finance/reports/${kind}?${range(p)}&format=${format}`;

export const reconciliationPath = (shopId: string, p: Period, format: 'pdf' | 'xlsx') =>
  `/admin/shops/${shopId}/reconciliation?${range(p)}&format=${format}`;
