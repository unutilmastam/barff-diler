// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type { ShortageReport, StockRow } from '@barff/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from './definition';

const P = '01PROD0000000000000000000B';

const row: StockRow = {
  productId: P,
  name: { uz: 'MOCK Olma', ru: 'MOCK Яблоко' },
  imageUrl: '/b.webp',
  flavor: 'olma',
  volumeMl: 1000,
  measureUnit: 'ml',
  packSize: 12,
  isActive: true,
  onHand: 24,
  reserved: 0,
  available: 24,
  minLevel: 12,
  location: 'B-01',
  low: false,
};

const report: ShortageReport = {
  id: '01SHORT000000000000000000A',
  items: [{ productId: P, name: 'MOCK Olma', qtyPacks: 3 }],
  note: 'MOCK yashik shikastlangan',
  status: 'NEW',
  createdByName: 'MOCK Omborchi',
  createdAt: '2026-12-14T06:00:00.000Z',
  seenByName: null,
  seenAt: null,
};

function start() {
  window.history.replaceState(null, '', '/stock');
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

describe('B52: kamomad xabari', () => {
  it('omborchi mahsulot va izoh bilan adminga yuboradi', async () => {
    const { calls } = mockApi({
      ...signedInRoutes(fakeUser('WAREHOUSE')),
      'GET /stock': () => json({ items: [row] }),
      'GET /warehouse/shortage-reports?limit=30': () =>
        json({ items: [], total: 0, page: 1, unseen: 0 }),
      'POST /warehouse/shortage-reports': () => json(report, 201),
    });
    start();
    fireEvent.click(await screen.findByRole('button', { name: 'Kamomad' }));
    const dialog = await screen.findByRole('dialog');
    const d = within(dialog);
    expect(await d.findByText("Hali xabar yo'q")).toBeTruthy();
    fireEvent.click(d.getByRole('button', { name: 'Yangi xabar' }));
    fireEvent.change(d.getByRole('searchbox', { name: 'Mahsulot qidirish' }), {
      target: { value: 'olma' },
    });
    fireEvent.click(await d.findByRole('button', { name: 'MOCK Olma' }));
    fireEvent.change(d.getByRole('spinbutton', { name: 'MOCK Olma — necha blok' }), {
      target: { value: '3' },
    });
    fireEvent.change(d.getByLabelText('Izoh'), {
      target: { value: 'MOCK yashik shikastlangan' },
    });
    fireEvent.click(d.getByRole('button', { name: 'Adminga yuborish' }));
    await waitFor(() => {
      expect(calls.find((c) => c.path === '/warehouse/shortage-reports')?.body).toEqual({
        items: [{ productId: P, qtyPacks: 3 }],
        note: 'MOCK yashik shikastlangan',
      });
    });
  });

  it('ombor ilovasida "Ko‘rildi" tugmasi yo‘q (faqat admin/menejer)', async () => {
    mockApi({
      ...signedInRoutes(fakeUser('WAREHOUSE')),
      'GET /stock': () => json({ items: [row] }),
      'GET /warehouse/shortage-reports?limit=30': () =>
        json({ items: [report], total: 1, page: 1, unseen: 1 }),
    });
    start();
    fireEvent.click(await screen.findByRole('button', { name: 'Kamomad' }));
    const d = within(await screen.findByRole('dialog'));
    expect(await d.findByText('MOCK yashik shikastlangan')).toBeTruthy();
    expect(d.getByText('3 blok')).toBeTruthy();
    expect(d.queryByRole('button', { name: "Ko'rildi deb belgilash" })).toBeNull();
  });
});
