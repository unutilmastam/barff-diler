// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type { ShortageReport, StockRow } from '@barff/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from '../definition';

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
  window.history.replaceState(null, '', '/warehouse');
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

describe('B52: admin — kamomad xabarlari', () => {
  it('yangi xabarlar soni tugmada; "Ko‘rildi" — POST seen', async () => {
    const { calls } = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /stock': () => json({ items: [row] }),
      'GET /warehouse/shortage-reports?limit=30': () =>
        json({ items: [report], total: 1, page: 1, unseen: 1 }),
      [`POST /warehouse/shortage-reports/${report.id}/seen`]: () =>
        json({ ...report, status: 'SEEN', seenByName: 'MOCK Admin', seenAt: report.createdAt }),
    });
    start();
    fireEvent.click(await screen.findByRole('button', { name: /Kamomad \(1 ta yangi\)/ }));
    const d = within(await screen.findByRole('dialog'));
    fireEvent.click(await d.findByRole('button', { name: "Ko'rildi deb belgilash" }));
    await waitFor(() => {
      expect(calls.some((c) => c.path === `/warehouse/shortage-reports/${report.id}/seen`)).toBe(
        true,
      );
    });
  });
});
