// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type { StaffDirectory } from '@barff/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from './definition';

const dir: StaffDirectory = {
  items: [
    {
      id: '01STAFF000000000000000000A',
      name: 'MOCK Omborchi Dilshod',
      role: 'WAREHOUSE',
      avatarUrl: '/api/v1/files/avatars/01AVATAR00000000000000000A.webp',
      phone: '+998901112202',
      vehicle: null,
    },
    {
      id: '01STAFF000000000000000000B',
      name: 'MOCK Agent Jasur',
      role: 'AGENT',
      avatarUrl: null,
      phone: '+998901112201',
      vehicle: null,
    },
    {
      id: '01STAFF000000000000000000C',
      name: 'MOCK Kuryer Sardor',
      role: 'COURIER',
      avatarUrl: null,
      phone: null,
      vehicle: '01 A 123 EA',
    },
  ],
};

describe('B53: Sozlamalar → Xodimlar', () => {
  it('hamkasblar rol bo‘yicha, rasm/raqam/qo‘ng‘iroq bilan; qidiruv', async () => {
    mockApi({
      ...signedInRoutes(fakeUser('COURIER')),
      'GET /staff/directory': () => json(dir),
    });
    window.history.replaceState(null, '', '/settings');
    render(<BarffApp ctx={createBarffApp(definition, '/')} />);
    fireEvent.click(await screen.findByRole('button', { name: /Hamkasblar/ }));
    const d = within(await screen.findByRole('dialog'));
    expect(await d.findByRole('region', { name: 'Omborchi' })).toBeTruthy();
    expect(d.getByRole('region', { name: 'Agent' })).toBeTruthy();
    expect(d.getByRole('img', { name: '01 A 123 EA' })).toBeTruthy();
    expect(
      d.getByRole('link', { name: /MOCK Omborchi Dilshodga qo'ng'iroq/ }).getAttribute('href'),
    ).toBe('tel:+998901112202');
    fireEvent.change(d.getByRole('searchbox', { name: 'Ism yoki telefon' }), {
      target: { value: 'jasur' },
    });
    expect(d.queryByText('MOCK Omborchi Dilshod')).toBeNull();
    expect(d.getByText('MOCK Agent Jasur')).toBeTruthy();
  });
});
