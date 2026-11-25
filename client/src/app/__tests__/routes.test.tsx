import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/server';
import { Providers } from '../Providers';
import { routes } from '../routes';

function renderApp(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <Providers>
      <RouterProvider router={router} />
    </Providers>,
  );
}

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
    server.use(http.get('*/health', healthy));

    renderApp();

    expect(await screen.findByText('The API and database are running.')).toBeInTheDocument();
  });

  it('reports a failure and recovers on retry', async () => {
    server.use(http.get('*/health', unhealthy));
    renderApp();
    // The query retries once, after about a second, before showing the error.
    const retry = await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 });
    expect(screen.getByRole('status')).toHaveTextContent('The API cannot be reached.');

    server.use(http.get('*/health', healthy));
    await userEvent.click(retry);

    expect(await screen.findByText('The API and database are running.')).toBeInTheDocument();
  });

  it('shows the not-legal-advice disclaimer', () => {
    server.use(http.get('*/health', healthy));

    renderApp();

    expect(screen.getByText('Information on this site is not legal advice.')).toBeInTheDocument();
  });
});

describe('unknown route', () => {
  it('shows the not-found page', () => {
    renderApp('/no-such-page');

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
