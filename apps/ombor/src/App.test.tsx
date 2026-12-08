// @vitest-environment jsdom
import { UIProvider } from '@barff/ui';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { APP_NAME } from './config';

afterEach(cleanup);

describe('App', () => {
  it('ilova nomini ko‘rsatadi va packages/ui dan foydalanadi', () => {
    render(
      <UIProvider>
        <App />
      </UIProvider>,
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(APP_NAME);
    expect(screen.getByRole('img', { name: 'BARFF' }).tagName).toBe('IMG');
    expect(screen.getAllByRole('radio')).toHaveLength(3);
  });
});
