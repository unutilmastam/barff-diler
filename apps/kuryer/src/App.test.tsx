// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App';

afterEach(cleanup);

describe('App', () => {
  it('ilova nomini ko‘rsatadi', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('BARFF Kuryer');
  });
});
