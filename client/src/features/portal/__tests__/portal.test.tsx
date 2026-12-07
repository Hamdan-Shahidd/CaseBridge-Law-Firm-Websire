import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';
import { caseId, detail } from './data';

const client = makeUser('client');
const summary = {
  ...detail.case,
  nextHearing: detail.hearings[0],
  checklist: detail.checklist,
  unreadMessages: 1,
};

function home(cases: unknown[]) {
  server.use(
    http.get('*/api/v1/portal/cases', () => page(cases)),
    http.get('*/api/v1/consultations', () => page([])),
  );
  renderApp('/portal', { user: client });
}

function openCase(body: typeof detail = detail) {
  server.use(http.get(`*/api/v1/portal/cases/${caseId}`, () => HttpResponse.json({ data: body })));
  const user = userEvent.setup();
  renderApp(`/portal/cases/${caseId}`, { user: client });
  return user;
}

describe('the portal home', () => {
  it('lists each case with its next hearing and what is waiting', async () => {
    home([summary]);

    const link = await screen.findByRole('link', { name: /Rent dispute over shop 14/ });

    expect(link).toHaveAttribute('href', `/portal/cases/${caseId}`);
    expect(link).toHaveTextContent('Next hearing: 2 January 2099, 10:30');
    expect(link).toHaveTextContent('2 documents to send');
    expect(link).toHaveTextContent('1 new message');
    expect(screen.getByRole('heading', { name: 'My cases' })).toBeInTheDocument();
  });

  it('shows only consultation history to someone without a case', async () => {
    home([]);

    expect(await screen.findByText('No consultations to show')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'My cases' })).not.toBeInTheDocument();
  });

  it('offers to try again when the cases cannot be loaded', async () => {
    server.use(
      http.get('*/api/v1/portal/cases', () => HttpResponse.json({}, { status: 500 })),
      http.get('*/api/v1/consultations', () => page([])),
    );
    renderApp('/portal', { user: client });

    expect(await screen.findByText('Your cases could not be loaded.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('a client’s case page', () => {
  it('leads with the next hearing', async () => {
    openCase();

    const next = await screen.findByRole('region', { name: 'Next hearing' });

    expect(next).toHaveTextContent('Friday, 2 January 2099');
    expect(next).toHaveTextContent('10:30');
    expect(next).toHaveTextContent('Evidence');
    const [first] = screen.getAllByRole('heading', { level: 2 });
    expect(first).toHaveTextContent('Next hearing');
    const later = screen.getByRole('region', { name: 'Later hearings' });
    expect(later).toHaveTextContent('3 February 2099, time not fixed');
  });

  it('says so when no date is set', async () => {
    openCase({ ...detail, hearings: [] });

    expect(await screen.findByRole('region', { name: 'No hearing date is set' })).toBeVisible();
  });

  it('leads to the documents and messages, saying what waits there', async () => {
    openCase();

    const documents = await screen.findByRole('link', { name: /Documents/ });
    const messages = screen.getByRole('link', { name: /Messages/ });

    expect(documents).toHaveAttribute('href', `/portal/cases/${caseId}/documents`);
    expect(documents).toHaveTextContent('2 documents to send');
    expect(messages).toHaveAttribute('href', `/portal/cases/${caseId}/messages`);
    expect(messages).toHaveTextContent('1 new message');
  });

  it('shows a short history that can be opened in full', async () => {
    const user = openCase();
    const history = await screen.findByRole('region', { name: 'What has happened' });
    expect(within(history).getAllByRole('listitem')).toHaveLength(5);

    await user.click(within(history).getByRole('button', { name: 'Show all 7 entries' }));

    expect(within(history).getAllByRole('listitem')).toHaveLength(7);
  });

  it('says plainly when the case is not theirs', async () => {
    server.use(
      http.get(`*/api/v1/portal/cases/${caseId}`, () =>
        HttpResponse.json({ error: { code: 'FORBIDDEN', message: 'No.' } }, { status: 403 }),
      ),
    );
    renderApp(`/portal/cases/${caseId}`, { user: client });

    expect(await screen.findByText('This case is not available to you.')).toBeInTheDocument();
  });
});
