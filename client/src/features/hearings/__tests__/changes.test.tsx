import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { caseId, opened, record } from '@/features/cases/__tests__/data';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';
import { hearing } from './data';

const shows = (value = record) =>
  http.get(`*/api/v1/cases/${caseId}`, () => HttpResponse.json({ data: { case: value } }));
const listed = (items = [hearing]) =>
  http.get(`*/api/v1/cases/${caseId}/hearings`, () => page(items));
const answer = (value = hearing) => HttpResponse.json({ data: { hearing: value } });
const tab = `/app/cases/${caseId}?tab=hearings`;

/** Records the body sent to one of the change routes. */
function accepts(path: string) {
  const sent: unknown[] = [];
  server.use(
    http.post(`*/api/v1/${path}`, async ({ request }) => {
      sent.push(await request.json());
      return answer();
    }),
  );
  return sent;
}

describe('rescheduling', () => {
  it('requires a reason, and sends the version of the hearing that was seen', async () => {
    server.use(shows(), listed());
    const sent = accepts(`hearings/${hearing.id}/reschedule`);
    const user = userEvent.setup();
    renderApp(tab, { user: makeUser('lawyer') });

    await user.click(await screen.findByRole('button', { name: /^Reschedule the hearing/ }));
    const dialog = await screen.findByRole('dialog');
    const date = within(dialog).getByLabelText('New date');
    await user.clear(date);
    await user.type(date, '2099-12-08');
    await user.click(within(dialog).getByRole('button', { name: 'Move and email the client' }));

    expect(await within(dialog).findByText('Fill in this field.')).toBeInTheDocument();
    expect(sent).toHaveLength(0);

    await user.type(within(dialog).getByLabelText('Reason'), 'Adjourned by the court');
    await user.click(within(dialog).getByRole('button', { name: 'Move and email the client' }));

    await expect
      .poll(() => sent[0])
      .toEqual({
        date: '2099-12-08',
        time: '09:00',
        reason: 'Adjourned by the court',
        sequence: 2,
      });
    expect(
      await screen.findByText('The hearing was moved and the client is being emailed.'),
    ).toBeInTheDocument();
  });

  it('shows why a move was refused', async () => {
    server.use(
      shows(),
      listed(),
      http.post(`*/api/v1/hearings/${hearing.id}/reschedule`, () =>
        HttpResponse.json({ error: { code: 'HEARING_CHANGED', message: 'No.' } }, { status: 409 }),
      ),
    );
    const user = userEvent.setup();
    renderApp(tab, { user: makeUser('lawyer') });

    await user.click(await screen.findByRole('button', { name: /^Reschedule the hearing/ }));
    await user.type(screen.getByLabelText('Reason'), 'Leave');
    await user.click(screen.getByRole('button', { name: 'Move and email the client' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed');
  });

  it('opens from the calendar', async () => {
    server.use(
      http.get('*/api/v1/hearings/filters', () =>
        HttpResponse.json({ data: { courts: [], lawyers: [] } }),
      ),
      http.get('*/api/v1/hearings', () => page([hearing])),
    );
    const user = userEvent.setup();
    renderApp('/app/calendar?view=month&date=2099-12-15', { user: makeUser('lawyer') });

    await user.click(await screen.findByText(/Tariq v Aslam/));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Reason: The judge was on leave')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /^Reschedule the hearing/ }));

    expect(within(dialog).getByLabelText('Reason')).toBeInTheDocument();
  });
});

describe('the case’s hearings', () => {
  it('adds one, prefilled with the case’s court', async () => {
    server.use(shows(), listed([]));
    const sent = accepts(`cases/${caseId}/hearings`);
    const user = userEvent.setup();
    renderApp(tab, { user: makeUser('staff') });

    await user.click(await screen.findByRole('button', { name: 'Add a hearing' }));
    await user.type(screen.getByLabelText('Date'), '2099-12-01');
    await user.type(screen.getByLabelText('Purpose'), 'Evidence');
    await user.click(screen.getByRole('button', { name: 'Add and email the client' }));

    await expect
      .poll(() => sent[0])
      .toEqual({
        date: '2099-12-01',
        time: null,
        purpose: 'Evidence',
        court: 'Civil Court, Lahore',
      });
  });

  it('offers no outcome before the day, and cancels only with a reason', async () => {
    server.use(shows(), listed());
    const sent = accepts(`hearings/${hearing.id}/cancel`);
    const user = userEvent.setup();
    renderApp(tab, { user: makeUser('lawyer') });

    await user.click(await screen.findByRole('button', { name: /^Cancel the hearing/ }));
    expect(screen.queryByRole('button', { name: /^Record the outcome/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel and email the client' }));
    expect(screen.getByText('Fill in this field.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Reason'), 'Settled');
    await user.click(screen.getByRole('button', { name: 'Cancel and email the client' }));

    await expect.poll(() => sent[0]).toEqual({ reason: 'Settled', sequence: 2 });
  });

  it('records an outcome once the day has come', async () => {
    server.use(shows(), listed([{ ...hearing, date: '2026-01-05' }]));
    const sent = accepts(`hearings/${hearing.id}/outcome`);
    const user = userEvent.setup();
    renderApp(tab, { user: makeUser('lawyer') });

    await user.click(await screen.findByRole('button', { name: /^Record the outcome/ }));
    await user.type(screen.getByLabelText('Outcome'), 'Adjourned');
    await user.click(screen.getByRole('button', { name: 'Save outcome' }));

    await expect.poll(() => sent[0]).toEqual({ outcome: 'Adjourned', sequence: 2 });
  });

  it('shows the next hearing on the overview', async () => {
    server.use(shows({ ...record, nextHearing: { date: '2099-12-01', time: null, court: null } }));
    renderApp(`/app/cases/${caseId}`, { user: makeUser('lawyer') });

    expect(await screen.findByText('1 December 2099, time not fixed')).toBeInTheDocument();
  });

  it('words a moved hearing on the timeline', async () => {
    const moved = {
      ...opened,
      type: 'hearing_rescheduled',
      hearing: {
        date: '2099-12-08',
        time: '11:30',
        court: null,
        previousDate: '2099-12-01',
        previousTime: null,
      },
    };
    server.use(
      shows(),
      http.get(`*/api/v1/cases/${caseId}/timeline`, () => page([moved])),
    );
    renderApp(`/app/cases/${caseId}?tab=timeline`, { user: makeUser('lawyer') });

    expect(
      await screen.findByText(
        'Hearing moved from 1 December 2099, time not fixed to 8 December 2099, 11:30',
      ),
    ).toBeInTheDocument();
  });
});
