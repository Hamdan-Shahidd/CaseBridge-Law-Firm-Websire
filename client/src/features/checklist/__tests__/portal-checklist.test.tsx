import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { checklist, caseId, detail } from '@/features/portal/__tests__/data';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const [cnic, papers] = checklist.items as [
  (typeof checklist.items)[number],
  (typeof checklist.items)[number],
];
const upload = (itemId: string) =>
  `*/api/v1/portal/document-requests/${checklist.id}/items/${itemId}/file`;
const sent = {
  ...checklist,
  items: [
    { ...cnic, status: 'submitted', file: { fileName: 'cnic.jpg', size: 4000 } },
    ...checklist.items.slice(1),
  ],
};

function open(requests: unknown[] = [checklist]) {
  server.use(
    http.get(`*/api/v1/portal/cases/${caseId}`, () => HttpResponse.json({ data: detail })),
    http.get(`*/api/v1/portal/cases/${caseId}/checklist`, () => page(requests)),
  );
  // Files of the wrong type must reach the app's own check, not be dropped by `accept`.
  const user = userEvent.setup({ applyAccept: false });
  renderApp(`/portal/cases/${caseId}/documents`, { user: makeUser('client') });
  return user;
}

const itemOf = async (label: string) =>
  (await screen.findByRole('heading', { name: label })).closest('li') as HTMLElement;
const picker = (itemId: string) => screen.getByTestId(`file-${itemId}`);

describe('the client’s checklist', () => {
  it('shows what is needed, why something came back and how far it has got', async () => {
    open();

    const rejected = await itemOf('Property papers');

    expect(rejected).toHaveTextContent('Send again');
    expect(rejected).toHaveTextContent('The second page is cut off.');
    expect(
      within(rejected).getByRole('button', { name: 'Send a new file for Property papers' }),
    ).toBeInTheDocument();
    expect(await itemOf('CNIC copy')).toHaveTextContent('Needed');
    const accepted = await itemOf('Rent agreement');
    expect(within(accepted).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('1 of 3 sent')).toBeInTheDocument();
    expect(screen.getByText('Please send by 1 January 2099')).toBeInTheDocument();
  });

  it('sends a file as soon as it is chosen, then shows it with the office', async () => {
    let received = 0;
    const user = open();
    await itemOf('CNIC copy');
    server.use(
      http.post(upload(cnic.id), () => {
        received += 1;
        return HttpResponse.json({ data: { request: sent } }, { status: 201 });
      }),
      http.get(`*/api/v1/portal/cases/${caseId}/checklist`, () => page([sent])),
    );

    await user.upload(picker(cnic.id), new File(['x'.repeat(4000)], 'cnic.jpg'));

    expect(await screen.findByText('Being checked')).toBeInTheDocument();
    expect(await screen.findByText('Sent: CNIC copy')).toBeInTheDocument();
    expect(await itemOf('CNIC copy')).toHaveTextContent('cnic.jpg');
    expect(received).toBe(1);
  });

  // No upload handler is registered, so any request sent here would fail the test run.
  it('refuses a file of the wrong type before sending it', async () => {
    const user = open();
    await itemOf('CNIC copy');

    await user.upload(picker(cnic.id), new File(['MZ'], 'setup.exe'));

    expect(within(await itemOf('CNIC copy')).getByRole('alert')).toHaveTextContent(
      'Choose a PDF, JPG, PNG or Word (.docx) file.',
    );
  });

  it('keeps the item and explains when the server refuses', async () => {
    const user = open();
    await itemOf('Property papers');
    server.use(
      http.post(upload(papers.id), () =>
        HttpResponse.json(
          { error: { code: 'FILE_TYPE_NOT_ALLOWED', message: 'No.' } },
          { status: 400 },
        ),
      ),
    );

    await user.upload(picker(papers.id), new File(['not a pdf'], 'papers.pdf'));

    const item = await itemOf('Property papers');
    expect(await within(item).findByRole('alert')).toHaveTextContent('are accepted');
    expect(
      within(item).getByRole('button', { name: 'Send a new file for Property papers' }),
    ).toBeEnabled();
  });

  it('says when nothing has been asked for', async () => {
    open([]);

    expect(await screen.findByText('Nothing to send')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download order.pdf' })).toBeInTheDocument();
  });
});
