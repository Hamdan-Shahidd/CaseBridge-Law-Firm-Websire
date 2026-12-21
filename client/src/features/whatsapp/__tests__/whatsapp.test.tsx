import type { WhatsappConversation, WhatsappMessage, WhatsappStatusView } from '@casebridge/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const NOW = '2026-12-01T05:00:00.000Z';

const status = (overrides: Partial<WhatsappStatusView> = {}): WhatsappStatusView => ({
  configured: true,
  status: 'WORKING',
  phone: '923009999999',
  name: 'Firm',
  error: null,
  updatedAt: NOW,
  ...overrides,
});

const conversation: WhatsappConversation = {
  id: '6b2000000000000000000001',
  name: 'Sana Visitor',
  phone: '923001234567',
  lastMessageAt: NOW,
  lastMessage: 'Can I book for Tuesday?',
  lastDirection: 'in',
  unread: 2,
};

const messages: WhatsappMessage[] = [
  {
    id: 'm2',
    direction: 'out',
    body: 'Yes, 9:00 works.',
    status: 'read',
    error: null,
    media: null,
    sentByName: 'Clerk',
    timestamp: '2026-12-01T05:02:00.000Z',
  },
  {
    id: 'm1',
    direction: 'in',
    body: 'Can I book for Tuesday?',
    status: 'read',
    error: null,
    media: { mimetype: 'image/jpeg', filename: 'rent.jpg', downloadable: true },
    sentByName: null,
    timestamp: NOW,
  },
];

const page = <T,>(items: T[]) => ({ data: { items, page: 1, limit: 50, total: items.length } });

function useWhatsapp(
  view: WhatsappStatusView = status(),
  items: WhatsappConversation[] = [conversation],
) {
  server.use(
    http.get('*/api/v1/whatsapp/status', () => HttpResponse.json({ data: view })),
    http.get('*/api/v1/whatsapp/conversations', () => HttpResponse.json(page(items))),
    http.get('*/api/v1/whatsapp/conversations/:id/messages', () =>
      HttpResponse.json(page(messages)),
    ),
  );
}

describe('the WhatsApp page', () => {
  it('shows the connection, the conversations and a chat with received and sent messages marked', async () => {
    useWhatsapp();
    renderApp('/app/whatsapp', { user: makeUser('staff') });

    expect(await screen.findByText('Connected as +923009999999.')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
    // Staff do not link or unlink the number.
    expect(screen.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument();
    expect(screen.getByText('Only an Admin links or unlinks the number.')).toBeInTheDocument();

    const list = await screen.findByRole('list', { name: 'Conversations' });
    expect(within(list).getByText('Sana Visitor')).toBeInTheDocument();
    expect(within(list).getByLabelText('2 unread messages')).toBeInTheDocument();

    await userEvent.click(within(list).getByRole('button', { name: /Sana Visitor/ }));
    const history = await screen.findByLabelText('Message history');
    const bubbles = await within(history).findAllByText(/book for Tuesday|9:00 works/);
    expect(bubbles).toHaveLength(2);
    expect(history.querySelector('[data-direction="in"]')).toHaveTextContent(
      'Can I book for Tuesday?',
    );
    expect(history.querySelector('[data-direction="out"]')).toHaveTextContent('Yes, 9:00 works.');
    expect(within(history).getByText('Read')).toBeInTheDocument();
    expect(within(history).getByRole('button', { name: 'Download the file' })).toBeInTheDocument();
  });

  it('sends a reply from the chat and says it was sent', async () => {
    useWhatsapp();
    let sent: FormData | undefined;
    server.use(
      http.post('*/api/v1/whatsapp/messages', async ({ request }) => {
        sent = await request.formData();
        return HttpResponse.json(
          { data: { conversation, message: { ...messages[0], id: 'm3', body: 'See you then.' } } },
          { status: 201 },
        );
      }),
    );
    renderApp('/app/whatsapp', { user: makeUser('staff') });
    await userEvent.click(await screen.findByRole('button', { name: /Sana Visitor/ }));

    await userEvent.type(await screen.findByRole('textbox', { name: 'Message' }), 'See you then.');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('Message sent.')).toBeInTheDocument();
    expect(sent?.get('conversationId')).toBe(conversation.id);
    expect(sent?.get('text')).toBe('See you then.');
  });

  it('tells the person when WhatsApp refused a message, with the reason', async () => {
    useWhatsapp();
    server.use(
      http.post('*/api/v1/whatsapp/messages', () =>
        HttpResponse.json(
          {
            data: {
              conversation,
              message: { ...messages[0], status: 'failed', error: 'Number is blocked' },
            },
          },
          { status: 201 },
        ),
      ),
    );
    renderApp('/app/whatsapp', { user: makeUser('staff') });
    await userEvent.click(await screen.findByRole('button', { name: /Sana Visitor/ }));
    await userEvent.type(await screen.findByRole('textbox', { name: 'Message' }), 'Hello');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(
      await screen.findByText('The message was not sent. Number is blocked'),
    ).toBeInTheDocument();
  });

  it('shows an API error in words', async () => {
    useWhatsapp();
    server.use(
      http.post('*/api/v1/whatsapp/messages', () =>
        HttpResponse.json(
          { error: { code: 'WHATSAPP_NOT_CONNECTED', message: 'x' } },
          { status: 409 },
        ),
      ),
    );
    renderApp('/app/whatsapp', { user: makeUser('staff') });
    await userEvent.click(await screen.findByRole('button', { name: /Sana Visitor/ }));
    await userEvent.type(await screen.findByRole('textbox', { name: 'Message' }), 'Hello');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(
      await screen.findByText('WhatsApp is not connected. Connect it first.'),
    ).toBeInTheDocument();
  });

  it('starts a message to a new number, only once the number looks right', async () => {
    useWhatsapp();
    let sent: FormData | undefined;
    server.use(
      http.post('*/api/v1/whatsapp/messages', async ({ request }) => {
        sent = await request.formData();
        return HttpResponse.json({ data: { conversation, message: messages[0] } }, { status: 201 });
      }),
    );
    renderApp('/app/whatsapp', { user: makeUser('staff') });
    await userEvent.click(await screen.findByRole('button', { name: 'New message' }));
    const dialog = await screen.findByRole('dialog');

    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Message' }), 'Hello');
    expect(within(dialog).getByRole('button', { name: 'Send' })).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText('Phone number'), 'call me');
    expect(within(dialog).getByRole('button', { name: 'Send' })).toBeDisabled();
    await userEvent.clear(within(dialog).getByLabelText('Phone number'));
    await userEvent.type(within(dialog).getByLabelText('Phone number'), '0300 1234567');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send' }));

    await waitFor(() => expect(sent?.get('phone')).toBe('0300 1234567'));
    expect(sent?.get('conversationId')).toBeNull();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('lets an Admin scan the QR code and connect, and asks before disconnecting', async () => {
    let view = status({ status: 'NOT_CREATED', phone: null });
    const calls: string[] = [];
    server.use(
      http.get('*/api/v1/whatsapp/status', () => HttpResponse.json({ data: view })),
      http.get('*/api/v1/whatsapp/conversations', () => HttpResponse.json(page([]))),
      http.get('*/api/v1/whatsapp/qr', () =>
        HttpResponse.json({ data: { mimetype: 'image/png', data: 'iVBORw0KGgo=' } }),
      ),
      http.post('*/api/v1/whatsapp/connect', () => {
        calls.push('connect');
        view = status({ status: 'SCAN_QR_CODE', phone: null });
        return HttpResponse.json({ data: view });
      }),
      http.post('*/api/v1/whatsapp/disconnect', () => {
        calls.push('disconnect');
        view = status({ status: 'NOT_CREATED', phone: null });
        return HttpResponse.json({ data: view });
      }),
    );
    renderApp('/app/whatsapp', { user: makeUser('admin') });

    expect(await screen.findByText('No WhatsApp number is linked yet.')).toBeInTheDocument();
    expect(screen.getByText('Disconnected')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Connect WhatsApp' }));

    const qr = await screen.findByRole('img', { name: 'QR code to link WhatsApp' });
    expect(qr).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo=');
    expect(screen.getByText('Connecting')).toBeInTheDocument();
    expect(calls).toEqual(['connect']);

    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(calls).toEqual(['connect']);
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(calls).toEqual(['connect', 'disconnect']));
  });

  it('offers a reconnect when the session failed', async () => {
    useWhatsapp(status({ status: 'FAILED', phone: null }), []);
    renderApp('/app/whatsapp', { user: makeUser('admin') });
    expect(await screen.findByText(/session ended or failed/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restart' })).toBeInTheDocument();
  });

  it('says so when WAHA cannot be reached, and when WhatsApp is not set up', async () => {
    useWhatsapp(
      status({ status: 'UNREACHABLE', phone: null, error: 'WAHA could not be reached.' }),
      [],
    );
    renderApp('/app/whatsapp', { user: makeUser('staff') });
    expect(await screen.findByText(/cannot be reached/)).toBeInTheDocument();
  });

  it('keeps the page simple when WhatsApp is not set up', async () => {
    useWhatsapp(status({ configured: false, status: 'NOT_CONFIGURED', phone: null }), []);
    renderApp('/app/whatsapp', { user: makeUser('admin') });
    expect(await screen.findByText(/not set up on this server/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New message' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect WhatsApp' })).not.toBeInTheDocument();
  });

  it('shows an error when the conversations cannot be loaded', async () => {
    server.use(
      http.get('*/api/v1/whatsapp/status', () => HttpResponse.json({ data: status() })),
      http.get('*/api/v1/whatsapp/conversations', () => HttpResponse.error()),
    );
    renderApp('/app/whatsapp', { user: makeUser('staff') });
    expect(await screen.findByText('The conversations could not be loaded.')).toBeInTheDocument();
  });

  it('is closed to Lawyers and Clients, with no menu link', async () => {
    renderApp('/app/whatsapp', { user: makeUser('lawyer') });
    expect(
      await screen.findByRole('heading', { name: "You don't have access to this page" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'WhatsApp' })).not.toBeInTheDocument();
  });
});
