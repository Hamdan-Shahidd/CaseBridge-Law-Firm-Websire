import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const about = { caseId: 'a'.repeat(24), caseNumber: '2026-0001', caseTitle: 'Shop 14' };
const some = (items: unknown[], total = items.length) => ({ total, items });
const answers = (url: string, data: unknown) => http.get(url, () => HttpResponse.json({ data }));
const hearing = { id: '1'.repeat(24), ...about, court: 'Civil Court', purpose: 'Evidence' };
const waiting = {
  itemId: '2'.repeat(24),
  ...about,
  label: 'CNIC copy',
  submittedAt: '2026-11-23T06:00:00.000Z',
};

describe('dashboards', () => {
  it.each(['lawyer', 'staff'] as const)('shows a %s the day’s work', async (role) => {
    server.use(
      answers('*/api/v1/dashboard/work', {
        todaysHearings: some([{ ...hearing, time: '10:00' }]),
        consultations: some([]),
        overdueTasks: some([]),
        documentsToReview: some([waiting], 7),
        newEnquiries: some([]),
      }),
    );
    renderApp('/app', { user: makeUser(role) });

    const today = await screen.findByRole('region', { name: 'Today’s hearings' });
    expect(today).toHaveTextContent('10:00 Evidence');
    const review = screen.getByRole('region', { name: 'Documents waiting for review' });
    expect(review).toHaveTextContent('7');
    expect(screen.getByRole('link', { name: /CNIC copy/ })).toHaveAttribute(
      'href',
      `/app/cases/${about.caseId}?tab=checklist`,
    );
    expect(screen.getByRole('region', { name: 'Overdue tasks' })).toHaveTextContent(
      'Nothing is overdue.',
    );
  });

  it('shows an Admin three counts', async () => {
    server.use(
      answers('*/api/v1/dashboard/admin', {
        openCases: 12,
        consultationsThisMonth: 5,
        newEnquiries: 3,
      }),
    );
    renderApp('/app', { user: makeUser('admin') });

    expect(await screen.findByRole('link', { name: /12\s*Open cases/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /5\s*Consultations this month/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /3\s*New enquiries/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage the office' })).toHaveAttribute(
      'href',
      '/app/admin',
    );
  });

  it('shows a client the next hearing, documents to send and unread messages', async () => {
    const summary = {
      id: about.caseId,
      caseNumber: '2026-0001',
      courtCaseNumber: null,
      title: 'Shop 14',
      type: 'property',
      status: 'open',
      court: null,
      lawyers: [],
      openedAt: '2026-11-20T06:00:00.000Z',
      nextHearing: null,
      checklist: { total: 2, needed: 2, inReview: 0, accepted: 0 },
      unreadMessages: 1,
    };
    const next = {
      id: '1'.repeat(24),
      date: '2099-01-02',
      time: '10:30',
      court: null,
      purpose: 'Evidence',
      ...about,
    };
    server.use(
      http.get('*/api/v1/portal/cases', () => page([summary])),
      http.get('*/api/v1/consultations', () => page([])),
      answers('*/api/v1/portal/dashboard', {
        nextHearing: next,
        outstandingDocuments: some([{ ...about, needed: 2 }], 2),
        unreadMessages: some([{ ...about, unread: 1 }]),
      }),
    );
    renderApp('/portal', { user: makeUser('client') });

    expect(await screen.findByRole('region', { name: 'Next hearing' })).toHaveTextContent('10:30');
    const documents = screen.getByRole('region', { name: 'Documents to send' });
    expect(documents).toHaveTextContent('2 documents to send');
    const messages = screen.getByRole('region', { name: 'Unread messages' });
    expect(messages).toHaveTextContent('1 new message');
  });
});
