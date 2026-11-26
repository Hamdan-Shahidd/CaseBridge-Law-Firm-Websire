import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browser } from '@/lib/browser';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('protected areas', () => {
  it('sends a visitor to sign in, remembering where they were going', async () => {
    const { router } = renderApp('/app/admin/users');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toBe('?next=%2Fapp%2Fadmin%2Fusers');
  });

  it.each([
    ['a Client', makeUser('client'), '/app'],
    ['a Client', makeUser('client'), '/app/admin/users'],
    ['Staff', makeUser('staff'), '/app/admin/users'],
    ['a Lawyer', makeUser('lawyer'), '/portal'],
  ])('shows %s "no access" at %s', async (_who, user, path) => {
    renderApp(path, { user });

    expect(
      await screen.findByRole('heading', { name: "You don't have access to this page" }),
    ).toBeInTheDocument();
  });

  it('lets an Admin open the users page', async () => {
    server.use(
      http.get('*/api/v1/admin/users', () =>
        HttpResponse.json({ data: { items: [], page: 1, limit: 20, total: 0 } }),
      ),
    );
    renderApp('/app/admin/users', { user: makeUser('admin') });

    expect(await screen.findByRole('heading', { name: 'Users' })).toBeInTheDocument();
  });

  it('signs out on the server, then loads a fresh sign-in page with no "next"', async () => {
    let loggedOut = false;
    server.use(
      http.post('*/api/v1/auth/logout', () => {
        loggedOut = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const loadPage = vi.spyOn(browser, 'loadPage').mockImplementation(() => {});
    renderApp('/portal', { user: makeUser('client') });

    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));

    // A full page load clears everything in memory, so the next person starts clean.
    await waitFor(() => expect(loadPage).toHaveBeenCalledWith('/login'));
    expect(loggedOut).toBe(true);
  });

  it('still leaves the page when the server cannot be reached', async () => {
    server.use(http.post('*/api/v1/auth/logout', () => HttpResponse.error()));
    const loadPage = vi.spyOn(browser, 'loadPage').mockImplementation(() => {});
    renderApp('/app', { user: makeUser('staff') });

    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(loadPage).toHaveBeenCalledWith('/login'));
  });
});
