import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';
import { caseId, filed, opened, record } from './data';

const path = `/app/cases/${caseId}`;
const shows = (value = record) =>
  http.get(`*/api/v1/cases/${caseId}`, () => HttpResponse.json({ data: { case: value } }));

describe('the case page', () => {
  it('shows the overview, and fetches another tab only when it is opened', async () => {
    let notesAsked = 0;
    server.use(
      shows(),
      http.get(`*/api/v1/cases/${caseId}/notes`, () => {
        notesAsked += 1;
        return page([]);
      }),
      http.get('*/api/v1/tasks', () => page([])),
    );
    const user = userEvent.setup();
    const { router } = renderApp(path, { user: makeUser('staff') });

    expect(await screen.findByRole('heading', { name: 'Tariq v Aslam' })).toBeInTheDocument();
    expect(screen.getByText('Mohd. Aslam')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change lawyers' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Deactivate case' })).not.toBeInTheDocument();
    expect(notesAsked).toBe(0);

    await user.click(screen.getByRole('tab', { name: 'Notes' }));

    expect(await screen.findByText('No notes yet')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?tab=notes');
    expect(notesAsked).toBe(1);

    await user.click(screen.getByRole('tab', { name: 'Tasks' }));
    expect(await screen.findByText('No tasks here')).toBeInTheDocument();
  });

  it('does not offer a Lawyer reassignment or deactivation', async () => {
    server.use(shows());
    renderApp(path, { user: makeUser('lawyer') });

    expect(await screen.findByRole('button', { name: 'Edit details' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change lawyers' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Deactivate case' })).not.toBeInTheDocument();
  });

  it('says so when the case is not theirs', async () => {
    server.use(
      http.get(`*/api/v1/cases/${caseId}`, () =>
        HttpResponse.json({ error: { code: 'FORBIDDEN', message: 'No.' } }, { status: 403 }),
      ),
    );
    renderApp(path, { user: makeUser('lawyer') });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You are not assigned to this case.',
    );
  });

  it('sends only the details that changed', async () => {
    let sent: unknown;
    server.use(
      shows(),
      http.patch(`*/api/v1/cases/${caseId}`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { case: { ...record, judge: 'A. Judge' } } });
      }),
    );
    const user = userEvent.setup();
    renderApp(path, { user: makeUser('staff') });

    await user.click(await screen.findByRole('button', { name: 'Edit details' }));
    await user.type(screen.getByLabelText('Judge (optional)'), 'A. Judge');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('A. Judge')).toBeInTheDocument();
    expect(sent).toEqual({ judge: 'A. Judge' });
  });

  it('adds a timeline entry for the firm only unless ticked, and hides only manual ones', async () => {
    let sent: unknown;
    server.use(
      shows(),
      http.get(`*/api/v1/cases/${caseId}/timeline`, () => page([filed, opened])),
      http.post(`*/api/v1/cases/${caseId}/events`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { event: filed } }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(`${path}?tab=timeline`, { user: makeUser('lawyer') });

    expect(await screen.findByText('Plaint filed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Hide the entry/ })).toHaveAccessibleName(
      'Hide the entry: Plaint filed',
    );
    await user.click(screen.getByRole('button', { name: 'Add an entry' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Short description'), 'Reply received');
    await user.click(within(dialog).getByRole('button', { name: 'Add to timeline' }));

    await expect
      .poll(() => sent)
      .toMatchObject({
        type: 'filed',
        title: 'Reply received',
        visibleToClient: false,
      });
  });

  it('adds an internal note', async () => {
    let sent: unknown;
    server.use(
      shows(),
      http.get(`*/api/v1/cases/${caseId}/notes`, () => page([])),
      http.post(`*/api/v1/cases/${caseId}/notes`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(
          {
            data: {
              note: {
                id: '5'.repeat(24),
                body: 'Call the witness.',
                authorName: 'Test lawyer',
                createdAt: '2026-11-27T05:00:00.000Z',
                mayHide: true,
              },
            },
          },
          { status: 201 },
        );
      }),
    );
    const user = userEvent.setup();
    renderApp(`${path}?tab=notes`, { user: makeUser('lawyer') });

    await user.type(await screen.findByLabelText('New note'), 'Call the witness.');
    await user.click(screen.getByRole('button', { name: 'Add note' }));

    await expect.poll(() => sent).toEqual({ body: 'Call the witness.' });
    await expect.poll(() => screen.getByLabelText('New note')).toHaveValue('');
  });
});
