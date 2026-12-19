// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from '../definition';

/** B65/B92: Tizim sozlamalari → Ma'lumotlar → "Hammasini noldan boshlash" (nima qolishini tanlash). */
describe('B65: to‘liq tozalash', () => {
  it('tanlov: standart — xodim va mahsulot; magazin qo‘shiladi, xodim olinadi; NOLDAN bilan POST', async () => {
    let summary = {
      orders: 12,
      payments: 5,
      shops: 30,
      users: 9,
      products: 14,
      chat: 3,
      stock: 7,
    };
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /admin/mock-data': () =>
        json({
          orders: 12,
          payments: 5,
          mockShops: 0,
          mockProducts: 0,
          mockUsers: 0,
          realShops: 30,
          realProducts: 14,
        }),
      'GET /admin/data-reset': () => json(summary),
      'POST /admin/data-reset': () => {
        summary = { ...summary, orders: 0, payments: 0, shops: 0 };
        return json({
          backupFile: '/backup/barff-2026.sql.gz',
          deleted: { orders: 12, payments: 5, shops: 30 },
        });
      },
    });
    window.history.replaceState(null, '', '/system-settings/data');
    render(<BarffApp ctx={createBarffApp(definition, '/')} />);
    expect(await screen.findByText('Hammasini noldan boshlash')).toBeTruthy();
    const card = screen.getByTestId('reset-card');
    const sw = (name: string) => within(card).getByRole('switch', { name });
    expect(sw('Xodimlar').getAttribute('aria-checked')).toBe('true');
    expect(sw('Mahsulotlar').getAttribute('aria-checked')).toBe('true');
    expect(sw('Magazinlar (mijozlar)').getAttribute('aria-checked')).toBe('false');
    expect(within(card).getByText(/9 ta · qoladi/)).toBeTruthy();
    expect(within(card).getByText(/30 ta · o‘chadi|30 ta · o'chadi/)).toBeTruthy();
    // Magazinlar qolsin, xodimlar o'chsin.
    fireEvent.click(sw('Magazinlar (mijozlar)'));
    fireEvent.click(sw('Xodimlar'));
    expect(sw('Magazinlar (mijozlar)').getAttribute('aria-checked')).toBe('true');
    // Mahsulot o'chsa — qoldiqni qoldirib bo'lmaydi.
    fireEvent.click(sw('Mahsulotlar'));
    expect((sw("Ombor qoldig'i") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(sw('Mahsulotlar'));

    fireEvent.click(screen.getByRole('button', { name: 'Noldan boshlash' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/xodimlar/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Noldan boshlash' }));
    await new Promise((r) => setTimeout(r, 50));
    expect(api.calls.some((c) => c.path === '/admin/data-reset' && c.method === 'POST')).toBe(
      false,
    );

    fireEvent.change(within(dialog).getByLabelText(/NOLDAN/), { target: { value: 'noldan' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Noldan boshlash' }));
    await waitFor(() => {
      expect(
        api.calls.find((c) => c.path === '/admin/data-reset' && c.method === 'POST')?.body,
      ).toEqual({ confirm: 'NOLDAN', keep: ['products', 'shops'] });
    });
  });
});
