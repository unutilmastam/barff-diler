// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { anonymousRoutes, fakeUser, mockApi, signedInRoutes } from '@barff/core/test';
import { render, screen, within, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from './definition';

function start(path = '/') {
  window.history.replaceState(null, '', path);
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

describe('BARFF Ombor', () => {
  it('kirmagan — login sahifasi ilova nomi bilan', async () => {
    mockApi(anonymousRoutes());
    start();
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeTruthy();
    expect(screen.getAllByText('BARFF Ombor').length).toBeGreaterThan(0);
  });

  it('WAREHOUSE — menyu (pastki panel)', async () => {
    mockApi(signedInRoutes(fakeUser('WAREHOUSE')));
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
    expect(labels).toEqual(['Navbat', 'Yuborilganlar', 'Qarzlar', 'Qoldiq', 'Sozlamalar']);
  });

  it('boshqa rol (ADMIN) — kirish oynasi (B60)', async () => {
    mockApi(signedInRoutes(fakeUser('ADMIN')));
    start();
    // B60: alohida "boshqa ilova" oynasi yo'q — kirish oynasi.
    await waitFor(() => {
      expect(window.location.pathname).toBe('/login');
    });
    expect(screen.queryByText(/Bu ilova/)).toBeNull();
  });
});
