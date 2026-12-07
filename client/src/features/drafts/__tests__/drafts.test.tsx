import type { Draft } from '@casebridge/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeAll, describe, expect, it } from 'vitest';
import { caseId, record } from '@/features/cases/__tests__/data';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const draft: Draft = {
  id: 'd'.repeat(24),
  caseId,
  template: 'legal_notice',
  title: 'Legal notice - 2026-0001',
  status: 'needs_review',
  aiText: 'written',
  placeholders: 2,
  createdAt: '2026-12-01T05:00:00.000Z',
  updatedAt: '2026-12-01T05:00:00.000Z',
  approvedAt: null,
  approvedByName: null,
  shared: false,
  content: {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Take notice.' }] }],
  },
};

const approved: Draft = {
  ...draft,
  status: 'approved',
  approvedAt: '2026-12-01T06:00:00.000Z',
  approvedByName: 'Test lawyer',
};

const theCase = http.get(`*/api/v1/cases/${caseId}`, () =>
  HttpResponse.json({ data: { case: record } }),
);
const answer = (value: Draft) => HttpResponse.json({ data: { draft: value } });

// The editor's code is large, and the first test to open it waits while it is prepared.
beforeAll(() => import('../pages/DraftPage'), 60_000);

describe('drafts on a case', () => {
  it('lets a Lawyer make a draft and opens it', async () => {
    let sent: unknown;
    server.use(
      theCase,
      http.get(`*/api/v1/cases/${caseId}/drafts`, () => page([])),
      http.post(`*/api/v1/cases/${caseId}/drafts`, async ({ request }) => {
        sent = await request.json();
        return answer(draft);
      }),
      http.get(`*/api/v1/drafts/${draft.id}`, () => answer(draft)),
    );
    const user = userEvent.setup();
    const { router } = renderApp(`/app/cases/${caseId}?tab=drafts`, { user: makeUser('lawyer') });

    await user.click(await screen.findByRole('button', { name: 'New draft' }));
    await user.selectOptions(screen.getByLabelText('Document'), 'affidavit');
    await user.type(screen.getByLabelText('Facts to include (optional)'), 'A fact.');
    await user.click(screen.getByRole('button', { name: 'Make draft' }));

    expect(await screen.findByRole('heading', { name: draft.title })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/app/drafts/${draft.id}`);
    expect(sent).toEqual({ template: 'affidavit', facts: 'A fact.' });
  });

  it('has no drafts tab for Staff', async () => {
    server.use(theCase);
    renderApp(`/app/cases/${caseId}`, { user: makeUser('staff') });
    expect(await screen.findByRole('tab', { name: 'Overview' })).toBeVisible();
    expect(screen.queryByRole('tab', { name: 'Drafts' })).not.toBeInTheDocument();
  });
});

describe('a draft', () => {
  it('is marked as needing review and cannot be shared yet', async () => {
    server.use(
      http.get(`*/api/v1/drafts/${draft.id}`, () => answer(draft)),
      http.post(`*/api/v1/drafts/${draft.id}/approve`, () => answer(approved)),
    );
    const user = userEvent.setup();
    renderApp(`/app/drafts/${draft.id}`, { user: makeUser('lawyer') });

    expect(await screen.findByText('Draft, needs lawyer review')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Draft text' })).toHaveTextContent('Take notice.');
    expect(screen.getByRole('button', { name: 'Share with client' })).toBeDisabled();
    expect(screen.getByText(/2 places marked/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Approved by Test lawyer')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Share with client' })).toBeEnabled();
  });

  it('must be saved before it is approved or shared again', async () => {
    let saved: unknown;
    server.use(
      http.get(`*/api/v1/drafts/${draft.id}`, () => answer(approved)),
      http.patch(`*/api/v1/drafts/${draft.id}`, async ({ request }) => {
        saved = await request.json();
        return answer({ ...draft, title: 'Changed' });
      }),
    );
    const user = userEvent.setup();
    renderApp(`/app/drafts/${draft.id}`, { user: makeUser('lawyer') });

    const title = await screen.findByLabelText('Title');
    await user.clear(title);
    await user.type(title, 'Changed');
    expect(screen.getByRole('button', { name: 'Share with client' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Download .docx' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Draft, needs lawyer review')).toBeVisible();
    expect(saved).toEqual({ title: 'Changed' });
  });

  it('says when it cannot be loaded', async () => {
    server.use(
      http.get(`*/api/v1/drafts/${draft.id}`, () =>
        HttpResponse.json({ error: { code: 'FORBIDDEN', message: 'No.' } }, { status: 403 }),
      ),
    );
    renderApp(`/app/drafts/${draft.id}`, { user: makeUser('lawyer') });
    expect(await screen.findByText('This draft could not be loaded.')).toBeVisible();
  });
});
