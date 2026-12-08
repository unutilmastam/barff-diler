// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { anonymousRoutes, fakeUser, mockApi, signedInRoutes } from '@barff/core/test';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from './definition';

function start(path = '/') {
  window.history.replaceState(null, '', path);
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

describe('SMY Control', () => {
  it('kirmagan — login sahifasi ilova nomi va to‘liq SMY logotipi bilan', async () => {
    mockApi(anonymousRoutes());
    start();
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeTruthy();
    expect(screen.getAllByText('SMY Control').length).toBeGreaterThan(0);
    const mark = document.querySelector('[data-smy-mark]');
    expect(mark?.getAttribute('data-smy-mark')).toBe('full');
    expect(mark?.textContent).toBe('SMY TECHNOLOGY');
  });

  it('VENDOR — menyu: Obuna · Sozlamalar', async () => {
    mockApi(signedInRoutes(fakeUser('VENDOR')));
    start();
    const nav = await screen.findByRole('navigation', { name: 'Asosiy menyu' });
    const labels = within(nav)
      .getAllByRole('link')
      .map((el) => el.textContent);
    expect(labels).toEqual(['Obuna', 'Sozlamalar']);
  });

  it.each(['ADMIN', 'AGENT', 'OWNER'] as const)(
    'boshqa rol (%s) — SMY ilovasiga kira olmaydi',
    async (role) => {
      mockApi(signedInRoutes(fakeUser(role)));
      start();
      expect(await screen.findByRole('heading', { name: /Bu ilova/ })).toBeTruthy();
    },
  );
});
