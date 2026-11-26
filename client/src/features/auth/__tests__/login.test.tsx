import type { Role } from '@casebridge/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { makeUser, meHandler, renderApp } from '@/test/render';
import { server } from '@/test/server';

async function signIn(email = 'person@example.test', password = 'correct horse battery') {
  await userEvent.type(await screen.findByLabelText('Email'), email);
  await userEvent.type(screen.getByLabelText('Password'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

/** The API accepts the login and, from then on, reports this user as signed in. */
function acceptLoginAs(role: Role) {
  const user = makeUser(role);
  server.use(
    http.post('*/api/v1/auth/login', () => {
      server.use(meHandler(user));
      return HttpResponse.json({ data: { user } });
    }),
  );
  return user;
}

describe('login page', () => {
  it.each([
    ['client', 'Your portal', '/portal'],
    ['lawyer', 'Lawyer dashboard', '/app'],
    ['staff', 'Staff dashboard', '/app'],
    ['admin', 'Admin dashboard', '/app'],
  ] as const)('sends a %s to their own dashboard', async (role, heading, path) => {
    acceptLoginAs(role);
    const { router } = renderApp('/login');

    await signIn();

    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(path);
  });

  it('returns to the page the user was heading for', async () => {
    acceptLoginAs('admin');
    const { router } = renderApp('/login?next=%2Fapp%2Fadmin%2Fusers');
    server.use(
      http.get('*/api/v1/admin/users', () =>
        HttpResponse.json({ data: { items: [], page: 1, limit: 20, total: 0 } }),
      ),
    );

    await signIn();

    expect(await screen.findByRole('heading', { name: 'Users' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/app/admin/users');
  });

  it('ignores a "next" link to another site', async () => {
    acceptLoginAs('staff');
    const { router } = renderApp('/login?next=%2F%2Fevil.example');

    await signIn();

    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
  });

  it('shows the API error and keeps what was typed', async () => {
    server.use(
      http.post('*/api/v1/auth/login', () =>
        HttpResponse.json(
          {
            error: { code: 'INVALID_CREDENTIALS', message: 'The email or password is incorrect.' },
          },
          { status: 401 },
        ),
      ),
    );
    renderApp('/login');

    await signIn('person@example.test', 'wrong password');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /email or password is incorrect.*locked for 15 minutes/i,
    );
    expect(screen.getByLabelText('Email')).toHaveValue('person@example.test');
  });

  it('links each field error to its field', async () => {
    renderApp('/login');

    await userEvent.type(await screen.findByLabelText('Email'), 'not an email');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    const email = screen.getByLabelText('Email');
    await waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'));
    expect(email).toHaveAccessibleDescription(/enter an email address/i);
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(/fill in this field/i);
  });

  it('sends a signed-in user straight to their dashboard', async () => {
    const { router } = renderApp('/login', { user: makeUser('client') });

    await waitFor(() => expect(router.state.location.pathname).toBe('/portal'));
  });
});
