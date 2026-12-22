// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from '../definition';

/** B94: Tizim sozlamalari → Zaxira nusxalar. */
describe('B94: zaxira nusxalar', () => {
  it('ro‘yxat, hozir olish; tiklash — TIKLASH so‘zi va parolsiz yuborilmaydi', async () => {
    const items = [
      {
        name: 'barff-20261219-220000.sql.gz',
        bytes: 2_400_000,
        createdAt: '2026-12-19T22:00:00.000Z',
      },
      {
        name: 'barff-20261218-220000.sql.gz',
        bytes: 2_300_000,
        createdAt: '2026-12-18T22:00:00.000Z',
      },
    ];
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /admin/backups': () => json({ items, keep: 14, nextAutoAt: null, busy: null }),
      'POST /admin/backups': () =>
        json(
          { ...items[0], name: 'barff-20261220-080000.sql.gz', tables: 40, rows: 900, files: 12 },
          201,
        ),
      'POST /admin/backups/barff-20261218-220000.sql.gz/restore': () =>
        json({
          restored: 'barff-20261218-220000.sql.gz',
          safetyBackup: 'barff-20261220-080100.sql.gz',
          statements: 120,
          files: 12,
        }),
    });
    window.history.replaceState(null, '', '/system-settings/backup');
    render(<BarffApp ctx={createBarffApp(definition, '/')} />);
    const list = await screen.findByTestId('backup-list');
    expect(within(list).getByText(/tunda o'zi to'liq zaxira oladi.*2 kun saqlanadi/)).toBeTruthy();
    expect(within(list).getByText(/2\.3 MB/)).toBeTruthy();
    // Telefon/jsdom — papkaga avtomatik yozish yo'q, tushuntirish ko'rinadi.
    expect(await screen.findByText(/Google Chrome yoki Microsoft Edge/)).toBeTruthy();

    fireEvent.click(within(list).getByRole('button', { name: 'Hozir zaxira olish' }));
    await waitFor(() => {
      expect(api.calls.some((c) => c.path === '/admin/backups' && c.method === 'POST')).toBe(true);
    });

    fireEvent.click(
      within(list).getByRole('button', {
        name: /(19\D12\D2026|2026\D12\D19).*zaxirasidan tiklash/,
      }),
    );
    const dialog = await screen.findByRole('alertdialog');
    const confirm = () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Tiklash' }));
    };
    const restoreCalls = () => api.calls.filter((c) => c.path.endsWith('/restore'));
    confirm();
    await new Promise((r) => setTimeout(r, 50));
    expect(restoreCalls()).toHaveLength(0);
    fireEvent.change(within(dialog).getByLabelText(/TIKLASH/), { target: { value: 'tiklash' } });
    confirm();
    await new Promise((r) => setTimeout(r, 50));
    expect(restoreCalls()).toHaveLength(0);
    fireEvent.change(within(dialog).getByLabelText('Parolingiz'), { target: { value: 'sir123' } });
    confirm();
    await waitFor(() => {
      expect(restoreCalls()[0]?.body).toEqual({ confirm: 'TIKLASH', password: 'sir123' });
    });
  });
});
