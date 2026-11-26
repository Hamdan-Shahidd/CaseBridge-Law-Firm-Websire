import type { Role, User } from '@casebridge/shared';
import { render } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { Providers } from '@/app/Providers';
import { routes } from '@/app/routes';
import { server } from './server';

export function makeUser(role: Role, overrides: Partial<User> = {}): User {
  return {
    id: `${role}-id-000000000000000000`.slice(0, 24),
    name: `Test ${role}`,
    email: `${role}@example.test`,
    role,
    phone: null,
    language: 'en',
    status: 'active',
    lastLoginAt: null,
    createdAt: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

export const unauthenticated = () =>
  HttpResponse.json(
    { error: { code: 'UNAUTHENTICATED', message: 'Please sign in to continue.' } },
    { status: 401 },
  );

/** Answers GET /auth/me as the given user, or as a visitor. */
export function meHandler(user: User | null) {
  return http.get('*/api/v1/auth/me', () =>
    user ? HttpResponse.json({ data: { user } }) : unauthenticated(),
  );
}

const healthy = http.get('*/health', () =>
  HttpResponse.json({ data: { status: 'ok', service: 'api', uptimeSeconds: 1, database: 'up' } }),
);

/** Renders the whole app at a path, signed in as `user` (or as a visitor). */
export function renderApp(path = '/', options: { user?: User | null } = {}) {
  server.use(meHandler(options.user ?? null), healthy);
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <Providers>
      <RouterProvider router={router} />
    </Providers>,
  );
  return { router };
}
