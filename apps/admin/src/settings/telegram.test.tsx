// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type { TelegramStatus } from '@barff/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from '../definition';

function status(over: Partial<TelegramStatus> = {}): TelegramStatus {
  return {
    status: 'DISCONNECTED',
    configured: true,
    bot: null,
    tokenLast4: null,
    lastError: null,
    lastUpdateAt: null,
    connectedAt: null,
    groups: [],
    linkedUsers: 0,
    outbox: { pending: 0, failed24h: 0, sent24h: 0 },
    routes: [],
    ...over,
  };
}

const CONNECTED = status({
  status: 'CONNECTED',
  bot: { id: 1, username: 'barff_test_bot', name: 'BARFF MOCK' },
  tokenLast4: 'wxyz',
  connectedAt: '2026-12-01T05:00:00.000Z',
  linkedUsers: 4,
  outbox: { pending: 1, failed24h: 0, sent24h: 12 },
  routes: [{ event: 'ORDER_NEW', purpose: 'ADMINS', enabled: true }],
});

function start() {
  window.history.replaceState(null, '', '/system-settings/telegram');
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

const base = () => ({
  ...signedInRoutes(fakeUser('ADMIN')),
  'GET /notifications?limit=1': () => json({ items: [], unread: 0 }),
});

describe('Admin → Telegram bot (B16)', () => {
  it('ulanmagan: qadamlar va token formasi; token PUT bilan yuboriladi', async () => {
    const api = mockApi({
      ...base(),
      'GET /admin/telegram': () => json(status()),
      'PUT /admin/telegram/token': () => json(CONNECTED),
    });
    start();
    expect(await screen.findByText('Botni ulash')).toBeTruthy();
    const input = screen.getByLabelText('Bot tokeni');
    expect(input.getAttribute('type')).toBe('password');
    fireEvent.change(input, { target: { value: '123456789:AAAbbbCCCdddEEEfffGGGhhhIIIjjjKKKl' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ulash' }));
    expect(await screen.findByText('BARFF MOCK')).toBeTruthy();
    expect(api.calls.find((c) => c.method === 'PUT')?.body).toEqual({
      token: '123456789:AAAbbbCCCdddEEEfffGGGhhhIIIjjjKKKl',
    });
    expect(screen.getByText(/token …wxyz/)).toBeTruthy();
  });

  it('kalit sozlanmagan bo‘lsa — ogohlantirish, forma yo‘q', async () => {
    mockApi({ ...base(), 'GET /admin/telegram': () => json(status({ configured: false })) });
    start();
    expect(await screen.findByText(/SETTINGS_ENCRYPTION_KEY/)).toBeTruthy();
    expect(screen.queryByLabelText('Bot tokeni')).toBeNull();
  });

  it('ulangan: guruh kodi olinadi va /ulash buyrug‘i ko‘rsatiladi', async () => {
    const api = mockApi({
      ...base(),
      'GET /admin/telegram': () => json(CONNECTED),
      'POST /admin/telegram/group-code': () =>
        json({
          code: 'BRF-K7QZ',
          purpose: 'WAREHOUSE',
          expiresAt: '2026-12-01T06:00:00.000Z',
          botUsername: 'barff_test_bot',
        }),
    });
    start();
    expect(await screen.findByText('Ishlayapti')).toBeTruthy();
    const linkButtons = screen.getAllByRole('button', { name: 'Ulash' });
    // CHAT_PURPOSES tartibi: ADMINS, WAREHOUSE, COURIERS, FINANCE
    const warehouse = linkButtons[1];
    if (!warehouse) throw new Error('tugma yo‘q');
    fireEvent.click(warehouse);
    expect(await screen.findByText('/ulash BRF-K7QZ')).toBeTruthy();
    await waitFor(() => {
      expect(api.calls.find((c) => c.path === '/admin/telegram/group-code')?.body).toEqual({
        purpose: 'WAREHOUSE',
      });
    });
  });

  it('B27: rol kalitlari — yaratish, ko‘rsatish; ulangan hodim ogohlantirishi; matritsa saqlanadi', async () => {
    const api = mockApi({
      ...base(),
      'GET /admin/telegram': () => json(CONNECTED),
      'GET /admin/telegram/keys': () =>
        json([
          { role: 'ADMIN', key: null, rotatedAt: null },
          { role: 'AGENT', key: null, rotatedAt: null },
          { role: 'WAREHOUSE', key: null, rotatedAt: null },
          { role: 'COURIER', key: 'K7QZ-M9XP-4TAB', rotatedAt: '2026-12-01T05:00:00.000Z' },
        ]),
      'POST /admin/telegram/keys/ADMIN': () =>
        json({ role: 'ADMIN', key: 'ADMN-2345-6789', rotatedAt: '2026-12-02T05:00:00.000Z' }),
      'GET /admin/telegram/users': () =>
        json([
          {
            id: 'u1',
            fullName: 'MOCK Kuryer',
            role: 'COURIER',
            username: 'kuryer1',
            phone: '+998900000099',
            linkedPhone: '+998900000004',
            phoneChanged: true,
            linkedAt: '2026-12-01T05:00:00.000Z',
          },
        ]),
      'GET /admin/telegram/personal-routes': () =>
        json([
          { event: 'COURIER_ASSIGNED', target: 'AGENT', enabled: true },
          { event: 'COURIER_ASSIGNED', target: 'COURIER', enabled: true },
        ]),
      'PUT /admin/telegram/personal-routes': () =>
        json([
          { event: 'COURIER_ASSIGNED', target: 'AGENT', enabled: true },
          { event: 'COURIER_ASSIGNED', target: 'COURIER', enabled: false },
        ]),
    });
    start();
    expect(await screen.findByText('Hodim kalitlari')).toBeTruthy();
    // Kalit yashirin, ko'rsatish tugmasi bilan ochiladi.
    expect(await screen.findByText('••••-••••-••••')).toBeTruthy();
    expect(screen.queryByText('K7QZ-M9XP-4TAB')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Kalitni ko‘rsatish' }));
    expect(screen.getByText('K7QZ-M9XP-4TAB')).toBeTruthy();

    const [createAdmin] = screen.getAllByRole('button', { name: 'Yaratish' });
    if (!createAdmin) throw new Error('tugma yo‘q');
    fireEvent.click(createAdmin);
    expect(await screen.findByText('ADMN-2345-6789')).toBeTruthy();

    expect(await screen.findByText('MOCK Kuryer')).toBeTruthy();
    expect(screen.getByText('Ilovadagi raqam o‘zgargan — qayta ulash kerak')).toBeTruthy();

    const toggle = await screen.findByRole('switch', { name: 'Kuryer biriktirildi — Kuryer' });
    fireEvent.click(toggle);
    const saveButtons = screen.getAllByRole('button', { name: 'Saqlash' });
    const enabled = saveButtons.find((b) => !b.hasAttribute('disabled'));
    if (!enabled) throw new Error('saqlash yo‘q');
    fireEvent.click(enabled);
    await waitFor(() => {
      expect(
        api.calls.find((c) => c.path === '/admin/telegram/personal-routes' && c.method === 'PUT')
          ?.body,
      ).toEqual({
        routes: [
          { event: 'COURIER_ASSIGNED', target: 'AGENT', enabled: true },
          { event: 'COURIER_ASSIGNED', target: 'COURIER', enabled: false },
        ],
      });
    });
  });
});
