import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { renderApp } from '@/test/render';
import { server } from '@/test/server';

const healthy = () =>
  HttpResponse.json({
    data: { status: 'ok', service: 'api', uptimeSeconds: 1, database: 'up' },
  });

const unhealthy = () =>
  HttpResponse.json(
    { error: { code: 'DATABASE_UNAVAILABLE', message: 'The database is not reachable' } },
    { status: 503 },
  );

describe('home page', () => {
  it('reports that the API is running', async () => {
    renderApp('/');

    expect(await screen.findByText('The API and database are running.')).toBeInTheDocument();
  });

  it('reports a failure and recovers on retry', async () => {
    renderApp('/');
    server.use(http.get('*/health', unhealthy));
    // The query retries once, after about a second, before showing the error.
    const retry = await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 });
    expect(screen.getByText('The API cannot be reached.')).toBeInTheDocument();

    server.use(http.get('*/health', healthy));
    await userEvent.click(retry);

    expect(await screen.findByText('The API and database are running.')).toBeInTheDocument();
  });

  it('shows the not-legal-advice disclaimer', () => {
    renderApp('/');

    expect(screen.getByText('Information on this site is not legal advice.')).toBeInTheDocument();
  });

  it('offers a sign-in link to visitors', async () => {
    renderApp('/');

    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });
});

describe('unknown route', () => {
  it('shows the not-found page', async () => {
    renderApp('/no-such-page');

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
