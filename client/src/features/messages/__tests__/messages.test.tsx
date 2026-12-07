import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { record } from '@/features/cases/__tests__/data';
import { caseId, detail, message } from '@/features/portal/__tests__/data';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const thread = `*/api/v1/cases/${caseId}/messages`;
const answer = (items: unknown[], total = items.length, at = 1) =>
  HttpResponse.json({ data: { items, page: at, limit: 20, total } });

function open(items: unknown[] = [message('1', 'Please send the deed.')]) {
  const read: number[] = [];
  server.use(
    http.get(`*/api/v1/portal/cases/${caseId}`, () => HttpResponse.json({ data: detail })),
    http.get(thread, () => answer(items)),
    http.post(`${thread}/read`, () => {
      read.push(1);
      return HttpResponse.json({ data: { read: 1 } });
    }),
  );
  const user = userEvent.setup({ applyAccept: false });
  renderApp(`/portal/cases/${caseId}/messages`, { user: makeUser('client') });
  return { user, read };
}

/** Collects the forms sent, answering each with a new message. */
function accepts() {
  const sent: string[] = [];
  server.use(
    http.post(thread, async ({ request }) => {
      // As text: the mock cannot read back a form holding a file from the test browser.
      sent.push(await request.text());
      return HttpResponse.json(
        { data: { message: message('9', 'Sent', { mine: true }) } },
        { status: 201 },
      );
    }),
  );
  return sent;
}

describe('messages', () => {
  it('shows the oldest first and marks new ones as read', async () => {
    const { read } = open([
      message('2', 'Second.', { unread: true }),
      message('1', 'First.', { mine: true, from: 'client' }),
    ]);

    const second = await screen.findByText('Second.');

    const [first, last] = screen.getAllByRole('listitem');
    expect(first).toHaveTextContent('You');
    expect(first).toHaveTextContent('First.');
    expect(last).toContainElement(second);
    expect(last).toHaveTextContent('New');
    await waitFor(() => expect(read).toHaveLength(1));
  });

  it('loads earlier messages when asked', async () => {
    const { user } = open();
    server.use(
      http.get(thread, ({ request }) =>
        new URL(request.url).searchParams.get('page') === '2'
          ? answer([message('1', 'Older.')], 21, 2)
          : answer([message('2', 'Newer.')], 21),
      ),
    );

    await user.click(await screen.findByRole('button', { name: 'Show earlier messages' }));

    expect(await screen.findByText('Older.')).toBeInTheDocument();
    expect(screen.getByText('Newer.')).toBeInTheDocument();
  });

  it('sends the words and the files, then clears the box', async () => {
    const { user } = open([]);
    const sent = accepts();
    const box = await screen.findByLabelText('Message');

    await user.type(box, 'Here is the deed.');
    await user.upload(screen.getByTestId('message-files'), new File(['abc'], 'deed.pdf'));
    expect(screen.getByRole('list', { name: 'Files to send' })).toHaveTextContent('deed.pdf');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('Message sent.')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('Here is the deed.');
    expect(sent[0]).toContain('name="files"; filename=');
    expect(box).toHaveValue('');
    expect(screen.queryByRole('list', { name: 'Files to send' })).not.toBeInTheDocument();
  });

  // No send handler is registered in these, so a request would fail the run.
  it('does not send nothing', async () => {
    const { user } = open([]);

    await user.click(await screen.findByRole('button', { name: 'Send' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Write a message or attach a file.');
  });

  it('keeps to three files and refuses a wrong one', async () => {
    const { user } = open([]);
    await screen.findByLabelText('Message');
    const picker = screen.getByTestId('message-files');

    await user.upload(picker, new File(['MZ'], 'setup.exe'));
    expect(screen.getByRole('alert')).toHaveTextContent('setup.exe: Choose a PDF');
    await user.upload(
      picker,
      ['a', 'b', 'c', 'd'].map((name) => new File(['abc'], `${name}.pdf`)),
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Attach no more than 3 files.');
    const chosen = screen.getByRole('list', { name: 'Files to send' });
    expect(within(chosen).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Attach files' })).toBeDisabled();
  });

  it('keeps what was typed when sending fails', async () => {
    const { user } = open([]);
    server.use(
      http.post(thread, () =>
        HttpResponse.json(
          { error: { code: 'RATE_LIMITED', message: 'Slow down.' } },
          { status: 429 },
        ),
      ),
    );

    await user.type(await screen.findByLabelText('Message'), 'Hello');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts');
    expect(screen.getByLabelText('Message')).toHaveValue('Hello');
  });

  it('offers no message box on a deactivated case', async () => {
    const deactivated = { ...record, id: caseId, isActive: false };
    server.use(
      http.get(`*/api/v1/cases/${caseId}`, () =>
        HttpResponse.json({ data: { case: deactivated } }),
      ),
      http.get(thread, () => answer([])),
    );
    renderApp(`/app/cases/${caseId}?tab=messages`, { user: makeUser('admin') });

    expect(await screen.findByText('No messages yet')).toBeInTheDocument();
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument();
  });

  it('reminds the firm that the client reads this', async () => {
    server.use(
      http.get(`*/api/v1/cases/${caseId}`, () =>
        HttpResponse.json({ data: { case: { ...record, id: caseId } } }),
      ),
      http.get(thread, () => answer([])),
    );
    renderApp(`/app/cases/${caseId}?tab=messages`, { user: makeUser('lawyer') });

    expect(await screen.findByText(/The client sees everything written here/)).toBeInTheDocument();
  });
});
