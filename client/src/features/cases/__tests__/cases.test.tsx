import type { CaseSummary } from '@casebridge/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';
import { record } from './data';

const choices = http.get('*/api/v1/cases/filters', () =>
  HttpResponse.json({
    data: { courts: ['Civil Court, Lahore'], lawyers: record.lawyers, clients: record.clients },
  }),
);

/** Answers the list and remembers what each request asked for. */
function list(items: CaseSummary[] = [record]) {
  const asked: URLSearchParams[] = [];
  server.use(
    choices,
    http.get('*/api/v1/cases', ({ request }) => {
      asked.push(new URL(request.url).searchParams);
      return page(items);
    }),
  );
  return asked;
}

describe('the case list', () => {
  it('lists cases with a link to each', async () => {
    list();
    renderApp('/app/cases', { user: makeUser('staff') });

    const link = await screen.findByRole('link', { name: 'Tariq v Aslam' });

    expect(link).toHaveAttribute('href', `/app/cases/${record.id}`);
    expect(screen.getByRole('cell', { name: 'Sana Tariq' })).toBeInTheDocument();
    expect(screen.getByText('1 case')).toBeInTheDocument();
  });

  it('sends the filters and the search to the API', async () => {
    const asked = list();
    const user = userEvent.setup();
    renderApp('/app/cases', { user: makeUser('staff') });
    await screen.findByRole('option', { name: 'Civil Court, Lahore' });

    await user.selectOptions(screen.getByLabelText('Status'), 'on_hold');
    await user.selectOptions(screen.getByLabelText('Court'), 'Civil Court, Lahore');
    await user.selectOptions(screen.getByLabelText('Lawyer'), record.lawyers[0]?.id ?? '');
    await user.selectOptions(screen.getByLabelText('Client'), record.clients[0]?.id ?? '');
    await user.type(screen.getByLabelText('Search cases'), 'boundary{Enter}');

    await expect.poll(() => asked.at(-1)?.get('q')).toBe('boundary');
    expect(Object.fromEntries(asked.at(-1) ?? [])).toEqual({
      page: '1',
      limit: '20',
      status: 'on_hold',
      court: 'Civil Court, Lahore',
      lawyerId: record.lawyers[0]?.id,
      clientId: record.clients[0]?.id,
      q: 'boundary',
    });
  });

  it('offers a Lawyer no lawyer filter, and only an Admin deactivated cases', async () => {
    list();
    renderApp('/app/cases', { user: makeUser('lawyer') });

    expect(await screen.findByText('The cases you are assigned to.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Lawyer')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Show deactivated cases instead')).not.toBeInTheDocument();
  });

  it('says when there are no cases', async () => {
    list([]);
    renderApp('/app/cases', { user: makeUser('admin') });

    expect(await screen.findByText('No cases to show')).toBeInTheDocument();
    expect(screen.getByLabelText('Show deactivated cases instead')).toBeInTheDocument();
  });

  it('offers to try again when loading fails', async () => {
    server.use(
      choices,
      http.get('*/api/v1/cases', () => new HttpResponse(null, { status: 500 })),
    );
    renderApp('/app/cases', { user: makeUser('staff') });

    const alert = await screen.findByRole('alert', {}, { timeout: 10_000 });

    expect(alert).toHaveTextContent('The cases could not be loaded.');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
