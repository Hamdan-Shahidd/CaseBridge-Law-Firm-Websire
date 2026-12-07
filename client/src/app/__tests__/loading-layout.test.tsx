/** Room kept while a page loads, so that nothing jumps when its content arrives (Lighthouse). */
import { screen } from '@testing-library/react';
import { http } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

/** An answer that never comes, so the page stays loading. */
const silent = (url: string) => http.get(url, () => new Promise<never>(() => {}));

describe('while loading', () => {
  it('keeps a signed-in page a screen high, which holds the footer out of sight', async () => {
    renderApp('/app', { user: makeUser('staff') });

    expect(await screen.findByRole('main')).toHaveClass('min-h-dvh');
  });

  it('leaves short public pages as they are', async () => {
    renderApp('/about', { user: null });

    expect(await screen.findByRole('main')).not.toHaveClass('min-h-dvh');
  });

  it('keeps the home page’s first list a screen high, so the next one does not jump', async () => {
    server.use(silent('*/api/v1/public/practice-areas'));
    renderApp('/', { user: null });

    const status = await screen.findByText('Loading practice areas…');

    expect(status.parentElement).toHaveClass('min-h-dvh');
  });
});
