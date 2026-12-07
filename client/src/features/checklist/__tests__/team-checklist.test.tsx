import type { DocumentRequest } from '@casebridge/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { caseId, record } from '@/features/cases/__tests__/data';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const documentId = '9'.repeat(24);
const item = {
  id: '1'.repeat(24),
  label: 'CNIC copy',
  status: 'submitted' as const,
  rejectReason: null,
  file: { documentId, fileName: 'cnic.jpg', size: 4000, version: 1 },
  submittedAt: '2026-11-23T06:00:00.000Z',
  reviewedAt: null,
  reviewedByName: null,
};
const request: DocumentRequest = {
  id: '8'.repeat(24),
  caseId,
  clientId: record.clients[0]?.id ?? '',
  clientName: 'Sana Tariq',
  dueDate: '2099-01-01',
  createdAt: '2026-11-22T06:00:00.000Z',
  createdByName: 'Zara Advocate',
  items: [item],
};
const items = `*/api/v1/document-requests/${request.id}/items/${item.id}`;
const requests = `*/api/v1/cases/${caseId}/document-requests`;

function open(list: unknown[] = [request]) {
  server.use(
    http.get(`*/api/v1/cases/${caseId}`, () => HttpResponse.json({ data: { case: record } })),
    http.get(requests, () => page(list)),
  );
  const user = userEvent.setup();
  renderApp(`/app/cases/${caseId}?tab=checklist`, { user: makeUser('lawyer') });
  return user;
}

/** Keeps what was sent, and answers with the request. */
function answers(method: 'post' | 'patch', url: string) {
  const sent: unknown[] = [];
  server.use(
    http[method](url, async ({ request: asked }) => {
      sent.push(await asked.json());
      return HttpResponse.json({ data: { request } });
    }),
  );
  return sent;
}

describe('the firm’s checklist', () => {
  it('accepts the file the reviewer saw', async () => {
    const user = open();
    const sent = answers('patch', items);

    await user.click(await screen.findByRole('button', { name: 'Accept CNIC copy' }));

    expect(await screen.findByText('Accepted.')).toBeInTheDocument();
    expect(sent).toEqual([{ action: 'accept', documentId }]);
  });

  it('shows the new status once it changes', async () => {
    const user = open();
    answers('patch', items);
    const button = await screen.findByRole('button', { name: 'Accept CNIC copy' });
    expect(screen.getByText('To review')).toBeInTheDocument();
    server.use(
      http.get(requests, () => page([{ ...request, items: [{ ...item, status: 'accepted' }] }])),
    );

    await user.click(button);

    expect(await screen.findByText('Accepted')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept CNIC copy' })).not.toBeInTheDocument();
  });

  it('needs a reason to send an item back', async () => {
    const user = open();
    const sent = answers('patch', items);

    await user.click(await screen.findByRole('button', { name: 'Send back CNIC copy' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Send back' }));
    expect(within(dialog).getByText('Fill in this field.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Reason for the client'), 'Blurred.');
    await user.click(within(dialog).getByRole('button', { name: 'Send back' }));

    expect(await screen.findByText('Sent back. The client was emailed.')).toBeInTheDocument();
    expect(sent).toEqual([{ action: 'reject', documentId, reason: 'Blurred.' }]);
  });

  it('asks the case’s client for several documents', async () => {
    const user = open([]);
    const sent = answers('post', requests);

    await user.click(await screen.findByRole('button', { name: 'Request documents' }));
    await user.type(screen.getByLabelText('Document 1'), 'CNIC copy');
    await user.click(screen.getByRole('button', { name: 'Add another document' }));
    await user.type(screen.getByLabelText('Document 2'), 'Property papers');
    await user.click(screen.getByRole('button', { name: 'Send request' }));

    expect(await screen.findByText('The client was asked.')).toBeInTheDocument();
    expect(sent).toEqual([
      {
        clientId: record.clients[0]?.id,
        items: [{ label: 'CNIC copy' }, { label: 'Property papers' }],
        dueDate: null,
      },
    ]);
  });
});
