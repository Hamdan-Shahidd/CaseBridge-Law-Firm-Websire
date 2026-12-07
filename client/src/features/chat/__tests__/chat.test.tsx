import type { ChatReply, ChatSummary } from '@casebridge/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const sessionId = 'e'.repeat(24);
const base = `*/api/v1/public/chat/sessions`;

const reply = (extra: Partial<ChatReply> = {}): ChatReply => ({
  text: 'Here are the next open times.',
  slots: [],
  booking: null,
  guardrail: null,
  ...extra,
});

const started = (enabled = true) =>
  http.post(base, () => HttpResponse.json({ data: { sessionId, enabled } }, { status: 201 }));

function answers(next: (text: string) => ChatReply) {
  const said: string[] = [];
  server.use(
    started(),
    http.post(`${base}/${sessionId}/messages`, async ({ request }) => {
      const { text } = (await request.json()) as { text: string };
      said.push(text);
      return HttpResponse.json({ data: { reply: next(text), remaining: 10 } });
    }),
  );
  return said;
}

async function openChat() {
  const user = userEvent.setup();
  renderApp('/');
  await user.click(await screen.findByRole('button', { name: 'Questions and booking' }));
  const panel = await screen.findByRole('dialog', { name: 'Website assistant' });
  return { user, panel: within(panel) };
}

describe('website assistant', () => {
  it('says it gives no legal advice, then sends a message and shows the reply', async () => {
    const said = answers(() => reply({ text: 'We open at nine.' }));
    const { user, panel } = await openChat();
    expect(panel.getByText(/does not give legal advice/)).toBeVisible();

    await user.type(await panel.findByLabelText('Your message'), 'When do you open?{Enter}');
    expect(await panel.findByText('We open at nine.')).toBeVisible();
    expect(said).toEqual(['When do you open?']);
  });

  it('offers exactly the times the API returned, as buttons', async () => {
    const said = answers((text) =>
      text.startsWith('Tue')
        ? reply({
            text: 'Done.',
            booking: { id: 'b1', label: 'Tue 8 Dec, 9:00 am', lawyerName: 'Sara Ahmed' },
          })
        : reply({
            slots: [
              {
                slotId: 'abcd1234',
                label: 'Tue 8 Dec, 9:00 am',
                lawyerName: 'Sara Ahmed',
                modes: ['online'],
              },
            ],
          }),
    );
    const { user, panel } = await openChat();
    await user.type(await panel.findByLabelText('Your message'), 'Book me{Enter}');

    const times = await panel.findByRole('list', { name: 'Open times (Pakistan time)' });
    expect(within(times).getAllByRole('button')).toHaveLength(1);
    await user.click(within(times).getByRole('button', { name: /Tue 8 Dec, 9:00 am/ }));

    expect(await panel.findByText(/Booked: Tue 8 Dec, 9:00 am with Sara Ahmed/)).toBeVisible();
    expect(said.at(-1)).toBe('Tue 8 Dec, 9:00 am, Sara Ahmed');
  });

  it('shows the first times, and the later ones on request', async () => {
    const slots = Array.from({ length: 8 }, (_, index) => ({
      slotId: `slot000${index}`,
      label: `Tue 8 Dec, ${index + 1}:00 pm`,
      lawyerName: 'Sara Ahmed',
      modes: ['online' as const],
    }));
    answers(() => reply({ slots }));
    const { user, panel } = await openChat();
    await user.type(await panel.findByLabelText('Your message'), 'Book me{Enter}');
    const times = await panel.findByRole('list', { name: 'Open times (Pakistan time)' });
    expect(within(times).getAllByRole('button')).toHaveLength(6);
    await user.click(panel.getByRole('button', { name: 'Show later times' }));
    expect(within(times).getAllByRole('button')).toHaveLength(8);
  });

  it('keeps the conversation when closed and reopened', async () => {
    answers(() => reply({ text: 'Still here.' }));
    const { user, panel } = await openChat();
    await user.type(await panel.findByLabelText('Your message'), 'Hello{Enter}');
    await panel.findByText('Still here.');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Questions and booking' }));
    expect(await screen.findByText('Still here.')).toBeVisible();
  });

  it('keeps what was typed when sending fails', async () => {
    server.use(
      started(),
      http.post(`${base}/${sessionId}/messages`, () =>
        HttpResponse.json(
          { error: { code: 'RATE_LIMITED', message: 'Too many.' } },
          { status: 429 },
        ),
      ),
    );
    const { user, panel } = await openChat();
    const input = await panel.findByLabelText('Your message');
    await user.type(input, 'Hello{Enter}');
    expect(await panel.findByRole('alert')).toBeVisible();
    expect(input).toHaveValue('Hello');
  });

  it('passes a request to a person', async () => {
    let sent: unknown;
    server.use(
      started(),
      http.post(`${base}/${sessionId}/ask-person`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { sent: true } }, { status: 201 });
      }),
    );
    const { user, panel } = await openChat();
    await user.click(await panel.findByRole('button', { name: 'Ask a person' }));
    await user.click(panel.getByRole('button', { name: 'Send request' }));
    expect(sent).toBeUndefined();

    await user.type(panel.getByLabelText('Your name'), 'Sana Visitor');
    await user.type(panel.getByLabelText('Email'), 'sana@example.test');
    await user.click(panel.getByRole('button', { name: 'Send request' }));
    expect(await panel.findByText(/Your request has been sent/)).toBeVisible();
    expect(sent).toMatchObject({ name: 'Sana Visitor', email: 'sana@example.test' });
  });

  it('offers a booking and a person when the assistant is switched off', async () => {
    server.use(started(false));
    const { panel } = await openChat();
    expect(await panel.findByText("The assistant isn't available right now.")).toBeVisible();
    expect(panel.queryByLabelText('Your message')).not.toBeInTheDocument();
    expect(panel.getByRole('link', { name: 'Book a consultation' })).toHaveAttribute(
      'href',
      '/book',
    );
    expect(panel.getByRole('button', { name: 'Ask a person' })).toBeEnabled();
  });

  it('offers a retry and other ways in when the chat cannot start', async () => {
    server.use(http.post(base, () => HttpResponse.error()));
    const { panel } = await openChat();
    expect(await panel.findByRole('button', { name: 'Try again' })).toBeVisible();
    expect(panel.getByRole('link', { name: 'Contact the office' })).toBeVisible();
  });
});

describe('chat review', () => {
  const chat: ChatSummary = {
    id: sessionId,
    startedAt: '2026-12-01T05:00:00.000Z',
    lastMessageAt: '2026-12-01T05:01:00.000Z',
    messageCount: 2,
    flagged: true,
    booked: false,
    askedPerson: true,
    preview: 'Will I win?',
  };

  it('lists conversations for Staff with what happened in them', async () => {
    server.use(http.get('*/api/v1/chats', () => page([chat])));
    renderApp('/app/chats', { user: makeUser('staff') });
    expect(await screen.findByText('Will I win?')).toBeVisible();
    expect(screen.getByText('Safeguard')).toBeVisible();
    expect(screen.getByText('Asked for a person')).toBeVisible();
  });

  it('shows a transcript with the safeguard that stepped in', async () => {
    server.use(
      http.get(`*/api/v1/chats/${sessionId}`, () =>
        HttpResponse.json({
          data: {
            chat: {
              ...chat,
              messages: [
                {
                  role: 'assistant',
                  text: "I can't give legal advice.",
                  at: chat.startedAt,
                  slots: [],
                  guardrail: 'legal_advice',
                },
              ],
              events: [{ tool: 'hold_slot', ok: false, ms: 4, at: chat.startedAt }],
              enquiryId: null,
              bookingId: null,
              tokens: { input: 0, output: 0 },
            },
          },
        }),
      ),
    );
    renderApp(`/app/chats/${sessionId}`, { user: makeUser('staff') });
    expect(await screen.findByText('Legal advice declined')).toBeVisible();
    expect(screen.getByText('Held a time')).toBeVisible();
    expect(screen.getByText('Refused or failed')).toBeVisible();
  });
});
