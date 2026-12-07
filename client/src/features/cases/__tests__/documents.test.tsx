import { MAX_FILE_BYTES } from '@casebridge/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, vi } from 'vitest';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';
import { caseId, plan, record } from './data';

const path = `/app/cases/${caseId}?tab=documents`;

function open(documents = [plan]) {
  server.use(
    http.get(`*/api/v1/cases/${caseId}`, () => HttpResponse.json({ data: { case: record } })),
    http.get(`*/api/v1/cases/${caseId}/documents`, () => page(documents)),
  );
  // Files of the wrong type must reach the app's own check, not be dropped by `accept`.
  const user = userEvent.setup({ applyAccept: false });
  renderApp(path, { user: makeUser('lawyer') });
  return user;
}

describe('case documents', () => {
  it('groups documents by folder', async () => {
    open();

    expect(await screen.findByRole('heading', { name: 'Evidence' })).toBeInTheDocument();
    expect(screen.getByText('site-plan.pdf')).toBeInTheDocument();
    expect(screen.getByText('Firm only')).toBeInTheDocument();
  });

  // No upload handler is registered, so any request sent here would fail the test run.
  it.each([
    ['a program', new File(['MZ'], 'setup.exe'), 'Choose a PDF, JPG, PNG or Word (.docx) file.'],
    ['an empty file', new File([], 'empty.pdf'), 'This file is empty.'],
    [
      'a file over 10 MB',
      new File([new Uint8Array(MAX_FILE_BYTES + 1)], 'big.pdf'),
      'This file is larger than 10 MB.',
    ],
  ])('refuses %s before sending it', async (_name, file, message) => {
    const user = open([]);

    await user.click(await screen.findByRole('button', { name: 'Upload a document' }));
    await user.upload(screen.getByLabelText('File'), file);
    await user.click(screen.getByRole('button', { name: 'Upload' }));

    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it('asks for a file', async () => {
    const user = open([]);

    await user.click(await screen.findByRole('button', { name: 'Upload a document' }));
    await user.click(screen.getByRole('button', { name: 'Upload' }));

    expect(screen.getByText('Choose a file.')).toBeInTheDocument();
  });

  it('lists every version in a dialog', async () => {
    const user = open();
    server.use(
      http.get(`*/api/v1/documents/${plan.id}/versions`, () =>
        page([plan, { ...plan, id: '6'.repeat(24), version: 1, fileName: 'first-plan.pdf' }]),
      ),
    );

    await user.click(await screen.findByRole('button', { name: 'All versions of site-plan.pdf' }));

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('first-plan.pdf')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Download version 1' })).toBeInTheDocument();
  });

  it('downloads through a link asked for at that moment', async () => {
    const url = 'http://localhost:4000/files?token=signed';
    const followed: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      followed.push(this.href);
    });
    const user = open();
    server.use(
      http.post(`*/api/v1/documents/${plan.id}/download-link`, () =>
        HttpResponse.json({ data: { url, expiresAt: '2026-11-27T05:01:00.000Z' } }),
      ),
    );

    await user.click(await screen.findByRole('button', { name: 'Download site-plan.pdf' }));

    await expect.poll(() => followed).toEqual([url]);
    vi.restoreAllMocks();
  });

  it('shares a document with the client', async () => {
    let sent: unknown;
    const user = open();
    server.use(
      http.patch(`*/api/v1/documents/${plan.id}`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { document: { ...plan, visibility: 'client' } } });
      }),
    );

    await user.click(
      await screen.findByRole('checkbox', { name: 'Show site-plan.pdf to the client' }),
    );

    await expect.poll(() => sent).toEqual({ visibility: 'client' });
  });

  it('shows the reason when the server refuses a file', async () => {
    const user = open([]);
    server.use(
      http.post(`*/api/v1/cases/${caseId}/documents`, () =>
        HttpResponse.json(
          { error: { code: 'FILE_TYPE_NOT_ALLOWED', message: 'No.' } },
          { status: 400 },
        ),
      ),
    );

    await user.click(await screen.findByRole('button', { name: 'Upload a document' }));
    await user.upload(screen.getByLabelText('File'), new File(['text'], 'really-text.pdf'));
    await user.click(screen.getByRole('button', { name: 'Upload' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only PDF, JPG, PNG and Word (.docx) files are accepted',
    );
  });
});
