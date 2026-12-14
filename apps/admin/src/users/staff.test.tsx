// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { apiError, fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type { StaffUser } from '@barff/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from '../definition';

function staff(n: number, over: Partial<StaffUser> = {}): StaffUser {
  return {
    id: `01STAFF000000000000000000${String(n)}`,
    role: 'AGENT',
    fullName: `MOCK Agent ${String(n)}`,
    phone: `+99890111220${String(n)}`,
    login: null,
    avatarUrl: null,
    vehicle: null,
    courierStatus: null,
    isActive: true,
    mustChangePassword: false,
    accessCodeSetAt: null,
    lastSeenAt: null,
    createdAt: '2026-12-01T05:00:00.000Z',
    ...over,
  };
}

function start() {
  window.history.replaceState(null, '', '/users');
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

describe('Admin → Xodimlar', () => {
  it("yangi agent qo'shish: admin parol beradi → kirish ma'lumotlari ko'rsatiladi", async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /admin/users': () => json({ items: [] }),
      'POST /admin/users': () => json(staff(7, { fullName: 'MOCK Agent Yangi' }), 201),
    });
    start();
    expect(await screen.findByText("Hali xodim yo'q")).toBeTruthy();
    const [addBtn] = screen.getAllByRole('button', { name: "Xodim qo'shish" });
    if (!addBtn) throw new Error('tugma yo‘q');
    fireEvent.click(addBtn);

    fireEvent.change(await screen.findByLabelText('F.I.Sh.'), {
      target: { value: 'MOCK Agent Yangi' },
    });
    fireEvent.change(screen.getByLabelText('Telefon'), { target: { value: '901112207' } });
    const pw = screen.getByLabelText('Parol');
    fireEvent.change(pw, { target: { value: 'Sirli-parol-1' } });
    fireEvent.click(screen.getByRole('button', { name: "Qo'shish" }));

    await waitFor(() => {
      expect(api.calls.some((c) => c.method === 'POST' && c.path === '/admin/users')).toBe(true);
    });
    const post = api.calls.find((c) => c.method === 'POST' && c.path === '/admin/users');
    expect(post?.body).toEqual({
      role: 'AGENT',
      fullName: 'MOCK Agent Yangi',
      phone: '+998 90 111 22 07',
      password: 'Sirli-parol-1',
      mustChangePassword: false,
    });
    const dialog = await screen.findByRole('dialog', { name: 'Kirish maʼlumotlari' });
    expect(within(dialog).getByText('Sirli-parol-1')).toBeTruthy();
    expect(within(dialog).getByText(/\/diler\/$/)).toBeTruthy();
  });

  it("validatsiya: qisqa parol va noto'g'ri telefon — so'rov ketmaydi", async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /admin/users': () => json({ items: [staff(1)] }),
    });
    start();
    await screen.findByText('MOCK Agent 1');
    fireEvent.click(screen.getByRole('button', { name: "Xodim qo'shish" }));
    fireEvent.change(await screen.findByLabelText('F.I.Sh.'), { target: { value: 'MOCK Ali' } });
    fireEvent.change(screen.getByLabelText('Telefon'), { target: { value: '9011' } });
    fireEvent.change(screen.getByLabelText('Parol'), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: "Qo'shish" }));
    expect(await screen.findByText("Telefon raqami noto'g'ri")).toBeTruthy();
    expect(screen.getByText("Parol kamida 8 belgidan iborat bo'lsin")).toBeTruthy();
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/admin/users')).toBe(false);
  });

  it("telefonsiz xodim: faqat login → kirish ma'lumotlarida login ko'rinadi", async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /admin/users': () => json({ items: [staff(1)] }),
      'POST /admin/users': () =>
        json(
          staff(8, { role: 'COURIER', fullName: 'MOCK Kuryer', phone: null, login: 'kuryer8' }),
          201,
        ),
    });
    start();
    await screen.findByText('MOCK Agent 1');
    fireEvent.click(screen.getByRole('button', { name: "Xodim qo'shish" }));
    fireEvent.change(await screen.findByLabelText('F.I.Sh.'), { target: { value: 'MOCK Kuryer' } });
    fireEvent.change(screen.getByLabelText('Parol'), { target: { value: 'Kuryer-888' } });
    // Ikkalasi ham bo'sh — xato, so'rov ketmaydi
    fireEvent.click(screen.getByRole('button', { name: "Qo'shish" }));
    expect(await screen.findByText('Telefon yoki logindan kamida bittasini kiriting')).toBeTruthy();
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/admin/users')).toBe(false);

    fireEvent.change(screen.getByLabelText('Login'), { target: { value: 'Kuryer8' } });
    fireEvent.click(screen.getByRole('button', { name: "Qo'shish" }));
    const dialog = await screen.findByRole('dialog', { name: 'Kirish maʼlumotlari' });
    const post = api.calls.find((c) => c.method === 'POST' && c.path === '/admin/users');
    expect(post?.body).toMatchObject({ login: 'kuryer8', password: 'Kuryer-888' });
    expect(post?.body).not.toHaveProperty('phone');
    expect(within(dialog).getByText('kuryer8')).toBeTruthy();
  });

  it('bloklash (tasdiq bilan) va yangi parol', async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /admin/users': () =>
        json({ items: [staff(1), staff(2, { role: 'COURIER', fullName: 'MOCK Kuryer 2' })] }),
      [`PATCH /admin/users/${staff(1).id}`]: () => json(staff(1, { isActive: false })),
      [`POST /admin/users/${staff(2).id}/password`]: () =>
        json(staff(2, { role: 'COURIER', fullName: 'MOCK Kuryer 2' })),
    });
    start();
    fireEvent.click(await screen.findByRole('button', { name: 'MOCK Agent 1 ni bloklash' }));
    const confirm = await screen.findByRole('alertdialog');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Bloklash' }));
    await waitFor(() => {
      expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ isActive: false });
    });
    expect(await screen.findByText('MOCK Agent 1 bloklandi')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'MOCK Kuryer 2 uchun yangi parol' }));
    fireEvent.change(await screen.findByLabelText('Parol'), { target: { value: 'Yangi-parol-2' } });
    fireEvent.click(screen.getByRole('button', { name: "Parolni o'rnatish" }));
    const dialog = await screen.findByRole('dialog', { name: 'Kirish maʼlumotlari' });
    expect(within(dialog).getByText('Yangi-parol-2')).toBeTruthy();
    expect(within(dialog).getByText(/\/kuryer\/$/)).toBeTruthy();
  });

  it('xato holati: qayta urinish tugmasi', async () => {
    mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /admin/users': () => apiError(500, 'INTERNAL', 'x'),
    });
    start();
    expect(await screen.findByText("Xodimlar ro'yxatini yuklab bo'lmadi")).toBeTruthy();
    expect(screen.getByRole('button', { name: /Qayta urinish/ })).toBeTruthy();
  });

  it("tahrirda o'chirish (tasdiq bilan) va rasm ko'rsatiladi", async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /admin/users': () =>
        json({ items: [staff(1, { avatarUrl: '/api/v1/files/avatars/x.webp' }), staff(2)] }),
      [`DELETE /admin/users/${staff(1).id}`]: () => new Response(null, { status: 204 }),
    });
    start();
    fireEvent.click(await screen.findByRole('button', { name: 'MOCK Agent 1 — tahrirlash' }));
    expect(await screen.findByRole('button', { name: 'Rasmni almashtirish' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xodimni o‘chirish' }));
    const confirm = await screen.findByRole('alertdialog');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Xodimni o‘chirish' }));
    await waitFor(() => {
      expect(api.calls.some((c) => c.method === 'DELETE')).toBe(true);
    });
    expect(await screen.findByText('MOCK Agent 1 o‘chirildi')).toBeTruthy();
  });

  it('B25: maxfiy kod (avtomatik) — bir marta ko‘rinadi; murojaatni blokdan ochish', async () => {
    const device = {
      id: '01DEVICE000000000000000001',
      app: 'diler',
      status: 'BLOCKED',
      failedAttempts: 3,
      user: null,
      userAgent: 'Mozilla/5.0 (iPhone)',
      ip: '1.2.3.4',
      appeal: {
        fullName: 'Jasur',
        phone: '+998901112201',
        note: 'Adashdim',
        at: '2026-12-14T05:00:00.000Z',
      },
      blockedAt: '2026-12-14T04:59:00.000Z',
      unlockedAt: null,
      lastUsedAt: null,
      createdAt: '2026-12-14T04:50:00.000Z',
    };
    let unblocked = false;
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /admin/users': () => json({ items: [staff(1)] }),
      'GET /admin/devices?filter=blocked': () =>
        json(unblocked ? { items: [], blockedCount: 0 } : { items: [device], blockedCount: 1 }),
      [`POST /admin/users/${staff(1).id}/access-code`]: () =>
        json({ code: '40719', setAt: '2026-12-14T05:00:00.000Z' }),
      [`POST /admin/devices/${device.id}/unblock`]: () => {
        unblocked = true;
        return json({ ok: true });
      },
    });
    start();
    await screen.findByText('MOCK Agent 1');
    expect(screen.getByText("Kod yo'q")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'MOCK Agent 1 uchun maxfiy kod' }));
    const dialog = await screen.findByRole('dialog', { name: 'Maxfiy kod: MOCK Agent 1' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kod berish' }));
    expect(await within(dialog).findByText('40719')).toBeTruthy();
    expect(api.calls.find((c) => c.path.endsWith('/access-code'))?.body).toEqual({});
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tayyor' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Murojaatlar: 1' }));
    const sheet = await screen.findByRole('dialog', { name: 'Murojaatlar' });
    expect(await within(sheet).findByText('Jasur')).toBeTruthy();
    expect(within(sheet).getByText(/Adashdim/)).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Blokdan ochish' }));
    await waitFor(() => {
      expect(unblocked).toBe(true);
    });
  });
});
