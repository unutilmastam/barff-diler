import { initI18n } from '@barff/core';
import { apiError, json, mockApi } from '@barff/core/test';
import { UIProvider } from '@barff/ui';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it } from 'vitest';
import { ApplyPage } from './ApplyPage';

function setup() {
  render(
    <I18nextProvider i18n={initI18n('uz')}>
      <UIProvider>
        <ApplyPage />
      </UIProvider>
    </I18nextProvider>,
  );
  return userEvent.setup();
}

async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/Kompaniya/), 'MOCK Savdo');
  await user.type(screen.getByLabelText(/Ismingiz/), 'Ali');
  await user.type(screen.getByLabelText(/Telefon/), '901234567');
  await user.click(screen.getByRole('combobox', { name: /Viloyat/ }));
  await user.click(await screen.findByRole('option', { name: 'Surxondaryo' }));
  await user.type(screen.getByLabelText(/Tuman/), 'Denov');
}

describe('Portal /apply', () => {
  it('bo‘sh forma — xatolar, so‘rov yuborilmaydi', async () => {
    const { calls } = mockApi({});
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Ariza yuborish' }));
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(2);
    expect(calls).toHaveLength(0);
  });

  it('to‘ldirilgan forma yuboriladi → muvaffaqiyat', async () => {
    const { calls } = mockApi({ 'POST /public/dealer-application': () => json({ ok: true }, 201) });
    const user = setup();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Ariza yuborish' }));
    expect(await screen.findByText('Arizangiz qabul qilindi')).toBeTruthy();
    expect(calls[0]?.body).toMatchObject({
      companyName: 'MOCK Savdo',
      phone: '+998901234567',
      region: 'Surxondaryo',
      district: 'Denov',
    });
  });

  it('server xatosi — xabar ko‘rsatiladi', async () => {
    mockApi({ 'POST /public/dealer-application': () => apiError(429, 'RATE_LIMITED') });
    const user = setup();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Ariza yuborish' }));
    expect((await screen.findByRole('alert')).textContent).toContain("Juda ko'p");
  });
});
