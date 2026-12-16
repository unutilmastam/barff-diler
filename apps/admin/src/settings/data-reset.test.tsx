// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from '../definition';

/** B65: Tizim sozlamalari → Ma'lumotlar → "Hammasini noldan boshlash". */
describe('B65: to‘liq tozalash', () => {
  it('sonlarni ko‘rsatadi; NOLDAN yozilmasa yubormaydi; yozilsa POST', async () => {
    let summary = { orders: 12, payments: 5, shops: 30, users: 9, products: 14 };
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
    expect(screen.getByText(/9 ta xodim, 14 ta mahsulot/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Noldan boshlash' }));
    const dialog = await screen.findByRole('alertdialog');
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
      ).toEqual({ confirm: 'NOLDAN' });
    });
  });
});
