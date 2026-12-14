// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import { CHAT_PURPOSES, NOTIFICATION_EVENTS } from '@barff/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from '../definition';

/** B36: Telegram sozlamalari — telefonbop kalitlar (jadval o'rniga), saqlash ishlaydi. */
const status = {
  status: 'CONNECTED',
  configured: true,
  bot: { id: 1, username: 'barff_test_bot', name: 'BARFF bot' },
  tokenLast4: 'AbCd',
  lastError: null,
  lastUpdateAt: null,
  connectedAt: null,
  groups: [],
  linkedUsers: 0,
  outbox: { pending: 0, failed24h: 0, sent24h: 0 },
  routes: NOTIFICATION_EVENTS.flatMap((event) =>
    CHAT_PURPOSES.map((purpose) => ({ event, purpose, enabled: purpose === 'ADMINS' })),
  ),
};

describe('B36: Telegram sozlamalari', () => {
  it('guruh tanlanadi, kalit bosiladi, saqlashda PUT yuboriladi; jadval yo‘q', async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /admin/telegram': () => json(status),
      'GET /admin/telegram/keys': () => json([]),
      'GET /admin/telegram/users': () => json([]),
      'GET /admin/telegram/personal-routes': () => json([]),
      'PUT /admin/telegram/routes': () => json(status.routes),
    });
    window.history.replaceState(null, '', '/system-settings/telegram');
    render(<BarffApp ctx={createBarffApp(definition, '/')} />);
    const group = await screen.findByRole('radiogroup', { name: 'Qaysi xabar qaysi guruhga' });
    expect(document.querySelector('table')).toBeNull();
    fireEvent.click(within(group).getByRole('radio', { name: 'Ombor' }));
    const sw = screen.getByRole('switch', { name: 'Tayyor — Ombor' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw);
    expect(sw.getAttribute('aria-checked')).toBe('true');
    const saves = screen.getAllByRole('button', { name: 'Saqlash' });
    const last = saves.at(-1);
    if (last) fireEvent.click(last);
    await waitFor(() => {
      expect(api.calls.some((c) => c.method === 'PUT' && c.path.endsWith('/telegram/routes'))).toBe(
        true,
      );
    });
    const body = api.calls.find((c) => c.method === 'PUT')?.body as {
      routes: { event: string; purpose: string; enabled: boolean }[];
    };
    expect(body.routes).toContainEqual({
      event: 'ORDER_READY',
      purpose: 'WAREHOUSE',
      enabled: true,
    });
  });
});
