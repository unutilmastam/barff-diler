// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { anonymousRoutes, fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from './definition';

function start(path = '/') {
  window.history.replaceState(null, '', path);
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

describe('BARFF Admin', () => {
  it('kirmagan — login sahifasi ilova nomi bilan', async () => {
    mockApi(anonymousRoutes());
    start();
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeTruthy();
    expect(screen.getAllByText('BARFF Admin').length).toBeGreaterThan(0);
  });

  it('ADMIN — menyu (pastki panel)', async () => {
    mockApi(signedInRoutes(fakeUser('ADMIN')));
    start();
    const nav = await screen.findByRole('navigation', { name: 'Asosiy menyu' });
    const labels = within(nav)
      .getAllByRole('link')
      .map((el) => el.textContent)
      .concat(
        within(nav)
          .queryAllByRole('button')
          .map((el) => el.textContent),
      );
    expect(labels).toEqual(['Bosh sahifa', 'Buyurtmalar', 'Yetkazish', 'Ombor', "Ko'proq"]);
  });

  it('boshqa rol (AGENT) — "Bu ilova ... uchun"', async () => {
    mockApi(signedInRoutes(fakeUser('AGENT')));
    start();
    expect(await screen.findByRole('heading', { name: /Bu ilova/ })).toBeTruthy();
  });

  it('VENDOR (SMY) — admin ilovasiga kira olmaydi', async () => {
    mockApi(signedInRoutes(fakeUser('VENDOR')));
    start();
    expect(await screen.findByRole('heading', { name: /Bu ilova/ })).toBeTruthy();
  });

  it('Obuna sahifasi: holat, aloqa, to‘lovlar (faqat ko‘rish)', async () => {
    mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /license/status': () =>
        json({
          state: 'ACTIVE',
          reason: 'PAID',
          paidUntil: '2027-01-31T18:59:59.000Z',
          daysLeft: 20,
          graceEndsAt: '2027-02-03T18:59:59.000Z',
          graceDaysLeft: null,
          fee: { monthlyFee: 1_500_000, plan: 'Standart (MOCK)' },
          recentPayments: [],
        }),
      'GET /license/payments': () =>
        json({
          items: [
            {
              id: '01PAY000000000000000000000',
              amount: 1_500_000,
              months: 1,
              method: 'TRANSFER',
              paidAt: '2026-12-01T07:00:00.000Z',
              periodFrom: '2027-01-01',
              periodTo: '2027-01-31',
              note: null,
              createdAt: '2026-12-01T07:00:00.000Z',
            },
          ],
        }),
    });
    start('/subscription');
    expect(await screen.findByText('31.01.2027 gacha')).toBeTruthy();
    expect(screen.getByText('Faol')).toBeTruthy();
    expect(await screen.findByText(/01\.01\.2027 – 31\.01\.2027/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Kvitansiya/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /\+998917111911/ }).getAttribute('href')).toBe(
      'tel:+998917111911',
    );
    expect(screen.queryByRole('button', { name: /Uzaytirish/ })).toBeNull();
  });
});
