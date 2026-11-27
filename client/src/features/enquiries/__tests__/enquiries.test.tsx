import type { Enquiry } from '@casebridge/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const enquiry: Enquiry = {
  id: 'c'.repeat(24),
  type: 'family',
  name: 'Test Person',
  email: 'person@example.test',
  phone: null,
  message: 'A question about guardianship.',
  source: 'form',
  status: 'new',
  createdAt: '2026-11-20T20:00:00.000Z',
};

const one = (data: Enquiry) => HttpResponse.json({ data: { enquiry: data } });

describe('enquiry inbox', () => {
  it('lists enquiries and fetches one only when it is opened', async () => {
    let opened = 0;
    server.use(
      http.get('*/api/v1/enquiries', () => page([enquiry])),
      http.get(`*/api/v1/enquiries/${enquiry.id}`, () => {
        opened += 1;
        return one(enquiry);
      }),
    );
    renderApp('/app/enquiries', { user: makeUser('staff') });

    expect(await screen.findByRole('cell', { name: 'Test Person' })).toBeInTheDocument();
    expect(opened).toBe(0);

    await userEvent.click(screen.getByRole('button', { name: 'Open enquiry from Test Person' }));

    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText('A question about guardianship.')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'person@example.test' })).toHaveAttribute(
      'href',
      'mailto:person@example.test',
    );
    expect(opened).toBe(1);
  });

  it('filters by status', async () => {
    server.use(
      http.get('*/api/v1/enquiries', ({ request }) =>
        page(new URL(request.url).searchParams.get('status') === 'closed' ? [] : [enquiry]),
      ),
    );
    renderApp('/app/enquiries', { user: makeUser('admin') });
    await screen.findByRole('cell', { name: 'Test Person' });

    await userEvent.selectOptions(screen.getByLabelText('Status'), 'closed');

    expect(await screen.findByText('No enquiry matches these filters.')).toBeInTheDocument();
  });

  it('lets staff change the status', async () => {
    let sent: unknown;
    server.use(
      http.get('*/api/v1/enquiries', () => page([enquiry])),
      http.get(`*/api/v1/enquiries/${enquiry.id}`, () => one(enquiry)),
      http.patch(`*/api/v1/enquiries/${enquiry.id}`, async ({ request }) => {
        sent = await request.json();
        return one({ ...enquiry, status: 'in_progress' });
      }),
    );
    renderApp('/app/enquiries', { user: makeUser('staff') });

    await userEvent.click(await screen.findByRole('button', { name: /Open enquiry/ }));
    const dialog = screen.getByRole('dialog');
    await userEvent.selectOptions(await within(dialog).findByLabelText('Status'), 'in_progress');

    expect(await screen.findByText('The status was saved.')).toBeInTheDocument();
    expect(sent).toEqual({ status: 'in_progress' });
  });

  it('lets a lawyer read an enquiry but not change it', async () => {
    server.use(
      http.get('*/api/v1/enquiries', () => page([enquiry])),
      http.get(`*/api/v1/enquiries/${enquiry.id}`, () => one(enquiry)),
    );
    renderApp('/app/enquiries', { user: makeUser('lawyer') });

    await userEvent.click(await screen.findByRole('button', { name: /Open enquiry/ }));
    const dialog = screen.getByRole('dialog');

    expect(await within(dialog).findByText('A question about guardianship.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('is closed to clients', async () => {
    renderApp('/app/enquiries', { user: makeUser('client') });

    expect(
      await screen.findByRole('heading', { name: "You don't have access to this page" }),
    ).toBeInTheDocument();
  });
});
