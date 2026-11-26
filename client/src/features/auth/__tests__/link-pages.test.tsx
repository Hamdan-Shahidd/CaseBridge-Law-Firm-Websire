import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { makeUser, meHandler, renderApp } from '@/test/render';
import { server } from '@/test/server';

const TOKEN = 'A'.repeat(43);
const PASSWORD = 'a long new passphrase';

async function choosePassword(password = PASSWORD, confirm = password) {
  await userEvent.type(await screen.findByLabelText('New password'), password);
  await userEvent.type(screen.getByLabelText('Type the password again'), confirm);
}

describe('accept-invite page', () => {
  it('takes the token from the link, hides it, and signs the user in', async () => {
    let sentBody: unknown;
    const user = makeUser('staff');
    server.use(
      http.post('*/api/v1/auth/accept-invite', async ({ request }) => {
        sentBody = await request.json();
        server.use(meHandler(user));
        return HttpResponse.json({ data: { user } });
      }),
    );
    const { router } = renderApp(`/accept-invite#token=${TOKEN}`);

    await waitFor(() => expect(router.state.location.hash).toBe(''));
    await choosePassword();
    await userEvent.click(screen.getByRole('button', { name: 'Save password and sign in' }));

    expect(await screen.findByRole('heading', { name: 'Staff dashboard' })).toBeInTheDocument();
    expect(sentBody).toEqual({ token: TOKEN, password: PASSWORD });
  });

  it('explains when the link has no token', async () => {
    renderApp('/accept-invite');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /incomplete or has already been used/i,
    );
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
  });

  it('says so when the link has expired', async () => {
    server.use(
      http.post('*/api/v1/auth/accept-invite', () =>
        HttpResponse.json(
          { error: { code: 'INVALID_LINK', message: 'This link is invalid or has expired.' } },
          { status: 400 },
        ),
      ),
    );
    renderApp(`/accept-invite#token=${TOKEN}`);

    await choosePassword();
    await userEvent.click(screen.getByRole('button', { name: 'Save password and sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/invalid or has expired/i);
  });

  it('checks the two passwords match and the length rule before sending', async () => {
    renderApp(`/accept-invite#token=${TOKEN}`);

    await choosePassword('short', 'different');
    await userEvent.click(screen.getByRole('button', { name: 'Save password and sign in' }));

    expect(await screen.findByLabelText('New password')).toHaveAccessibleDescription(
      /at least 10 characters/i,
    );
    expect(screen.getByLabelText('Type the password again')).toHaveAccessibleDescription(
      /don't match/i,
    );
  });
});

describe('reset-password page', () => {
  it('shows the server’s reason next to the password field', async () => {
    server.use(
      http.post('*/api/v1/auth/reset-password', () =>
        HttpResponse.json(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid request',
              details: [{ path: 'body.password', message: 'validation.passwordMatchesEmail' }],
            },
          },
          { status: 400 },
        ),
      ),
    );
    renderApp(`/reset-password#token=${TOKEN}`);

    await choosePassword();
    await userEvent.click(screen.getByRole('button', { name: 'Save password and sign in' }));

    await waitFor(() =>
      expect(screen.getByLabelText('New password')).toHaveAccessibleDescription(
        /not your email address/i,
      ),
    );
  });

  it('offers a new link when the token is missing', async () => {
    renderApp('/reset-password');

    expect(await screen.findByRole('link', { name: 'Ask for a new link' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });
});

describe('forgot-password page', () => {
  it('gives the same confirmation whatever the answer', async () => {
    server.use(
      http.post('*/api/v1/auth/forgot-password', () =>
        HttpResponse.json({ data: { accepted: true } }, { status: 202 }),
      ),
    );
    renderApp('/forgot-password');

    await userEvent.type(await screen.findByLabelText('Email'), 'someone@example.test');
    await userEvent.click(screen.getByRole('button', { name: 'Send link' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'If there is an account for someone@example.test, a link is on its way.',
    );
  });
});
