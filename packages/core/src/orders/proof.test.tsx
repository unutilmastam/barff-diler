import { render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import { initI18n, pageMessagesReady } from '../i18n';
import { DeliveryProofCard } from './DeliveryProofCard';

/** B39: yuk rasmi va imzo — admin / agent buyurtma tafsilotida. */
describe('B39: DeliveryProofCard', () => {
  const i18n = initI18n('uz');
  beforeAll(async () => {
    await pageMessagesReady();
  });

  it('rasm, imzo va qabul qiluvchi', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <DeliveryProofCard
          proof={{
            photoUrl: '/api/v1/files/proofs/A.webp',
            signatureUrl: '/api/v1/files/signatures/B.png',
            receivedBy: 'MOCK Sotuvchi',
            at: '2026-12-14T10:00:00.000Z',
          }}
        />
      </I18nextProvider>,
    );
    expect(screen.getByRole('heading', { name: 'Yetkazish dalili' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Yuk rasmi' }).getAttribute('src')).toBe(
      '/api/v1/files/proofs/A.webp',
    );
    expect(screen.getByRole('link', { name: 'Imzo' }).getAttribute('href')).toBe(
      '/api/v1/files/signatures/B.png',
    );
    expect(screen.getByText('MOCK Sotuvchi')).toBeTruthy();
  });

  it("dalil yo'q — hech narsa chizilmaydi", () => {
    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <DeliveryProofCard proof={null} />
      </I18nextProvider>,
    );
    expect(container.innerHTML).toBe('');
  });
});
