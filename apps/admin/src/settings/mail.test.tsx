// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type { MailSettings } from '@barff/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from '../definition';

/** B61: Tizim sozlamalari → Elektron pochta (SMTP). */
const off: MailSettings = {
  configured: false,
  canStore: true,
  host: null,
  port: null,
  secure: true,
  user: null,
  fromName: null,
  hasPassword: false,
};
const on: MailSettings = {
  ...off,
  configured: true,
  host: 'mail.barff.uz',
  port: 465,
  user: 'noreply@barff.uz',
  fromName: 'BARFF',
  hasPassword: true,
};

describe('B61: pochta sozlamasi', () => {
  it("sayt pochtasi tanlangan; parolsiz saqlab bo'lmaydi; saqlashda PUT; sinov xati", async () => {
    let current = off;
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN', { email: 'boss@example.com' })),
      'GET /admin/mail': () => json(current),
      'PUT /admin/mail': () => {
        current = on;
        return json(on);
      },
      'POST /admin/mail/test': () => json({ ok: true }),
    });
    window.history.replaceState(null, '', '/system-settings/mail');
    render(<BarffApp ctx={createBarffApp(definition, '/')} />);
    expect(await screen.findByText('Pochta ulanmagan')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Pochta manzili/), {
      target: { value: 'noreply@barff.uz' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Parolni kiriting')).toBeTruthy();
    expect(api.calls.some((c) => c.method === 'PUT')).toBe(false);

    fireEvent.change(screen.getByLabelText(/Pochta paroli/, { selector: 'input' }), {
      target: { value: 'maxfiy' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => {
      expect(api.calls.some((c) => c.method === 'PUT')).toBe(true);
    });
    expect(api.calls.find((c) => c.method === 'PUT')?.body).toEqual({
      host: 'mail.barff.uz',
      port: 465,
      secure: true,
      user: 'noreply@barff.uz',
      fromName: 'BARFF',
      password: 'maxfiy',
    });
    expect(await screen.findByText('Pochta ulangan')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Sinov xatini yuborish' }));
    await waitFor(() => {
      expect(api.calls.find((c) => c.path.endsWith('/admin/mail/test'))?.body).toEqual({
        to: 'boss@example.com',
      });
    });
  });
});
